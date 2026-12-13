import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CopyPlus,
  Loader2,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ASSERTION_PRESETS,
  OPENAI_COMPAT_PRESETS,
  SUITE_TEMPLATES,
} from '../data/presets';
import type {
  AssertionConfig,
  EvaluationSuite,
  GeminiThinkingLevel,
  ProviderConfig,
  ProviderModality,
} from '../types/promptfoo';

interface EndpointsPresetsViewProps {
  providers: ProviderConfig[];
  onUpdateProvider: (provider: ProviderConfig) => void;
  onAddProvider: (provider: ProviderConfig) => void;
  onAddProvidersBatch: (providers: ProviderConfig[]) => void;
  onDeleteProvider: (id: string) => void;
  onLoadTemplateSuite: (template: EvaluationSuite) => void;
  onAppendDefaultAssertion: (assertion: AssertionConfig) => void;
  onNotify: (msg: string) => void;
}

const THINKING_LEVELS: GeminiThinkingLevel[] = [
  'DEFAULT',
  'LOW',
  'MEDIUM',
  'HIGH',
  'XHIGH',
  'MINIMAL',
];

const MODALITY_TABS: Array<{ id: 'all' | ProviderModality; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'text', label: 'Text & Reasoning' },
  { id: 'image', label: 'Image' },
  { id: 'audio', label: 'Audio & TTS' },
  { id: 'embedding', label: 'Embeddings' },
  { id: 'decisions', label: 'Decisions' },
  { id: 'live', label: 'Live API' },
  { id: 'video', label: 'Video & World' },
  { id: 'music', label: 'Music' },
];

const MODALITY_LABELS: Record<ProviderModality, string> = {
  text: 'Text & Reasoning',
  image: 'Image',
  audio: 'Audio & Speech',
  embedding: 'Embeddings',
  decisions: 'Decisions API',
  live: 'Live API',
  video: 'Video & World',
  music: 'Music',
};

function supportsThinking(p: ProviderConfig): boolean {
  if (p.modality && p.modality !== 'text') return false;
  const id = p.modelId.toLowerCase();
  return id.startsWith('gemini-3') || id.startsWith('gemini-4');
}

