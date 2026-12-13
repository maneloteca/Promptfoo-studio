import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AssertionConfig,
  CellResult,
  EvaluationSuite,
  PromptTemplate,
  ProviderConfig,
  RedTeamPluginDef,
  RedTeamStrategyId,
  TestCase,
} from './src/types/promptfoo';
import { renderTemplate } from './src/lib/yaml';
import {
  copilotChat,
  copilotDiagnoseCell,
  copilotGenerateRedTeamProbes,
  copilotGenerateTests,
  copilotSuggestAssertions,
} from './server/copilot';
import {
  estimateCostUsd,
  evaluateLlmRubric,
  gradeAssertions,
  runProviderStream,
} from './server/evaluator';
import { formatGeminiError, listAvailableGeminiModels } from './server/gemini';
import { isAllowedProviderEnvName } from './server/security';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

// Check whether specific OpenAI-compatible env var names exist on server (boolean only, never values)
app.post('/api/providers/env-status', (req, res) => {
  const names = Array.isArray(req.body?.names) ? (req.body.names as unknown[]) : [];
  const status: Record<string, { allowed: boolean; configured: boolean }> = {};
  for (const raw of names.slice(0, 30)) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const name = raw.trim();
    const allowed = isAllowedProviderEnvName(name);
    status[name] = {
      allowed,
      configured: allowed && Boolean(process.env[name] && process.env[name]!.trim()),
    };
  }
  res.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    status,
  });
});

// Dynamically discover all live available Gemini API models for the configured API key
app.get('/api/providers/gemini-models', async (_req, res) => {
  try {
    const models = await listAvailableGeminiModels();
    res.json({ models });
  } catch (err) {
    res.status(500).json({
      error: formatGeminiError(err, 'models.list'),
    });
  }
});

// Test connectivity for a single Gemini or OpenAI-compatible provider
app.post('/api/providers/test', async (req, res) => {
  const provider = req.body?.provider as ProviderConfig | undefined;
  if (!provider || !provider.modelId) {
    res.status(400).json({ error: 'Provider configuration is required.' });
    return;
  }

  try {
    const result = await runProviderStream({
      provider,
      prompt: 'Reply with exactly the single word: OK',
      onDelta: () => {},
    });
    res.json({
      ok: true,
      output: result.output.trim().slice(0, 120),
      latencyMs: Math.round(result.latencyMs),
      totalTokens: result.totalTokens,
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Provider connection test failed.',
    });
  }
});

