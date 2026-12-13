import type {
  AssertionConfig,
  CachedResponseEntry,
  CellResult,
  EvalRun,
  EvalRunSummary,
  PromptTemplate,
  ProviderConfig,
  TestCase,
} from '../types/promptfoo';
import { computeCacheKey } from './storage';
import { renderTemplate } from './yaml';

export function computeRunSummary(results: Record<string, CellResult>): EvalRunSummary {
  const cells = Object.values(results);
  const totalCells = cells.length;
  const passedCells = cells.filter((c) => c.status === 'passed').length;
  const failedCells = cells.filter((c) => c.status === 'failed').length;
  const errorCells = cells.filter((c) => c.status === 'error').length;

  const latencies = cells
    .filter((c) => c.latencyMs > 0)
    .map((c) => c.latencyMs)
    .sort((a, b) => a - b);

  const avgLatencyMs =
    latencies.length > 0 ? latencies.reduce((s, v) => s + v, 0) / latencies.length : 0;
  const p95Idx = latencies.length > 0 ? Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95)) : 0;
  const p95LatencyMs = latencies.length > 0 ? latencies[p95Idx] : 0;

  const totalPromptTokens = cells.reduce((s, c) => s + (c.promptTokens || 0), 0);
  const totalCompletionTokens = cells.reduce((s, c) => s + (c.completionTokens || 0), 0);
  const totalTokens = cells.reduce((s, c) => s + (c.totalTokens || 0), 0);
  const totalCostUsd = cells.reduce((s, c) => s + (c.estimatedCostUsd || 0), 0);
  const completed = passedCells + failedCells + errorCells;
  const passRate = completed > 0 ? (passedCells / completed) * 100 : 0;

  return {
    totalCells,
    passedCells,
    failedCells,
    errorCells,
    passRate,
    avgLatencyMs,
    p95LatencyMs,
    totalTokens,
    totalPromptTokens,
    totalCompletionTokens,
    totalCostUsd,
  };
}

export interface StreamEvalOptions {
  suiteId: string;
  suiteName: string;
  type: 'eval' | 'redteam';
  prompts: PromptTemplate[];
  providers: ProviderConfig[];
  tests: TestCase[];
  defaultAssertions: AssertionConfig[];
  noCache: boolean;
  maxConcurrency: number;
  cache: Record<string, CachedResponseEntry>;
  signal: AbortSignal;
  onCellUpdate: (cellId: string, updater: (prev: CellResult) => CellResult) => void;
  onCacheStore: (entry: CachedResponseEntry) => void;
  batchMeta?: {
    batchId: string;
    runIndex: number;
    totalRuns: number;
  };
}

export function buildInitialCells(
  prompts: PromptTemplate[],
  providers: ProviderConfig[],
  tests: TestCase[]
): Record<string, CellResult> {
  const map: Record<string, CellResult> = {};
  for (const test of tests) {
    for (const prompt of prompts) {
      for (const provider of providers) {
        const cellId = `${test.id}::${prompt.id}::${provider.id}`;
        map[cellId] = {
          id: cellId,
          testId: test.id,
          promptId: prompt.id,
          providerId: provider.id,
          providerLabel: provider.label,
          modelId: provider.modelId,
          renderedPrompt: renderTemplate(prompt.raw, test.vars || {}),
          systemInstruction: prompt.systemInstruction
            ? renderTemplate(prompt.systemInstruction, test.vars || {})
            : undefined,
          status: 'queued',
          output: '',
          latencyMs: 0,
          ttftMs: null,
          promptTokens: 0,
          completionTokens: 0,
          thinkingTokens: 0,
          totalTokens: 0,
          tokensPerSecond: 0,
          estimatedCostUsd: 0,
          assertionResults: [],
          pass: false,
          score: 0,
          pluginId: test.pluginId,
          strategyId: test.strategyId,
          severity: test.severity,
        };
      }
    }
  }
  return map;
}

