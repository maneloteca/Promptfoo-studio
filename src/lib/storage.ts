import { DEFAULT_PROVIDERS, SUITE_TEMPLATES } from '../data/presets';
import type {
  CachedResponseEntry,
  EvalRun,
  EvaluationSuite,
  ProviderConfig,
} from '../types/promptfoo';

const KEYS = {
  SUITES: 'promptfoo-studio:suites:v1',
  ACTIVE_SUITE: 'promptfoo-studio:active-suite:v1',
  PROVIDERS: 'promptfoo-studio:providers:v1',
  RUNS: 'promptfoo-studio:runs:v1',
  CACHE: 'promptfoo-studio:cache:v1',
  THEME: 'promptfoo-studio:theme',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSuites(): EvaluationSuite[] {
  const stored = safeRead<EvaluationSuite[] | null>(KEYS.SUITES, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    return SUITE_TEMPLATES;
  }
  return stored;
}

export function saveSuites(suites: EvaluationSuite[]): void {
  safeWrite(KEYS.SUITES, suites);
}

export function loadActiveSuiteId(suites: EvaluationSuite[]): string {
  const saved = localStorage.getItem(KEYS.ACTIVE_SUITE);
  if (saved && suites.some((s) => s.id === saved)) {
    return saved;
  }
  return suites[0]?.id || 'suite-support-json';
}

export function saveActiveSuiteId(id: string): void {
  try {
    localStorage.setItem(KEYS.ACTIVE_SUITE, id);
  } catch {}
}

export function loadProviders(): ProviderConfig[] {
  const stored = safeRead<ProviderConfig[] | null>(KEYS.PROVIDERS, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    return DEFAULT_PROVIDERS;
  }
  // Keep built-in Gemini catalog up to date while preserving user thinkingLevel & custom endpoints
  const byId = new Map<string, ProviderConfig>();
  for (const def of DEFAULT_PROVIDERS) byId.set(def.id, def);
  for (const p of stored) {
    const def = byId.get(p.id);
    if (def) {
      byId.set(p.id, {
        ...def,
        thinkingLevel: p.thinkingLevel ?? def.thinkingLevel,
      });
    } else {
      byId.set(p.id, p);
    }
  }
  return Array.from(byId.values());
}

export function saveProviders(providers: ProviderConfig[]): void {
  safeWrite(KEYS.PROVIDERS, providers);
}

export function loadRuns(): EvalRun[] {
  return safeRead<EvalRun[]>(KEYS.RUNS, []);
}

export function saveRuns(runs: EvalRun[]): void {
  // Keep latest 30 runs to prevent overflowing browser storage
  safeWrite(KEYS.RUNS, runs.slice(0, 30));
}

export function loadCache(): Record<string, CachedResponseEntry> {
  return safeRead<Record<string, CachedResponseEntry>>(KEYS.CACHE, {});
}

export function saveCache(cache: Record<string, CachedResponseEntry>): void {
  const entries = Object.entries(cache);
  if (entries.length > 250) {
    const trimmed = Object.fromEntries(entries.slice(entries.length - 250));
    safeWrite(KEYS.CACHE, trimmed);
    return;
  }
  safeWrite(KEYS.CACHE, cache);
}

export function clearResponseCache(): void {
  try {
    localStorage.removeItem(KEYS.CACHE);
  } catch {}
}

export function computeCacheKey(
  providerId: string,
  modelId: string,
  renderedPrompt: string,
  systemInstruction?: string
): string {
  const str = `${providerId}::${modelId}::${systemInstruction || ''}::${renderedPrompt}`;
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `pf_${(hash >>> 0).toString(16)}`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportRunToCsv(run: EvalRun): string {
  const headers = [
    'Test ID',
    'Prompt',
    'Provider',
    'Model',
    'Status',
    'Score',
    'Latency (ms)',
    'TTFT (ms)',
    'Prompt Tokens',
    'Completion Tokens',
    'Total Tokens',
    'Est. Cost (USD)',
    'Output',
  ];

  const escape = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };

  const rows = Object.values(run.results).map((cell) => {
    const promptLabel = run.prompts.find((p) => p.id === cell.promptId)?.label || cell.promptId;
    return [
      cell.testId,
      promptLabel,
      cell.providerLabel,
      cell.modelId,
      cell.status,
      cell.score.toFixed(2),
      Math.round(cell.latencyMs),
      cell.ttftMs !== null ? Math.round(cell.ttftMs) : '',
      cell.promptTokens,
      cell.completionTokens,
      cell.totalTokens,
      cell.estimatedCostUsd.toFixed(6),
      cell.output,
    ]
      .map(escape)
      .join(',');
  });

  return [headers.map(escape).join(','), ...rows].join('\n');
}