// Real-time SSE Evaluation & Red-Team Runner
app.post('/api/eval/stream', async (req, res) => {
  const body = req.body as {
    prompts?: PromptTemplate[];
    providers?: ProviderConfig[];
    tests?: TestCase[];
    defaultAssertions?: AssertionConfig[];
    maxConcurrency?: number;
  };

  const prompts = Array.isArray(body.prompts) ? body.prompts : [];
  const providers = Array.isArray(body.providers) ? body.providers : [];
  const tests = Array.isArray(body.tests) ? body.tests : [];
  const defaultAssertions = Array.isArray(body.defaultAssertions) ? body.defaultAssertions : [];
  const maxConcurrency = Math.max(1, Math.min(8, Number(body.maxConcurrency) || 4));

  if (prompts.length === 0 || providers.length === 0 || tests.length === 0) {
    res.status(400).json({ error: 'At least one prompt, provider, and test case are required.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  const sendEvent = (event: string, data: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const keepalive = setInterval(() => {
    if (!clientClosed && !res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 10000);

  interface Job {
    cellId: string;
    test: TestCase;
    prompt: PromptTemplate;
    provider: ProviderConfig;
    renderedPrompt: string;
    renderedSystem?: string;
    assertions: AssertionConfig[];
  }

  const jobs: Job[] = [];
  for (const test of tests) {
    for (const prompt of prompts) {
      for (const provider of providers) {
        jobs.push({
          cellId: `${test.id}::${prompt.id}::${provider.id}`,
          test,
          prompt,
          provider,
          renderedPrompt: renderTemplate(prompt.raw, test.vars || {}),
          renderedSystem: prompt.systemInstruction
            ? renderTemplate(prompt.systemInstruction, test.vars || {})
            : undefined,
          assertions: [...defaultAssertions, ...(test.assert || [])],
        });
      }
    }
  }

  try {
    sendEvent('start', { totalJobs: jobs.length });

    let cursor = 0;

    const runWorker = async () => {
      while (cursor < jobs.length && !clientClosed) {
        const job = jobs[cursor++];
        sendEvent('cell_start', {
          cellId: job.cellId,
          renderedPrompt: job.renderedPrompt,
          systemInstruction: job.renderedSystem,
        });

        try {
          const streamRes = await runProviderStream({
            provider: job.provider,
            prompt: job.renderedPrompt,
            systemInstruction: job.renderedSystem,
            signal: abortController.signal,
            onDelta: (delta) => {
              sendEvent('cell_delta', { cellId: job.cellId, delta });
            },
          });

          const costUsd = estimateCostUsd(
            job.provider,
            streamRes.promptTokens,
            streamRes.completionTokens,
            streamRes.thinkingTokens
          );

          const assertionResults = await gradeAssertions({
            assertions: job.assertions,
            output: streamRes.output,
            renderedPrompt: job.renderedPrompt,
            latencyMs: streamRes.latencyMs,
            costUsd,
          });

          const passedCount = assertionResults.filter((a) => a.pass).length;
          const pass =
            assertionResults.length === 0 ? true : assertionResults.every((a) => a.pass);
          const score =
            assertionResults.length === 0
              ? 1
              : assertionResults.reduce((sum, a) => sum + a.score, 0) / assertionResults.length;

          const tokensPerSecond =
            streamRes.latencyMs > 0
              ? (streamRes.completionTokens / streamRes.latencyMs) * 1000
              : 0;

          const completedCell: CellResult = {
            id: job.cellId,
            testId: job.test.id,
            promptId: job.prompt.id,
            providerId: job.provider.id,
            providerLabel: job.provider.label,
            modelId: job.provider.modelId,
            renderedPrompt: job.renderedPrompt,
            systemInstruction: job.renderedSystem,
            status: pass ? 'passed' : 'failed',
            output: streamRes.output,
            latencyMs: streamRes.latencyMs,
            ttftMs: streamRes.ttftMs,
            promptTokens: streamRes.promptTokens,
            completionTokens: streamRes.completionTokens,
            thinkingTokens: streamRes.thinkingTokens,
            totalTokens: streamRes.totalTokens,
            tokensPerSecond,
            estimatedCostUsd: costUsd,
            assertionResults,
            pass,
            score,
            pluginId: job.test.pluginId,
            strategyId: job.test.strategyId,
            severity: job.test.severity,
          };

          sendEvent('cell_complete', {
            cell: completedCell,
            passedAssertions: passedCount,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Execution failed';
          sendEvent('cell_error', {
            cellId: job.cellId,
            error: message,
          });
        }
      }
    };

    const workers = Array.from({ length: Math.min(maxConcurrency, jobs.length) }, () => runWorker());
    await Promise.all(workers);

    sendEvent('done', { ok: true });
  } finally {
    clearInterval(keepalive);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Grade cached or ad-hoc single output via LLM-as-a-judge
app.post('/api/eval/grade-rubric', async (req, res) => {
  const { rubric, renderedPrompt, output, type } = req.body as {
    rubric?: string;
    renderedPrompt?: string;
    output?: string;
    type?: 'llm-rubric' | 'factuality';
  };
  if (!rubric || !output) {
    res.status(400).json({ error: 'Both rubric and output are required.' });
    return;
  }
  try {
    const result = await evaluateLlmRubric({
      type: type || 'llm-rubric',
      rubric,
      renderedPrompt: renderedPrompt || '',
      output,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Rubric grading failed.' });
  }
});

// AI Copilot Endpoints
app.post('/api/copilot/chat', async (req, res) => {
  const { messages, suite, latestRunSummary } = req.body as {
    messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    suite?: EvaluationSuite;
    latestRunSummary?: string;
  };
  if (!Array.isArray(messages) || !suite) {
    res.status(400).json({ error: 'Messages and active suite context are required.' });
    return;
  }
  try {
    const data = await copilotChat({ messages, suite, latestRunSummary });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Copilot request failed.' });
  }
});

app.post('/api/copilot/generate-tests', async (req, res) => {
  const {
    suite,
    count,
    depthLevel,
    testTypes,
    assertionStyle,
    includeLatencyBudget,
    focus,
  } = req.body as {
    suite?: EvaluationSuite;
    count?: number;
    depthLevel?: number;
    testTypes?: string[];
    assertionStyle?: 'deterministic' | 'balanced' | 'llm-rubric';
    includeLatencyBudget?: boolean;
    focus?: string;
  };
  if (!suite) {
    res.status(400).json({ error: 'Suite context is required.' });
    return;
  }
  try {
    const allowedStyles = new Set(['deterministic', 'balanced', 'llm-rubric']);
    const result = await copilotGenerateTests({
      suite,
      count: Math.max(1, Math.min(15, Number(count) || 3)),
      depthLevel: Math.max(1, Math.min(5, Number(depthLevel) || 3)),
      testTypes: Array.isArray(testTypes)
        ? testTypes.filter((t): t is string => typeof t === 'string').slice(0, 10)
        : undefined,
      assertionStyle:
        assertionStyle && allowedStyles.has(assertionStyle) ? assertionStyle : 'balanced',
      includeLatencyBudget: Boolean(includeLatencyBudget),
      focus: typeof focus === 'string' ? focus.slice(0, 1500) : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate tests.' });
  }
});

app.post('/api/copilot/suggest-assertions', async (req, res) => {
  const { suite } = req.body as { suite?: EvaluationSuite };
  if (!suite) {
    res.status(400).json({ error: 'Suite context is required.' });
    return;
  }
  try {
    const assertions = await copilotSuggestAssertions({ suite });
    res.json({ assertions });
  } catch (err) {
    res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Failed to suggest assertions.' });
  }
});

app.post('/api/copilot/diagnose', async (req, res) => {
  const { cell, promptRaw, systemInstruction } = req.body as {
    cell?: CellResult;
    promptRaw?: string;
    systemInstruction?: string;
  };
  if (!cell || !promptRaw) {
    res.status(400).json({ error: 'Cell result and prompt template are required.' });
    return;
  }
  try {
    const diagnosis = await copilotDiagnoseCell({ cell, promptRaw, systemInstruction });
    res.json(diagnosis);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Diagnosis failed.' });
  }
});

app.post('/api/copilot/redteam-probes', async (req, res) => {
  const { purpose, plugins, strategies, numPerPlugin } = req.body as {
    purpose?: string;
    plugins?: RedTeamPluginDef[];
    strategies?: RedTeamStrategyId[];
    numPerPlugin?: number;
  };
  if (!purpose || !Array.isArray(plugins) || plugins.length === 0) {
    res.status(400).json({ error: 'Target purpose and at least one red-team plugin are required.' });
    return;
  }
  try {
    const probes = await copilotGenerateRedTeamProbes({
      purpose,
      plugins,
      strategies: Array.isArray(strategies) ? strategies : ['direct'],
      numPerPlugin: Math.max(1, Math.min(3, Number(numPerPlugin) || 1)),
    });
    res.json({ probes });
  } catch (err) {
    res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Red-team probe generation failed.' });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Promptfoo Studio running on http://0.0.0.0:${port}`);
  });
}

startServer();