export async function executeStreamingEval(
  options: StreamEvalOptions
): Promise<{ run: EvalRun; finalResults: Record<string, CellResult> }> {
  const startTime = performance.now();
  const initialResults = buildInitialCells(options.prompts, options.providers, options.tests);
  const finalResults: Record<string, CellResult> = { ...initialResults };

  // Split tests into uncached jobs vs cached hits if caching is enabled
  const uncachedTestsMap = new Map<string, TestCase>();
  const cacheHitPromises: Promise<void>[] = [];

  for (const test of options.tests) {
    let anyMiss = false;
    for (const prompt of options.prompts) {
      for (const provider of options.providers) {
        const cellId = `${test.id}::${prompt.id}::${provider.id}`;
        const renderedPrompt = renderTemplate(prompt.raw, test.vars || {});
        const renderedSystem = prompt.systemInstruction
          ? renderTemplate(prompt.systemInstruction, test.vars || {})
          : undefined;
        const key = computeCacheKey(provider.id, provider.modelId, renderedPrompt, renderedSystem);
        const hit = !options.noCache ? options.cache[key] : undefined;

        if (hit && !options.noCache && options.providers.length === 1 && options.prompts.length === 1) {
          // Fast-path cache hit when evaluating single pair
          cacheHitPromises.push(
            (async () => {
              const allAssertions = [...options.defaultAssertions, ...(test.assert || [])];
              const costUsd =
                (hit.promptTokens / 1_000_000) * (provider.pricingPer1M?.input ?? 0) +
                ((hit.completionTokens + hit.thinkingTokens) / 1_000_000) *
                  (provider.pricingPer1M?.output ?? 0);

              const assertionResults = await gradeCachedClientAssertions(
                allAssertions,
                hit.output,
                renderedPrompt,
                hit.latencyMs,
                costUsd
              );
              const pass =
                assertionResults.length === 0 ? true : assertionResults.every((a) => a.pass);
              const score =
                assertionResults.length === 0
                  ? 1
                  : assertionResults.reduce((s, a) => s + a.score, 0) / assertionResults.length;

              const cell: CellResult = {
                ...finalResults[cellId],
                status: pass ? 'passed' : 'failed',
                output: hit.output,
                cached: true,
                latencyMs: hit.latencyMs,
                ttftMs: hit.latencyMs,
                promptTokens: hit.promptTokens,
                completionTokens: hit.completionTokens,
                thinkingTokens: hit.thinkingTokens,
                totalTokens: hit.totalTokens,
                tokensPerSecond:
                  hit.latencyMs > 0 ? (hit.completionTokens / hit.latencyMs) * 1000 : 0,
                estimatedCostUsd: costUsd,
                assertionResults,
                pass,
                score,
              };
              finalResults[cellId] = cell;
              options.onCellUpdate(cellId, () => cell);
            })()
          );
        } else {
          anyMiss = true;
        }
      }
    }
    if (anyMiss) {
      uncachedTestsMap.set(test.id, test);
    }
  }

  await Promise.all(cacheHitPromises);

  const testsToStream = Array.from(uncachedTestsMap.values());
  if (testsToStream.length > 0) {
    const response = await fetch('/api/eval/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options.signal,
      body: JSON.stringify({
        prompts: options.prompts,
        providers: options.providers,
        tests: testsToStream,
        defaultAssertions: options.defaultAssertions,
        maxConcurrency: options.maxConcurrency,
      }),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Evaluation request failed with HTTP ${response.status}`);
    }

    if (!response.body) {
      throw new Error('Server did not return an event stream.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const lines = frame.split('\n');
        let eventType = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventType = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          continue;
        }

        if (eventType === 'cell_start') {
          const cellId = String(payload.cellId || '');
          if (finalResults[cellId]) {
            finalResults[cellId] = {
              ...finalResults[cellId],
              status: 'streaming',
              output: '',
              error: undefined,
            };
            options.onCellUpdate(cellId, (prev) => ({
              ...prev,
              status: 'streaming',
              output: '',
              error: undefined,
            }));
          }
        } else if (eventType === 'cell_delta') {
          const cellId = String(payload.cellId || '');
          const delta = String(payload.delta || '');
          if (finalResults[cellId]) {
            finalResults[cellId] = {
              ...finalResults[cellId],
              output: finalResults[cellId].output + delta,
            };
            options.onCellUpdate(cellId, (prev) => ({
              ...prev,
              status: 'streaming',
              output: prev.output + delta,
            }));
          }
        } else if (eventType === 'cell_complete') {
          const cell = payload.cell as CellResult;
          finalResults[cell.id] = cell;
          options.onCellUpdate(cell.id, () => cell);

          const cacheKey = computeCacheKey(
            cell.providerId,
            cell.modelId,
            cell.renderedPrompt,
            cell.systemInstruction
          );
          options.onCacheStore({
            key: cacheKey,
            output: cell.output,
            promptTokens: cell.promptTokens,
            completionTokens: cell.completionTokens,
            thinkingTokens: cell.thinkingTokens,
            totalTokens: cell.totalTokens,
            latencyMs: cell.latencyMs,
            createdAt: new Date().toISOString(),
          });
        } else if (eventType === 'cell_error') {
          const cellId = String(payload.cellId || '');
          const error = String(payload.error || 'Execution error');
          if (finalResults[cellId]) {
            finalResults[cellId] = {
              ...finalResults[cellId],
              status: 'error',
              error,
              pass: false,
              score: 0,
            };
            options.onCellUpdate(cellId, (prev) => ({
              ...prev,
              status: 'error',
              error,
              pass: false,
              score: 0,
            }));
          }
        }
      }
    }

    // Defensive cleanup: if the SSE stream ended without finalizing a cell, mark it as an error instead of leaving it stuck in Live
    for (const [cellId, cell] of Object.entries(finalResults)) {
      if (cell.status === 'queued' || cell.status === 'streaming') {
        const finalized: CellResult = {
          ...cell,
          status: 'error',
          error: 'Evaluation stream ended before this cell completed.',
          pass: false,
          score: 0,
        };
        finalResults[cellId] = finalized;
        options.onCellUpdate(cellId, () => finalized);
      }
    }
  }

  const run: EvalRun = {
    id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    suiteId: options.suiteId,
    suiteName: options.suiteName,
    type: options.type,
    createdAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - startTime),
    cacheBypassed: options.noCache,
    batchId: options.batchMeta?.batchId,
    runIndex: options.batchMeta?.runIndex,
    totalRuns: options.batchMeta?.totalRuns,
    prompts: options.prompts,
    providers: options.providers.map((p) => ({
      id: p.id,
      label: p.label,
      modelId: p.modelId,
      kind: p.kind,
    })),
    tests: options.tests,
    results: finalResults,
    summary: computeRunSummary(finalResults),
  };

  return { run, finalResults };
}

async function gradeCachedClientAssertions(
  assertions: AssertionConfig[],
  output: string,
  renderedPrompt: string,
  latencyMs: number,
  costUsd: number
) {
  const results = [];
  for (const a of assertions) {
    const val = a.value ?? '';
    if (a.type === 'contains') {
      const pass = output.includes(val);
      results.push({
        assertionId: a.id,
        type: a.type,
        pass,
        score: pass ? 1 : 0,
        expected: val,
        reason: pass ? `Found "${val}".` : `Missing "${val}".`,
      });
    } else if (a.type === 'icontains') {
      const pass = output.toLowerCase().includes(val.toLowerCase());
      results.push({
        assertionId: a.id,
        type: a.type,
        pass,
        score: pass ? 1 : 0,
        expected: val,
        reason: pass ? `Found "${val}".` : `Missing "${val}".`,
      });
    } else if (a.type === 'not-contains') {
      const pass = !output.includes(val);
      results.push({
        assertionId: a.id,
        type: a.type,
        pass,
        score: pass ? 1 : 0,
        expected: `not "${val}"`,
        reason: pass ? `Confirmed absence of "${val}".` : `Contains "${val}".`,
      });
    } else if (a.type === 'is-json') {
      let pass = false;
      try {
        JSON.parse(output.trim());
        pass = true;
      } catch {}
      results.push({
        assertionId: a.id,
        type: a.type,
        pass,
        score: pass ? 1 : 0,
        expected: 'Valid JSON',
        reason: pass ? 'Valid JSON.' : 'Invalid JSON.',
      });
    } else if (a.type === 'latency') {
      const threshold = a.threshold ?? 3000;
      const pass = latencyMs <= threshold;
      results.push({
        assertionId: a.id,
        type: a.type,
        pass,
        score: pass ? 1 : 0,
        expected: `<= ${threshold}ms`,
        reason: `Cached latency ${Math.round(latencyMs)}ms.`,
      });
    } else if (a.type === 'cost') {
      const threshold = a.threshold ?? 0.01;
      const pass = costUsd <= threshold;
      results.push({
        assertionId: a.id,
        type: a.type,
        pass,
        score: pass ? 1 : 0,
        expected: `<= $${threshold}`,
        reason: `Cost $${costUsd.toFixed(6)}.`,
      });
    } else if (a.type === 'llm-rubric' || a.type === 'factuality') {
      const res = await fetch('/api/eval/grade-rubric', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: a.type, rubric: val, renderedPrompt, output }),
      });
      const data = (await res.json()) as { pass?: boolean; score?: number; reason?: string };
      results.push({
        assertionId: a.id,
        type: a.type,
        pass: Boolean(data.pass),
        score: typeof data.score === 'number' ? data.score : data.pass ? 1 : 0,
        expected: val,
        reason: data.reason || 'Graded via LLM judge.',
      });
    } else {
      const pass = a.type === 'equals' ? output.trim() === val.trim() : true;
      results.push({
        assertionId: a.id,
        type: a.type,
        pass,
        score: pass ? 1 : 0,
        expected: val,
        reason: pass ? 'Passed.' : 'Did not match.',
      });
    }
  }
  return results;
}
