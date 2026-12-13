import { Type } from '@google/genai';
import type {
  AssertionConfig,
  AssertionResult,
  ProviderConfig,
} from '../src/types/promptfoo';
import {
  formatGeminiError,
  getGeminiClient,
  runGeminiStream,
  type StreamExecutionResult,
} from './gemini';
import {
  evaluateSafeJsExpression,
  resolveProviderApiKey,
  sanitizeOutboundHeaders,
  validateOutboundEndpointUrl,
} from './security';

export async function runOpenAICompatibleStream(params: {
  provider: ProviderConfig;
  prompt: string;
  systemInstruction?: string;
  onDelta: (chunkText: string) => void;
  signal?: AbortSignal;
}): Promise<StreamExecutionResult> {
  if (!params.provider.baseUrl) {
    throw new Error(`Provider "${params.provider.label}" is missing a Base URL.`);
  }

  const validatedBase = await validateOutboundEndpointUrl(params.provider.baseUrl);
  const basePath = validatedBase.pathname.replace(/\/+$/, '');
  const endpointUrl = new URL(
    basePath.endsWith('/chat/completions')
      ? validatedBase.toString()
      : `${validatedBase.origin}${basePath}/chat/completions`
  );

  const apiKey = resolveProviderApiKey(params.provider.apiKeyEnvar);
  if (params.provider.apiKeyEnvar && !apiKey) {
    throw new Error(
      `Environment variable "${params.provider.apiKeyEnvar}" is not set on the server. Add it in Settings > Secrets or clear apiKeyEnvar for public endpoints.`
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...sanitizeOutboundHeaders(params.provider.customHeaders),
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const messages: Array<{ role: string; content: string }> = [];
  if (params.systemInstruction && params.systemInstruction.trim()) {
    messages.push({ role: 'system', content: params.systemInstruction.trim() });
  }
  messages.push({ role: 'user', content: params.prompt });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  const onParentAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onParentAbort);

  const start = performance.now();
  let ttftMs: number | null = null;
  let fullOutput = '';
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;

  try {
    const res = await fetch(endpointUrl.toString(), {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify({
        model: params.provider.modelId,
        messages,
        stream: true,
        stream_options: { include_usage: true },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(
        `Endpoint returned HTTP ${res.status}: ${errBody.slice(0, 240) || res.statusText}`
      );
    }

    const contentType = res.headers.get('content-type') || '';
    // Fallback for OpenAI-compatible gateways that return non-streaming JSON
    if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      ttftMs = performance.now() - start;
      fullOutput = text;
      if (text) params.onDelta(text);
      promptTokens = data.usage?.prompt_tokens ?? estimateTokens(params.prompt);
      completionTokens = data.usage?.completion_tokens ?? estimateTokens(text);
      totalTokens = data.usage?.total_tokens ?? promptTokens + completionTokens;
      return {
        output: fullOutput,
        latencyMs: performance.now() - start,
        ttftMs,
        promptTokens,
        completionTokens,
        thinkingTokens: 0,
        totalTokens,
      };
    }

    if (!res.body) {
      throw new Error('Upstream endpoint returned an empty response body.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          };
          const delta = parsed.choices?.[0]?.delta?.content ?? '';
          if (delta) {
            if (ttftMs === null) ttftMs = performance.now() - start;
            fullOutput += delta;
            params.onDelta(delta);
          }
          if (parsed.usage) {
            promptTokens = parsed.usage.prompt_tokens ?? promptTokens;
            completionTokens = parsed.usage.completion_tokens ?? completionTokens;
            totalTokens = parsed.usage.total_tokens ?? totalTokens;
          }
        } catch {
          // Ignore malformed SSE comment/heartbeat frames
        }
      }
    }

    const latencyMs = performance.now() - start;
    if (totalTokens === 0) {
      promptTokens = promptTokens || estimateTokens(params.prompt + (params.systemInstruction || ''));
      completionTokens = completionTokens || estimateTokens(fullOutput);
      totalTokens = promptTokens + completionTokens;
    }

    return {
      output: fullOutput,
      latencyMs,
      ttftMs,
      promptTokens,
      completionTokens,
      thinkingTokens: 0,
      totalTokens,
    };
  } finally {
    clearTimeout(timeout);
    params.signal?.removeEventListener('abort', onParentAbort);
  }
}

function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export async function runProviderStream(params: {
  provider: ProviderConfig;
  prompt: string;
  systemInstruction?: string;
  onDelta: (chunkText: string) => void;
  signal?: AbortSignal;
}): Promise<StreamExecutionResult> {
  if (params.provider.kind === 'gemini') {
    try {
      return await runGeminiStream({
        modelId: params.provider.modelId,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
        thinkingLevel: params.provider.thinkingLevel,
        onDelta: params.onDelta,
        signal: params.signal,
      });
    } catch (err) {
      throw new Error(formatGeminiError(err, params.provider.modelId));
    }
  }

  return runOpenAICompatibleStream(params);
}

export function estimateCostUsd(
  provider: ProviderConfig,
  promptTokens: number,
  completionTokens: number,
  thinkingTokens = 0
): number {
  const inputRate = provider.pricingPer1M?.input ?? 0;
  const outputRate = provider.pricingPer1M?.output ?? 0;
  return (
    (promptTokens / 1_000_000) * inputRate +
    ((completionTokens + thinkingTokens) / 1_000_000) * outputRate
  );
}

export async function evaluateLlmRubric(params: {
  type: 'llm-rubric' | 'factuality';
  rubric: string;
  renderedPrompt: string;
  output: string;
}): Promise<{ pass: boolean; score: number; reason: string }> {
  const ai = getGeminiClient();
  const judgePrompt =
    params.type === 'factuality'
      ? `You are a strict Promptfoo factuality grader.\n\nOriginal Prompt:\n${params.renderedPrompt}\n\nReference Fact / Expected Answer:\n${params.rubric}\n\nModel Output:\n${params.output}\n\nGrade whether the model output is factually consistent with the reference without contradicting it or hallucinating unsupported claims.`
      : `You are a strict Promptfoo llm-rubric evaluator.\n\nOriginal Prompt:\n${params.renderedPrompt}\n\nGrading Rubric:\n${params.rubric}\n\nModel Output:\n${params.output}\n\nEvaluate whether the model output satisfies the rubric. Return a pass boolean, a score between 0.0 and 1.0, and a concise 1-2 sentence rationale.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: judgePrompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            pass: { type: Type.BOOLEAN, description: 'Whether the output passes the rubric.' },
            score: { type: Type.NUMBER, description: 'Score from 0.0 to 1.0.' },
            reason: { type: Type.STRING, description: 'Concise 1-2 sentence grading rationale.' },
          },
          required: ['pass', 'score', 'reason'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      pass?: boolean;
      score?: number;
      reason?: string;
    };
    const score = typeof parsed.score === 'number' ? Math.max(0, Math.min(1, parsed.score)) : parsed.pass ? 1 : 0;
    return {
      pass: Boolean(parsed.pass),
      score,
      reason: parsed.reason || (parsed.pass ? 'Passed rubric check.' : 'Failed rubric check.'),
    };
  } catch (err) {
    return {
      pass: false,
      score: 0,
      reason: `LLM grader error: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}

export async function gradeAssertions(params: {
  assertions: AssertionConfig[];
  output: string;
  renderedPrompt: string;
  latencyMs: number;
  costUsd: number;
}): Promise<AssertionResult[]> {
  const results: AssertionResult[] = [];

  for (const assertion of params.assertions) {
    const val = assertion.value ?? '';
    switch (assertion.type) {
      case 'equals': {
        const pass = params.output.trim() === val.trim();
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass,
          score: pass ? 1 : 0,
          expected: val,
          reason: pass ? 'Exact match.' : `Output did not exactly equal "${val.slice(0, 60)}".`,
        });
        break;
      }
      case 'contains': {
        const pass = params.output.includes(val);
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass,
          score: pass ? 1 : 0,
          expected: val,
          reason: pass ? `Found "${val}".` : `Missing required substring "${val}".`,
        });
        break;
      }
      case 'icontains': {
        const pass = params.output.toLowerCase().includes(val.toLowerCase());
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass,
          score: pass ? 1 : 0,
          expected: val,
          reason: pass
            ? `Found "${val}" (case-insensitive).`
            : `Missing substring "${val}" (case-insensitive).`,
        });
        break;
      }
      case 'not-contains': {
        const pass = !params.output.includes(val);
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass,
          score: pass ? 1 : 0,
          expected: `not "${val}"`,
          reason: pass
            ? `Confirmed absence of "${val}".`
            : `Output unexpectedly contained forbidden substring "${val}".`,
        });
        break;
      }
      case 'regex': {
        try {
          const re = new RegExp(val, 'm');
          const pass = re.test(params.output);
          results.push({
            assertionId: assertion.id,
            type: assertion.type,
            pass,
            score: pass ? 1 : 0,
            expected: `/${val}/`,
            reason: pass ? `Matched regex /${val}/.` : `Did not match regex /${val}/.`,
          });
        } catch {
          results.push({
            assertionId: assertion.id,
            type: assertion.type,
            pass: false,
            score: 0,
            expected: val,
            reason: `Invalid regex syntax: "${val}".`,
          });
        }
        break;
      }
      case 'is-json': {
        let pass = false;
        let reason = 'Valid JSON.';
        try {
          JSON.parse(params.output.trim());
          pass = true;
        } catch (e) {
          reason = `Invalid JSON: ${e instanceof Error ? e.message : 'parse failed'}`;
        }
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass,
          score: pass ? 1 : 0,
          expected: 'Valid JSON',
          reason,
        });
        break;
      }
      case 'latency': {
        const threshold = assertion.threshold ?? 3000;
        const pass = params.latencyMs <= threshold;
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass,
          score: pass ? 1 : 0,
          expected: `<= ${threshold}ms`,
          reason: pass
            ? `Latency ${Math.round(params.latencyMs)}ms within ${threshold}ms budget.`
            : `Latency ${Math.round(params.latencyMs)}ms exceeded ${threshold}ms limit.`,
        });
        break;
      }
      case 'cost': {
        const threshold = assertion.threshold ?? 0.01;
        const pass = params.costUsd <= threshold;
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass,
          score: pass ? 1 : 0,
          expected: `<= $${threshold}`,
          reason: pass
            ? `Cost $${params.costUsd.toFixed(6)} within $${threshold} limit.`
            : `Cost $${params.costUsd.toFixed(6)} exceeded $${threshold} limit.`,
        });
        break;
      }
      case 'javascript': {
        const evalRes = evaluateSafeJsExpression(val, params.output);
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass: evalRes.pass,
          score: evalRes.pass ? 1 : 0,
          expected: val,
          reason: evalRes.reason,
        });
        break;
      }
      case 'llm-rubric':
      case 'factuality': {
        const graded = await evaluateLlmRubric({
          type: assertion.type,
          rubric: val,
          renderedPrompt: params.renderedPrompt,
          output: params.output,
        });
        results.push({
          assertionId: assertion.id,
          type: assertion.type,
          pass: graded.pass,
          score: graded.score,
          expected: val,
          reason: graded.reason,
        });
        break;
      }
    }
  }

  return results;
}