export function EndpointsPresetsView({
  providers,
  onUpdateProvider,
  onAddProvider,
  onAddProvidersBatch,
  onDeleteProvider,
  onLoadTemplateSuite,
  onAppendDefaultAssertion,
  onNotify,
}: EndpointsPresetsViewProps) {
  const [envStatus, setEnvStatus] = useState<{
    geminiConfigured: boolean;
    status: Record<string, { allowed: boolean; configured: boolean }>;
  }>({ geminiConfigured: true, status: {} });

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; message: string }>
  >({});

  // Gemini catalog filtering & live API sync
  const [modalityFilter, setModalityFilter] = useState<'all' | ProviderModality>('all');
  const [geminiSearch, setGeminiSearch] = useState('');
  const [syncingGemini, setSyncingGemini] = useState(false);
  const [customGeminiId, setCustomGeminiId] = useState('');

  // New OpenAI-compatible provider form
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://openrouter.ai/api/v1');
  const [modelId, setModelId] = useState('');
  const [apiKeyEnvar, setApiKeyEnvar] = useState('OPENROUTER_API_KEY');
  const [inputPrice, setInputPrice] = useState('0.50');
  const [outputPrice, setOutputPrice] = useState('1.50');
  const [headerKey, setHeaderKey] = useState('');
  const [headerVal, setHeaderVal] = useState('');

  useEffect(() => {
    const envNames = Array.from(
      new Set([
        'OPENAI_API_KEY',
        'OPENROUTER_API_KEY',
        'GROQ_API_KEY',
        'TOGETHER_API_KEY',
        'OPENAI_COMPAT_API_KEY',
        ...providers.map((p) => p.apiKeyEnvar).filter((x): x is string => Boolean(x)),
      ])
    );

    fetch('/api/providers/env-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ names: envNames }),
    })
      .then((r) => r.json())
      .then((data) => setEnvStatus(data))
      .catch(() => {});
  }, [providers]);

  const handleSyncGeminiModels = async () => {
    setSyncingGemini(true);
    try {
      const res = await fetch('/api/providers/gemini-models');
      const data = (await res.json()) as {
        models?: Array<{
          modelId: string;
          label: string;
          description: string;
          modality: ProviderModality;
          evalSupported: boolean;
        }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to sync models from Gemini API');

      const existingModelIds = new Set(
        providers.filter((p) => p.kind === 'gemini').map((p) => p.modelId)
      );

      const additions: ProviderConfig[] = [];
      for (const m of data.models || []) {
        if (existingModelIds.has(m.modelId)) continue;
        additions.push({
          id: `google:${m.modelId}`,
          label: m.label,
          kind: 'gemini',
          modelId: m.modelId,
          modality: m.modality,
          evalSupported: m.evalSupported,
          description: m.description,
          thinkingLevel: m.modality === 'text' ? 'DEFAULT' : undefined,
          pricingPer1M: { input: 0.5, output: 2.0 },
        });
      }

      if (additions.length > 0) {
        onAddProvidersBatch(additions);
        onNotify(
          `Synced ${additions.length} additional live Gemini API model${additions.length === 1 ? '' : 's'} from your account.`
        );
      } else {
        onNotify(
          `Checked ${data.models?.length || 0} live Gemini API models — all available models are already in your catalog.`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to sync Gemini models');
    } finally {
      setSyncingGemini(false);
    }
  };

  const handleAddCustomGemini = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customGeminiId.trim().replace(/^models\//, '');
    if (!cleaned) return;
    if (providers.some((p) => p.kind === 'gemini' && p.modelId === cleaned)) {
      onNotify(`Gemini model "${cleaned}" is already in your catalog.`);
      return;
    }
    const created: ProviderConfig = {
      id: `google:${cleaned}`,
      label: cleaned,
      kind: 'gemini',
      modelId: cleaned,
      modality: 'text',
      evalSupported: true,
      description: 'Custom Google Gemini API model ID.',
      thinkingLevel: 'DEFAULT',
      pricingPer1M: { input: 0.5, output: 2.0 },
    };
    onAddProvider(created);
    setCustomGeminiId('');
    onNotify(`Added Gemini model "${cleaned}".`);
  };

  const handleTestProvider = async (provider: ProviderConfig) => {
    setTestingId(provider.id);
    try {
      const res = await fetch('/api/providers/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        output?: string;
        latencyMs?: number;
        error?: string;
      };
      if (data.ok) {
        setTestResults((prev) => ({
          ...prev,
          [provider.id]: {
            ok: true,
            message: `Connected (${data.latencyMs}ms) · "${data.output}"`,
          },
        }));
      } else {
        setTestResults((prev) => ({
          ...prev,
          [provider.id]: { ok: false, message: data.error || 'Connection failed' },
        }));
      }
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [provider.id]: {
          ok: false,
          message: err instanceof Error ? err.message : 'Network error',
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !baseUrl.trim() || !modelId.trim()) {
      onNotify('Provide a label, Base URL, and Model ID.');
      return;
    }
    const customHeaders: Record<string, string> = {};
    if (headerKey.trim() && headerVal.trim()) {
      customHeaders[headerKey.trim()] = headerVal.trim();
    }
    const created: ProviderConfig = {
      id: `openai:${modelId.trim()}:${Date.now().toString(36)}`,
      label: label.trim(),
      kind: 'openai-compatible',
      modelId: modelId.trim(),
      modality: 'text',
      evalSupported: true,
      baseUrl: baseUrl.trim(),
      apiKeyEnvar: apiKeyEnvar.trim() || undefined,
      customHeaders: Object.keys(customHeaders).length > 0 ? customHeaders : undefined,
      pricingPer1M: {
        input: Math.max(0, Number(inputPrice) || 0),
        output: Math.max(0, Number(outputPrice) || 0),
      },
    };
    onAddProvider(created);
    setLabel('');
    setModelId('');
    setHeaderKey('');
    setHeaderVal('');
    onNotify(`Added OpenAI-compatible provider "${created.label}".`);
  };

  const geminiProviders = useMemo(
    () => providers.filter((p) => p.kind === 'gemini'),
    [providers]
  );

  const filteredGeminiProviders = useMemo(() => {
    const q = geminiSearch.trim().toLowerCase();
    return geminiProviders.filter((p) => {
      const mod = p.modality || 'text';
      if (modalityFilter !== 'all' && mod !== modalityFilter) return false;
      if (q) {
        const hay = `${p.label} ${p.modelId} ${p.description || ''} ${mod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [geminiProviders, modalityFilter, geminiSearch]);

  const compatProviders = providers.filter((p) => p.kind === 'openai-compatible');

  return (
    <div className="p-6 space-y-7 max-w-[1600px] mx-auto">
      {/* Section 1: All Google Gemini API Models */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display font-semibold text-base tracking-tight text-zinc-950 dark:text-zinc-50 tabular-nums">
              Google Gemini API Models ({geminiProviders.length})
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Powered automatically by your server-side Gemini API key · Sync live models directly
              from your API key anytime
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
              GEMINI_API_KEY:{' '}
              <strong
                className={
                  envStatus.geminiConfigured
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }
              >
                {envStatus.geminiConfigured ? 'Configured' : 'Not detected'}
              </strong>
            </span>

            <button
              type="button"
              onClick={handleSyncGeminiModels}
              disabled={syncingGemini}
              className="h-8 px-3 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              {syncingGemini ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{syncingGemini ? 'Syncing API...' : 'Sync Live Gemini Models'}</span>
            </button>
          </div>
        </div>

        {/* Modality Filter Tabs + Search + Custom Model ID */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-[#09090B]">
            {MODALITY_TABS.map((tab) => {
              const count =
                tab.id === 'all'
                  ? geminiProviders.length
                  : geminiProviders.filter((p) => (p.modality || 'text') === tab.id).length;
              if (tab.id !== 'all' && count === 0) return null;
              const active = modalityFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setModalityFilter(tab.id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={geminiSearch}
                onChange={(e) => setGeminiSearch(e.target.value)}
                placeholder="Search Gemini models..."
                className="h-8 pl-8 pr-3 w-48 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
              />
            </div>

            <form onSubmit={handleAddCustomGemini} className="flex items-center gap-1.5">
              <input
                type="text"
                value={customGeminiId}
                onChange={(e) => setCustomGeminiId(e.target.value)}
                placeholder="Add preview model ID..."
                className="h-8 px-2.5 w-44 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
              />
              <button
                type="submit"
                disabled={!customGeminiId.trim()}
                className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-40 flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add ID</span>
              </button>
            </form>
          </div>
        </div>

        {/* Models List */}
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] divide-y divide-zinc-200 dark:divide-zinc-800 max-h-[520px] overflow-y-auto">
          {filteredGeminiProviders.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No Gemini models match this filter.
            </div>
          ) : (
            filteredGeminiProviders.map((provider) => {
              const testRes = testResults[provider.id];
              const mod = provider.modality || 'text';
              const canEval = provider.evalSupported !== false;
              const modalityColor: Record<ProviderModality, string> = {
                text: 'text-sky-600 dark:text-sky-400',
                image: 'text-violet-600 dark:text-violet-400',
                audio: 'text-amber-600 dark:text-amber-400',
                embedding: 'text-teal-600 dark:text-teal-400',
                decisions: 'text-indigo-600 dark:text-indigo-400',
                live: 'text-cyan-600 dark:text-cyan-400',
                video: 'text-rose-600 dark:text-rose-400',
                music: 'text-fuchsia-600 dark:text-fuchsia-400',
              };
              return (
                <div
                  key={provider.id}
                  className={`px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                    testRes
                      ? testRes.ok
                        ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                        : 'bg-rose-50/40 dark:bg-rose-950/15'
                      : 'hover:bg-zinc-50/70 dark:hover:bg-zinc-900/35'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-950 dark:text-zinc-100">
                      <span>{provider.label}</span>
                      <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 font-normal">
                        · {provider.modelId}
                      </span>
                      <span className={`text-[11px] font-medium ${modalityColor[mod]}`}>
                        · {MODALITY_LABELS[mod]}
                      </span>
                      {provider.tier === 'paid' && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          · Paid tier
                        </span>
                      )}
                      {!canEval && (
                        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                          · Specialized API
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {provider.description}
                    </p>
                    {testRes && (
                      <div
                        className={`mt-2 px-2.5 py-1.5 rounded border text-xs flex items-center gap-1.5 ${
                          testRes.ok
                            ? 'border-emerald-300/80 dark:border-emerald-500/35 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                            : 'border-rose-300/80 dark:border-rose-500/35 bg-rose-50/80 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                        }`}
                      >
                        {testRes.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                        )}
                        <span className="break-words font-mono">{testRes.message}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {supportsThinking(provider) && (
                      <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>Thinking:</span>
                        <select
                          value={provider.thinkingLevel || 'DEFAULT'}
                          onChange={(e) =>
                            onUpdateProvider({
                              ...provider,
                              thinkingLevel: e.target.value as GeminiThinkingLevel,
                            })
                          }
                          className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] font-mono text-xs text-zinc-800 dark:text-zinc-200"
                        >
                          {THINKING_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {canEval ? (
                      <button
                        type="button"
                        disabled={testingId === provider.id}
                        onClick={() => handleTestProvider(provider)}
                        className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] hover:border-emerald-500/60 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/25 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                      >
                        {testingId === provider.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <PlugZap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span>Test</span>
                      </button>
                    ) : (
                      <span className={`text-[11px] font-mono font-medium whitespace-nowrap ${modalityColor[mod]}`}>
                        {MODALITY_LABELS[mod]}
                      </span>
                    )}

                    {!provider.builtIn && (
                      <button
                        type="button"
                        onClick={() => onDeleteProvider(provider.id)}
                        title="Remove synced/custom Gemini model"
                        className="h-8 w-8 rounded-md border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Section 2: OpenAI-Compatible Endpoints */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-50">
            OpenAI-Compatible Endpoints
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Connect any <code className="font-mono text-[11px]">/v1/chat/completions</code> endpoint
            (OpenRouter, Groq, Together, OpenAI, or public vLLM/Ollama gateways). Uses
            Promptfoo&apos;s <code className="font-mono text-[11px]">apiKeyEnvar</code> convention
            so secret keys stay strictly in Settings &gt; Secrets on the server.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-500 dark:text-zinc-400 mr-1">Quick Fill:</span>
          {OPENAI_COMPAT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setLabel(preset.label);
                setBaseUrl(preset.baseUrl || '');
                setModelId(preset.modelId);
                setApiKeyEnvar(preset.apiKeyEnvar || '');
                setInputPrice(String(preset.pricingPer1M.input));
                setOutputPrice(String(preset.pricingPer1M.output));
              }}
              className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:bg-zinc-50 dark:hover:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleCreateCustom}
            className="lg:col-span-5 p-4 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] space-y-3.5"
          >
            <h3 className="font-display font-semibold text-xs text-zinc-900 dark:text-zinc-100">
              Add OpenAI-Compatible Provider
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Display Label
                </label>
                <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Groq Llama 3.3 70B"
                  className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Model ID
                </label>
                <input
                  type="text"
                  required
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  placeholder="llama-3.3-70b-versatile"
                  className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                Base URL (HTTPS OpenAI-compatible root)
              </label>
              <input
                type="url"
                required
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.groq.com/openai/v1"
                className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                Server Secret Env Var Name (<code className="font-mono">apiKeyEnvar</code>, leave blank if public)
              </label>
              <input
                type="text"
                value={apiKeyEnvar}
                onChange={(e) => setApiKeyEnvar(e.target.value.toUpperCase())}
                placeholder="OPENROUTER_API_KEY"
                className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
              />
              {apiKeyEnvar.trim() && (
                <div className="text-[11px] font-mono mt-1 text-zinc-500 dark:text-zinc-400">
                  Server env status:{' '}
                  {envStatus.status[apiKeyEnvar.trim()]?.configured ? (
                    <span className="text-emerald-600 dark:text-emerald-400">Set in server env</span>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400">
                      Add {apiKeyEnvar.trim()} in Settings &gt; Secrets
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Input $/1M tokens
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={inputPrice}
                  onChange={(e) => setInputPrice(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Output $/1M tokens
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={outputPrice}
                  onChange={(e) => setOutputPrice(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Optional Header Name
                </label>
                <input
                  type="text"
                  value={headerKey}
                  onChange={(e) => setHeaderKey(e.target.value)}
                  placeholder="X-Title"
                  className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Optional Header Value
                </label>
                <input
                  type="text"
                  value={headerVal}
                  onChange={(e) => setHeaderVal(e.target.value)}
                  placeholder="Promptfoo Studio"
                  className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono text-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-8 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Endpoint Provider</span>
            </button>
          </form>

          <div className="lg:col-span-7 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] divide-y divide-zinc-200 dark:divide-zinc-800">
            <div className="px-4 py-2.5 bg-[#FAFAFA] dark:bg-[#09090B] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
              Configured OpenAI-Compatible Providers ({compatProviders.length})
            </div>

            {compatProviders.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No custom OpenAI-compatible endpoints added yet. Use a quick preset or fill the form
                on the left to benchmark external models alongside Gemini.
              </div>
            ) : (
              compatProviders.map((provider) => {
                const testRes = testResults[provider.id];
                const envInfo = provider.apiKeyEnvar
                  ? envStatus.status[provider.apiKeyEnvar]
                  : undefined;
                return (
                  <div
                    key={provider.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                        {provider.label}
                      </div>
                      <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {provider.modelId} · {provider.baseUrl}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-1">
                        Auth:{' '}
                        {provider.apiKeyEnvar
                          ? `${provider.apiKeyEnvar} (${envInfo?.configured ? 'set' : 'unset on server'})`
                          : 'Public / No Auth'}
                      </div>
                      {testRes && (
                        <div
                          className={`mt-1.5 text-xs flex items-center gap-1.5 ${
                            testRes.ok
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {testRes.ok ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="font-mono">{testRes.message}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={testingId === provider.id}
                        onClick={() => handleTestProvider(provider)}
                        className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                      >
                        {testingId === provider.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span>Test</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProvider(provider.id)}
                        className="h-8 w-8 rounded-md border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Section 3: Starter Suite Templates & Assertion Presets */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-3">
          <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-50">
            Promptfoo Starter Templates (<code className="font-mono text-xs text-zinc-500">promptfoo init</code>)
          </h2>
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] divide-y divide-zinc-200 dark:divide-zinc-800">
            {SUITE_TEMPLATES.map((tpl) => (
              <div key={tpl.id} className="p-4 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                    {tpl.name}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {tpl.description}
                  </p>
                  <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {tpl.prompts.length} prompts · {tpl.tests.length} tests ·{' '}
                    {tpl.redteam.plugins.length} redteam plugins
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onLoadTemplateSuite(tpl)}
                  className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Load as New Suite</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-50">
            Assertion Presets
          </h2>
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] divide-y divide-zinc-200 dark:divide-zinc-800">
            {ASSERTION_PRESETS.map((preset) => (
              <div key={preset.label} className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-950 dark:text-zinc-100">
                    {preset.label}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {preset.description}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onAppendDefaultAssertion({
                      ...preset.assertion,
                      id: `preset-${Date.now().toString(36)}`,
                    })
                  }
                  className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 whitespace-nowrap shrink-0 transition-colors"
                >
                  Add Default
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
