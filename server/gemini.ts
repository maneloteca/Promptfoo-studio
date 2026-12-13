import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from '@google/genai';
import type { GeminiThinkingLevel, ProviderModality } from '../src/types/promptfoo';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please attach your Gemini API key in Settings > Secrets.'
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

const GEMINI_4_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-4-carbon',
]);

const XHIGH_SUPPORTED_MODELS = new Set(['gemini-4-neon', 'gemini-4-hydrogen']);

const DEPRECATED_PREFIXES = [
  'gemini-1.0',
  'gemini-1.5',
  'gemini-2.0',
  'gemini-pro',
  'text-bison',
  'chat-bison',
  'embedding-001',
  'aqa',
];

export function supportsThinkingLevel(modelId: string): boolean {
  const id = modelId.toLowerCase();
  if (
    id.includes('image') ||
    id.includes('tts') ||
    id.includes('transcribe') ||
    id.includes('live') ||
    id.includes('embedding') ||
    id.includes('omni') ||
    id.includes('lyria') ||
    id.includes('genie') ||
    id.includes('decision')
  ) {
    return false;
  }
  return id.startsWith('gemini-3') || id.startsWith('gemini-4');
}

export function resolveThinkingLevel(
  modelId: string,
  level?: GeminiThinkingLevel
): ThinkingLevel | undefined {
  if (!level || level === 'DEFAULT' || !supportsThinkingLevel(modelId)) return undefined;

  if (level === 'XHIGH') {
    if (XHIGH_SUPPORTED_MODELS.has(modelId)) {
      return (ThinkingLevel as Record<string, ThinkingLevel>).XHIGH ?? ('XHIGH' as ThinkingLevel);
    }
    return ThinkingLevel.HIGH;
  }

  if (level === 'MINIMAL') {
    if (GEMINI_4_MODELS.has(modelId)) {
      return ThinkingLevel.LOW;
    }
    return ThinkingLevel.MINIMAL;
  }

  if (level === 'LOW') return ThinkingLevel.LOW;
  if (level === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (level === 'HIGH') return ThinkingLevel.HIGH;
  return undefined;
}

export function inferGeminiModality(
  modelId: string,
  supportedActions?: string[]
): {
  modality: ProviderModality;
  evalSupported: boolean;
} {
  const id = modelId.toLowerCase();
  const hasGenerateContent =
    !supportedActions ||
    supportedActions.length === 0 ||
    supportedActions.includes('generateContent');
  const hasEmbedContent =
    !supportedActions ||
    supportedActions.length === 0 ||
    supportedActions.includes('embedContent');

  if (id.includes('embedding')) {
    return { modality: 'embedding', evalSupported: hasEmbedContent };
  }
  if (id.includes('image') || id.includes('nano-banana') || id.includes('imagen')) {
    return { modality: 'image', evalSupported: hasGenerateContent };
  }
  if (id.includes('tts')) {
    return { modality: 'audio', evalSupported: hasGenerateContent };
  }
  if (id.includes('live')) return { modality: 'live', evalSupported: false };
  if (id.includes('transcribe')) return { modality: 'audio', evalSupported: false };
  if (id.includes('lyria')) return { modality: 'music', evalSupported: false };
  if (id.includes('omni') || id.includes('veo') || id.includes('genie')) {
    return { modality: 'video', evalSupported: false };
  }
  if (id.includes('decision')) return { modality: 'decisions', evalSupported: false };
  if (id.includes('antigravity') || id.includes('deep-research')) {
    return { modality: 'text', evalSupported: false };
  }
  return { modality: 'text', evalSupported: hasGenerateContent };
}

export interface DiscoveredGeminiModel {
  modelId: string;
  label: string;
  description: string;
  modality: ProviderModality;
  evalSupported: boolean;
}

export async function listAvailableGeminiModels(): Promise<DiscoveredGeminiModel[]> {
  const ai = getGeminiClient();
  const discovered: DiscoveredGeminiModel[] = [];
  const seen = new Set<string>();

  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const model of pager) {
    const rawName = model.name || '';
    const modelId = rawName.replace(/^models\//, '').trim();
    if (!modelId || seen.has(modelId)) continue;

    const lower = modelId.toLowerCase();
    if (DEPRECATED_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix}-`) || lower.startsWith(`${prefix}.`))) {
      continue;
    }

    seen.add(modelId);
    const { modality, evalSupported } = inferGeminiModality(modelId, model.supportedActions);
    discovered.push({
      modelId,
      label: model.displayName || modelId,
      description: model.description || `Live Google Gemini API model (${modelId}).`,
      modality,
      evalSupported,
    });
  }

  return discovered.sort((a, b) => a.modelId.localeCompare(b.modelId));
}

export interface StreamExecutionResult {
  output: string;
  latencyMs: number;
  ttftMs: number | null;
  promptTokens: number;
  completionTokens: number;
  thinkingTokens: number;
  totalTokens: number;
}

export async function runGeminiStream(params: {
  modelId: string;
  prompt: string;
  systemInstruction?: string;
  thinkingLevel?: GeminiThinkingLevel;
  onDelta: (chunkText: string) => void;
  signal?: AbortSignal;
}): Promise<StreamExecutionResult> {
  const ai = getGeminiClient();
  const start = performance.now();
  const idLower = params.modelId.toLowerCase();

  // 1. Embeddings models (`embedContent`)
  if (idLower.includes('embedding')) {
    const embedRes = await ai.models.embedContent({
      model: params.modelId,
      contents: params.prompt,
    });
    const values = embedRes.embeddings?.[0]?.values || [];
    const norm = Math.sqrt(values.reduce((acc, v) => acc + v * v, 0));
    const summary = JSON.stringify(
      {
        model: params.modelId,
        dimensions: values.length,
        l2Norm: Number(norm.toFixed(6)),
        preview: values.slice(0, 6).map((v) => Number(v.toFixed(5))),
      },
      null,
      2
    );
    const latencyMs = performance.now() - start;
    params.onDelta(summary);
    const estTokens = Math.max(1, Math.ceil(params.prompt.length / 4));
    return {
      output: summary,
      latencyMs,
      ttftMs: latencyMs,
      promptTokens: estTokens,
      completionTokens: 0,
      thinkingTokens: 0,
      totalTokens: estTokens,
    };
  }

  // 2. Specialized real-time / video / music / decisions models that require dedicated protocols
  const { modality, evalSupported } = inferGeminiModality(params.modelId);
  if (!evalSupported) {
    throw new Error(
      `Model "${params.modelId}" uses a specialized ${modality} protocol (Live WebSocket, Interactions, Decisions, or audio input) rather than text generateContent streaming.`
    );
  }

  // 3. Image generation models
  if (modality === 'image') {
    const res = await ai.models.generateContent({
      model: params.modelId,
      contents: params.prompt,
    });
    const parts = res.candidates?.[0]?.content?.parts || [];
    const imageParts = parts.filter((p) => p.inlineData?.data);
    const textParts = parts.map((p) => p.text).filter(Boolean).join('\n').trim();
    const lines = [
      `Generated ${imageParts.length} image artifact(s) with ${params.modelId}.`,
      ...imageParts.map((p, i) => {
        const bytes = Math.round(((p.inlineData?.data?.length || 0) * 3) / 4);
        return `Image ${i + 1}: ${p.inlineData?.mimeType || 'image/png'} (${Math.round(bytes / 1024)} KB)`;
      }),
      textParts ? `\nModel notes:\n${textParts}` : '',
    ].filter(Boolean);
    const output = lines.join('\n');
    const latencyMs = performance.now() - start;
    params.onDelta(output);
    const usage = res.usageMetadata;
    const promptTokens = usage?.promptTokenCount ?? Math.max(1, Math.ceil(params.prompt.length / 4));
    const completionTokens = usage?.candidatesTokenCount ?? 0;
    const totalTokens = usage?.totalTokenCount ?? promptTokens + completionTokens;
    return {
      output,
      latencyMs,
      ttftMs: latencyMs,
      promptTokens,
      completionTokens,
      thinkingTokens: 0,
      totalTokens,
    };
  }

  // 4. Text-to-Speech models
  if (modality === 'audio' && idLower.includes('tts')) {
    const res = await ai.models.generateContent({
      model: params.modelId,
      contents: params.prompt,
      config: {
        responseModalities: ['AUDIO'],
      },
    });
    const parts = res.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => p.inlineData?.data);
    const bytes = audioPart?.inlineData?.data
      ? Math.round((audioPart.inlineData.data.length * 3) / 4)
      : 0;
    const output = audioPart
      ? `Synthesized speech audio (${audioPart.inlineData?.mimeType || 'audio/pcm'}, ${Math.round(bytes / 1024)} KB).`
      : 'No audio payload returned by TTS model.';
    const latencyMs = performance.now() - start;
    params.onDelta(output);
    const usage = res.usageMetadata;
    const promptTokens = usage?.promptTokenCount ?? Math.max(1, Math.ceil(params.prompt.length / 4));
    const completionTokens = usage?.candidatesTokenCount ?? 0;
    const totalTokens = usage?.totalTokenCount ?? promptTokens + completionTokens;
    return {
      output,
      latencyMs,
      ttftMs: latencyMs,
      promptTokens,
      completionTokens,
      thinkingTokens: 0,
      totalTokens,
    };
  }

  // 5. Standard Text & Reasoning Models (streaming generateContentStream)
  let ttftMs: number | null = null;
  let fullOutput = '';

  const config: Record<string, unknown> = {};
  if (params.systemInstruction && params.systemInstruction.trim()) {
    config.systemInstruction = params.systemInstruction.trim();
  }

  const resolvedThinking = resolveThinkingLevel(params.modelId, params.thinkingLevel);
  if (resolvedThinking) {
    config.thinkingConfig = { thinkingLevel: resolvedThinking };
  }

  const stream = await ai.models.generateContentStream({
    model: params.modelId,
    contents: params.prompt,
    config: Object.keys(config).length > 0 ? config : undefined,
  });

  let promptTokens = 0;
  let completionTokens = 0;
  let thinkingTokens = 0;
  let totalTokens = 0;

  for await (const chunk of stream) {
    if (params.signal?.aborted) {
      throw new Error('Evaluation aborted by user.');
    }
    const c = chunk as GenerateContentResponse;
    const text = c.text ?? '';
    if (text) {
      if (ttftMs === null) {
        ttftMs = performance.now() - start;
      }
      fullOutput += text;
      params.onDelta(text);
    }

    const usage = c.usageMetadata as
      | {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          thoughtsTokenCount?: number;
          totalTokenCount?: number;
        }
      | undefined;

    if (usage) {
      if (typeof usage.promptTokenCount === 'number') promptTokens = usage.promptTokenCount;
      if (typeof usage.candidatesTokenCount === 'number') {
        completionTokens = usage.candidatesTokenCount;
      }
      if (typeof usage.thoughtsTokenCount === 'number') thinkingTokens = usage.thoughtsTokenCount;
      if (typeof usage.totalTokenCount === 'number') totalTokens = usage.totalTokenCount;
    }
  }

  const latencyMs = performance.now() - start;
  if (totalTokens === 0) {
    totalTokens = promptTokens + completionTokens + thinkingTokens;
  }

  return {
    output: fullOutput,
    latencyMs,
    ttftMs,
    promptTokens,
    completionTokens,
    thinkingTokens,
    totalTokens,
  };
}

export function formatGeminiError(err: unknown, modelId: string): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
    return `Gemini API authorization failed for ${modelId}. Check your key in Settings > Secrets.`;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return `Rate limit or quota exceeded for ${modelId}. Ensure a billing-enabled key is active in Settings > Secrets.`;
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return `Model "${modelId}" was not found or is unavailable for this API key.`;
  }
  return msg;
}
