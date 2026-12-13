import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Folder,
  FolderInput,
  Library,
  Loader2,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  Sliders,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { OPENAI_COMPAT_PRESETS, SUITE_TEMPLATES } from '../data/presets';
import type {
  AssertionConfig,
  AssertionType,
  EvalRun,
  EvaluationSuite,
  GeminiThinkingLevel,
  GlobalAssertionItem,
  PromptTemplate,
  ProviderConfig,
  ProviderModality,
  RepoFolder,
  RepoSection,
  RepositoryState,
  TestCase,
} from '../types/promptfoo';
import {
  collectAllTags,
  getDescendantFolderIds,
  getFolderPath,
  getSuiteUsageCount,
  resolveSuite,
} from '../lib/repository';
import { extractVariables } from '../lib/yaml';
import { FolderTreePane, type FolderSelection } from './FolderTreePane';
import { InlineTags, type RepoSortOption, TagFilterBar, TagInput } from './TagInput';
import { type PickerKind, RepositoryPickerModal } from './RepositoryPickerModal';

interface RepositoryViewProps {
  section: RepoSection;
  repository: RepositoryState;
  suites: EvaluationSuite[];
  providers: ProviderConfig[];
  runs: EvalRun[];
  activeSuiteId: string;
  // Folder mutations
  onCreateFolder: (section: RepoSection, name: string, parentId: string | null) => string;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  // Suite mutations
  onCreateSuite: (folderId?: string | null) => EvaluationSuite;
  onUpdateSuiteById: (id: string, updater: (suite: EvaluationSuite) => EvaluationSuite) => void;
  onDeleteSuite: (id: string) => void;
  onLoadTemplateSuite: (tpl: EvaluationSuite) => void;
  onOpenSuiteInDesign: (id: string) => void;
  onOpenSuiteInMatrix: (id: string) => void;
  // Prompt mutations
  onCreatePrompt: (prompt: PromptTemplate) => void;
  onUpdatePrompt: (prompt: PromptTemplate) => void;
  onDeletePrompt: (id: string) => void;
  // TestCase mutations
  onCreateTestCase: (test: TestCase) => void;
  onUpdateTestCase: (test: TestCase) => void;
  onDeleteTestCase: (id: string) => void;
  // Global Assertion mutations
  onCreateGlobalAssertion: (item: GlobalAssertionItem) => void;
  onUpdateGlobalAssertion: (item: GlobalAssertionItem) => void;
  onDeleteGlobalAssertion: (id: string) => void;
  // Provider/Model mutations
  onAddProvider: (provider: ProviderConfig) => void;
  onAddProvidersBatch: (providers: ProviderConfig[]) => void;
  onUpdateProvider: (provider: ProviderConfig) => void;
  onDeleteProvider: (id: string) => void;
  onNotify: (msg: string) => void;
}

const SECTION_META: Record<RepoSection, { title: string; subtitle: string; singular: string }> = {
  suites: {
    title: 'Evaluation Suites',
    subtitle: 'Assemble suites by linking reusable Prompts, Test Cases, Models, and Global Assertions',
    singular: 'Suite',
  },
  tests: {
    title: 'Test Cases',
    subtitle: 'Reusable input variable sets and per-test assertions shared across evaluation suites',
    singular: 'Test Case',
  },
  prompts: {
    title: 'Prompts',
    subtitle: 'Canonical system instructions and {{variable}} templates linked live into suites',
    singular: 'Prompt',
  },
  models: {
    title: 'Models',
    subtitle: 'Google Gemini API catalog, live sync, and OpenAI-compatible inference endpoints',
    singular: 'Model',
  },
  assertions: {
    title: 'Global Assertions',
    subtitle: 'Reusable quality, schema, latency, cost, and LLM-rubric guardrails',
    singular: 'Global Assertion',
  },
};

const ASSERTION_TYPES: AssertionType[] = [
  'is-json',
  'contains',
  'icontains',
  'not-contains',
  'equals',
  'regex',
  'javascript',
  'latency',
  'cost',
  'llm-rubric',
  'factuality',
];

const THINKING_LEVELS: GeminiThinkingLevel[] = [
  'DEFAULT',
  'LOW',
  'MEDIUM',
  'HIGH',
  'XHIGH',
  'MINIMAL',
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

export function RepositoryView({
  section,
  repository,
  suites,
  providers,
  runs,
  activeSuiteId,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateSuite,
  onUpdateSuiteById,
  onDeleteSuite,
  onLoadTemplateSuite,
  onOpenSuiteInDesign,
  onOpenSuiteInMatrix,
  onCreatePrompt,
  onUpdatePrompt,
  onDeletePrompt,
  onCreateTestCase,
  onUpdateTestCase,
  onDeleteTestCase,
  onCreateGlobalAssertion,
  onUpdateGlobalAssertion,
  onDeleteGlobalAssertion,
  onAddProvider,
  onAddProvidersBatch,
  onUpdateProvider,
  onDeleteProvider,
  onNotify,
}: RepositoryViewProps) {
  const [selectedFolder, setSelectedFolder] = useState<FolderSelection>('all');
  const [search, setSearch] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<RepoSortOption>('updated');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Picker modal for assembling a suite inside Repository / Evaluation Suites
  const [pickerKind, setPickerKind] = useState<PickerKind | null>(null);

  // Model-specific state
  const [syncingGemini, setSyncingGemini] = useState(false);
  const [customGeminiId, setCustomGeminiId] = useState('');
  const [showAddCompat, setShowAddCompat] = useState(false);
  const [compatLabel, setCompatLabel] = useState('');
  const [compatBaseUrl, setCompatBaseUrl] = useState('https://openrouter.ai/api/v1');
  const [compatModelId, setCompatModelId] = useState('');
  const [compatApiKeyEnvar, setCompatApiKeyEnvar] = useState('OPENROUTER_API_KEY');
  const [compatInputPrice, setCompatInputPrice] = useState('0.50');
  const [compatOutputPrice, setCompatOutputPrice] = useState('1.50');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [envStatus, setEnvStatus] = useState<{
    geminiConfigured: boolean;
    status: Record<string, { allowed: boolean; configured: boolean }>;
  }>({ geminiConfigured: true, status: {} });

  // Reset filters when switching Repository sections
  useEffect(() => {
    setSelectedFolder('all');
    setSearch('');
    setSelectedTags([]);
    setSelectedItemId(section === 'suites' ? activeSuiteId : null);
  }, [section, activeSuiteId]);

  useEffect(() => {
    if (section !== 'models') return;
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
  }, [section, providers]);

  const sectionFolders = useMemo(
    () => repository.folders.filter((f) => f.section === section),
    [repository.folders, section]
  );

  const rawItemsForTree = useMemo(() => {
    if (section === 'suites') return suites;
    if (section === 'tests') return repository.testCases;
    if (section === 'prompts') return repository.prompts;
    if (section === 'models') return providers;
    return repository.globalAssertions;
  }, [section, suites, repository, providers]);

  const availableTags = useMemo(() => collectAllTags(rawItemsForTree), [rawItemsForTree]);

  const matchesFolderAndTags = (
    item: { folderId?: string | null; tags?: string[] },
    textHaystack: string
  ) => {
    if (selectedFolder === 'unfiled') {
      if (item.folderId && sectionFolders.some((f) => f.id === item.folderId)) return false;
    } else if (selectedFolder !== 'all') {
      const allowed = getDescendantFolderIds(sectionFolders, selectedFolder);
      if (!item.folderId || !allowed.has(item.folderId)) return false;
    }
    if (selectedTags.length > 0) {
      const tagsLower = (item.tags || []).map((t) => t.toLowerCase());
      if (!selectedTags.every((t) => tagsLower.includes(t))) return false;
    }
    const q = search.trim().toLowerCase();
    if (q && !textHaystack.toLowerCase().includes(q)) return false;
    return true;
  };

  const sortItems = <T extends { id: string; tags?: string[]; updatedAt?: string }>(
    list: T[],
    getName: (item: T) => string,
    getUsage: (item: T) => number
  ): T[] => {
    const copy = [...list];
    copy.sort((a, b) => {
      if (sortBy === 'name-asc') return getName(a).localeCompare(getName(b));
      if (sortBy === 'name-desc') return getName(b).localeCompare(getName(a));
      if (sortBy === 'usage') return getUsage(b) - getUsage(a);
      if (sortBy === 'tag') {
        const ta = a.tags?.[0] || 'zzz';
        const tb = b.tags?.[0] || 'zzz';
        return ta.localeCompare(tb) || getName(a).localeCompare(getName(b));
      }
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
    return copy;
  };

  const filteredSuites = useMemo(
    () =>
      sortItems(
        suites.filter((s) =>
          matchesFolderAndTags(s, `${s.name} ${s.description} ${(s.tags || []).join(' ')}`)
        ),
        (s) => s.name,
        (s) => runs.filter((r) => r.suiteId === s.id).length
      ),
    [suites, selectedFolder, sectionFolders, selectedTags, search, sortBy, runs]
  );

  const filteredTests = useMemo(
    () =>
      sortItems(
        repository.testCases.filter((t) =>
          matchesFolderAndTags(
            t,
            `${t.description || ''} ${Object.values(t.vars || {}).join(' ')} ${(t.tags || []).join(' ')}`
          )
        ),
        (t) => t.description || t.id,
        (t) => getSuiteUsageCount(suites, 'tests', t.id)
      ),
    [repository.testCases, selectedFolder, sectionFolders, selectedTags, search, sortBy, suites]
  );

  const filteredPrompts = useMemo(
    () =>
      sortItems(
        repository.prompts.filter((p) =>
          matchesFolderAndTags(
            p,
            `${p.label} ${p.raw} ${p.systemInstruction || ''} ${(p.tags || []).join(' ')}`
          )
        ),
        (p) => p.label,
        (p) => getSuiteUsageCount(suites, 'prompts', p.id)
      ),
    [repository.prompts, selectedFolder, sectionFolders, selectedTags, search, sortBy, suites]
  );

  const filteredModels = useMemo(
    () =>
      sortItems(
        providers.filter((p) =>
          matchesFolderAndTags(
            p,
            `${p.label} ${p.modelId} ${p.description || ''} ${p.modality || ''} ${(p.tags || []).join(' ')}`
          )
        ),
        (p) => p.label,
        (p) => getSuiteUsageCount(suites, 'models', p.id)
      ),
    [providers, selectedFolder, sectionFolders, selectedTags, search, sortBy, suites]
  );

  const filteredAssertions = useMemo(
    () =>
      sortItems(
        repository.globalAssertions.filter((g) =>
          matchesFolderAndTags(
            g,
            `${g.name} ${g.description || ''} ${g.assertion.type} ${g.assertion.value || ''} ${(g.tags || []).join(' ')}`
          )
        ),
        (g) => g.name,
        (g) => getSuiteUsageCount(suites, 'assertions', g.id)
      ),
    [repository.globalAssertions, selectedFolder, sectionFolders, selectedTags, search, sortBy, suites]
  );

  const activeFolderForCreation =
    selectedFolder !== 'all' && selectedFolder !== 'unfiled' ? selectedFolder : null;

  // Quick creators
  const handleCreatePrimaryItem = () => {
    const ts = new Date().toISOString();
    if (section === 'suites') {
      const created = onCreateSuite(activeFolderForCreation);
      setSelectedItemId(created.id);
      return;
    }
    if (section === 'tests') {
      const created: TestCase = {
        id: `test-${Date.now().toString(36)}`,
        description: `New Test Case ${repository.testCases.length + 1}`,
        vars: { input: '' },
        assert: [{ id: `a-${Date.now().toString(36)}`, type: 'icontains', value: '' }],
        folderId: activeFolderForCreation,
        tags: [],
        updatedAt: ts,
      };
      onCreateTestCase(created);
      setSelectedItemId(created.id);
      return;
    }
    if (section === 'prompts') {
      const created: PromptTemplate = {
        id: `prompt-${Date.now().toString(36)}`,
        label: `Prompt Template ${repository.prompts.length + 1}`,
        systemInstruction: 'Be concise, accurate, and directly answer the request.',
        raw: 'Answer the following request:\n\n{{input}}',
        folderId: activeFolderForCreation,
        tags: [],
        updatedAt: ts,
      };
      onCreatePrompt(created);
      setSelectedItemId(created.id);
      return;
    }
    if (section === 'assertions') {
      const id = `ga-${Date.now().toString(36)}`;
      const created: GlobalAssertionItem = {
        id,
        name: `Global Assertion ${repository.globalAssertions.length + 1}`,
        description: 'Reusable evaluation guardrail',
        assertion: { id, type: 'icontains', value: '' },
        folderId: activeFolderForCreation,
        tags: ['guardrail'],
        updatedAt: ts,
      };
      onCreateGlobalAssertion(created);
      setSelectedItemId(created.id);
      return;
    }
    if (section === 'models') {
      setShowAddCompat((v) => !v);
    }
  };

  // Model handlers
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

      const existingIds = new Set(providers.filter((p) => p.kind === 'gemini').map((p) => p.modelId));
      const additions: ProviderConfig[] = [];
      for (const m of data.models || []) {
        if (existingIds.has(m.modelId)) continue;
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
          folderId: m.modality === 'text' ? 'fld-models-gemini-text' : 'fld-models-gemini-multi',
          tags: ['gemini', m.modality, 'synced'],
          updatedAt: new Date().toISOString(),
        });
      }
      if (additions.length > 0) {
        onAddProvidersBatch(additions);
        onNotify(`Synced ${additions.length} additional live Gemini model(s).`);
      } else {
        onNotify(`Checked ${data.models?.length || 0} Gemini models — catalog is up to date.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to sync Gemini models.');
    } finally {
      setSyncingGemini(false);
    }
  };

  const handleAddCustomGemini = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customGeminiId.trim().replace(/^models\//, '');
    if (!cleaned) return;
    if (providers.some((p) => p.kind === 'gemini' && p.modelId === cleaned)) {
      onNotify(`Gemini model "${cleaned}" is already in the Repository.`);
      return;
    }
    onAddProvider({
      id: `google:${cleaned}`,
      label: cleaned,
      kind: 'gemini',
      modelId: cleaned,
      modality: 'text',
      evalSupported: true,
      description: 'Custom Google Gemini API model ID.',
      thinkingLevel: 'DEFAULT',
      pricingPer1M: { input: 0.5, output: 2.0 },
      folderId: activeFolderForCreation ?? 'fld-models-gemini-text',
      tags: ['gemini', 'custom'],
      updatedAt: new Date().toISOString(),
    });
    setCustomGeminiId('');
    onNotify(`Added Gemini model "${cleaned}" to Repository.`);
  };

  const handleCreateCompat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!compatLabel.trim() || !compatBaseUrl.trim() || !compatModelId.trim()) {
      onNotify('Provide a Display Label, Base URL, and Model ID.');
      return;
    }
    const created: ProviderConfig = {
      id: `openai:${compatModelId.trim()}:${Date.now().toString(36)}`,
      label: compatLabel.trim(),
      kind: 'openai-compatible',
      modelId: compatModelId.trim(),
      modality: 'text',
      evalSupported: true,
      baseUrl: compatBaseUrl.trim(),
      apiKeyEnvar: compatApiKeyEnvar.trim() || undefined,
      pricingPer1M: {
        input: Math.max(0, Number(compatInputPrice) || 0),
        output: Math.max(0, Number(compatOutputPrice) || 0),
      },
      folderId: activeFolderForCreation ?? 'fld-models-compat',
      tags: ['openai-compat', 'custom'],
      updatedAt: new Date().toISOString(),
    };
    onAddProvider(created);
    setCompatLabel('');
    setCompatModelId('');
    setShowAddCompat(false);
    setSelectedItemId(created.id);
    onNotify(`Added "${created.label}" to Repository / Models.`);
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
      setTestResults((prev) => ({
        ...prev,
        [provider.id]: data.ok
          ? { ok: true, message: `Connected (${data.latencyMs}ms) · "${data.output}"` }
          : { ok: false, message: data.error || 'Connection failed' },
      }));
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

  const meta = SECTION_META[section];

  const selectedSuite = section === 'suites'
    ? suites.find((s) => s.id === selectedItemId) || filteredSuites[0] || null
    : null;
  const resolvedSelectedSuite = selectedSuite ? resolveSuite(selectedSuite, repository) : null;

  const selectedTest = section === 'tests'
    ? repository.testCases.find((t) => t.id === selectedItemId) || filteredTests[0] || null
    : null;

  const selectedPrompt = section === 'prompts'
    ? repository.prompts.find((p) => p.id === selectedItemId) || filteredPrompts[0] || null
    : null;

  const selectedAssertion = section === 'assertions'
    ? repository.globalAssertions.find((g) => g.id === selectedItemId) || filteredAssertions[0] || null
    : null;

  const selectedModel = section === 'models'
    ? providers.find((p) => p.id === selectedItemId) || filteredModels[0] || null
    : null;

  const toggleTagFilter = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  return (
    <div className="flex min-h-[calc(100vh-48px)] bg-white dark:bg-[#09090B]">
      {/* Left Nested Folder Tree */}
      <FolderTreePane
        section={section}
        sectionLabel={meta.title}
        folders={repository.folders}
        items={rawItemsForTree}
        selectedFolder={selectedFolder}
        onSelectFolder={setSelectedFolder}
        onCreateFolder={onCreateFolder}
        onRenameFolder={onRenameFolder}
        onDeleteFolder={onDeleteFolder}
      />

      {/* Right Workspace Pane */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Section Header & Filter/Sort Bar */}
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800/80 space-y-3.5 bg-white dark:bg-[#09090B]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display font-semibold text-base tracking-tight text-zinc-950 dark:text-zinc-50">
                  {meta.title}
                </h1>
                <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                  · {rawItemsForTree.length} total
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{meta.subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {section === 'models' && (
                <>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 hidden xl:inline">
                    GEMINI_API_KEY:{' '}
                    <strong
                      className={
                        envStatus.geminiConfigured
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      {envStatus.geminiConfigured ? 'Configured' : 'Unset'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleSyncGeminiModels}
                    disabled={syncingGemini}
                    className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:bg-zinc-50 dark:hover:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {syncingGemini ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{syncingGemini ? 'Syncing...' : 'Sync Gemini API'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleCreatePrimaryItem}
                className="h-8 px-3 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {section === 'models' ? 'Add OpenAI Endpoint' : `New ${meta.singular}`}
                </span>
              </button>
            </div>
          </div>

          <TagFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder={`Filter ${meta.title.toLowerCase()} by name, content, or tag...`}
            availableTags={availableTags}
            selectedTags={selectedTags}
            onToggleTag={toggleTagFilter}
            onClearTags={() => setSelectedTags([])}
            sortBy={sortBy}
            onSortChange={setSortBy}
            rightSlot={
              section === 'models' ? (
                <form onSubmit={handleAddCustomGemini} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customGeminiId}
                    onChange={(e) => setCustomGeminiId(e.target.value)}
                    placeholder="Add Gemini model ID..."
                    className="h-8 px-2.5 w-44 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!customGeminiId.trim()}
                    className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-40 whitespace-nowrap"
                  >
                    + Add ID
                  </button>
                </form>
              ) : undefined
            }
          />
        </div>

        {/* Optional Add OpenAI-Compatible Endpoint Form (Models section) */}
        {section === 'models' && showAddCompat && (
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#111113]">
            <form onSubmit={handleCreateCompat} className="space-y-3 max-w-4xl">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Add OpenAI-Compatible Endpoint
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-500">Quick Fill:</span>
                  {OPENAI_COMPAT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCompatLabel(preset.label);
                        setCompatBaseUrl(preset.baseUrl || '');
                        setCompatModelId(preset.modelId);
                        setCompatApiKeyEnvar(preset.apiKeyEnvar || '');
                        setCompatInputPrice(String(preset.pricingPer1M.input));
                        setCompatOutputPrice(String(preset.pricingPer1M.output));
                      }}
                      className="h-6 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] text-[11px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowAddCompat(false)}
                    className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  value={compatLabel}
                  onChange={(e) => setCompatLabel(e.target.value)}
                  placeholder="Display Label (e.g. Groq Llama 3.3)"
                  className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] text-xs"
                />
                <input
                  type="text"
                  required
                  value={compatModelId}
                  onChange={(e) => setCompatModelId(e.target.value)}
                  placeholder="Model ID"
                  className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] text-xs font-mono"
                />
                <input
                  type="url"
                  required
                  value={compatBaseUrl}
                  onChange={(e) => setCompatBaseUrl(e.target.value)}
                  placeholder="https://api.groq.com/openai/v1"
                  className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] text-xs font-mono"
                />
                <input
                  type="text"
                  value={compatApiKeyEnvar}
                  onChange={(e) => setCompatApiKeyEnvar(e.target.value.toUpperCase())}
                  placeholder="API Key Env Var"
                  className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] text-xs font-mono"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-500">Input $/1M:</span>
                  <input
                    type="number"
                    step="0.01"
                    value={compatInputPrice}
                    onChange={(e) => setCompatInputPrice(e.target.value)}
                    className="h-7 w-20 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] font-mono text-xs"
                  />
                  <span className="text-zinc-500">Output $/1M:</span>
                  <input
                    type="number"
                    step="0.01"
                    value={compatOutputPrice}
                    onChange={(e) => setCompatOutputPrice(e.target.value)}
                    className="h-7 w-20 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] font-mono text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="h-8 px-3.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium"
                >
                  Save Endpoint Model
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Split Content Area: List (Left) + Editor/Inspector (Right) */}
        <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 min-h-0">
          {/* Item List Column */}
          <div className="xl:col-span-5 border-b xl:border-b-0 xl:border-r border-zinc-200 dark:border-zinc-800/80 divide-y divide-zinc-200/80 dark:divide-zinc-800/80 overflow-y-auto max-h-[calc(100vh-190px)]">
            {section === 'suites' && (
              <>
                {filteredSuites.length === 0 ? (
                  <EmptyListState label="No evaluation suites match this folder/tag filter." />
                ) : (
                  filteredSuites.map((s) => {
                    const resolved = resolveSuite(s, repository);
                    const latest = runs.find((r) => r.suiteId === s.id && r.type === 'eval');
                    const isSelected = selectedSuite?.id === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedItemId(s.id)}
                        className={`w-full px-4 py-3 text-left transition-colors ${
                          isSelected
                            ? 'bg-zinc-100/90 dark:bg-zinc-900/90'
                            : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100 truncate">
                            {s.name}
                          </span>
                          {latest && (
                            <span
                              className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                                latest.summary.passRate >= 80
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : latest.summary.passRate >= 50
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {latest.summary.passRate.toFixed(0)}% PASS
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                          {resolved.prompts.length} prompts · {resolved.tests.length} tests ·{' '}
                          {s.providerIds.length} models · {resolved.defaultTest.assert.length} assertions
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                          <span>{getFolderPath(sectionFolders, s.folderId)}</span>
                          {s.tags && s.tags.length > 0 && (
                            <>
                              <span>·</span>
                              <InlineTags tags={s.tags} />
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}

                {/* Starter templates shortcut at bottom of Suites list */}
                <div className="p-4 bg-[#FAFAFA]/70 dark:bg-[#111113]/40 space-y-2">
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Starter Suite Templates
                  </div>
                  <div className="space-y-1.5">
                    {SUITE_TEMPLATES.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="flex items-center justify-between gap-2 text-xs py-1"
                      >
                        <span className="text-zinc-700 dark:text-zinc-300 truncate">{tpl.name}</span>
                        <button
                          type="button"
                          onClick={() => onLoadTemplateSuite(tpl)}
                          className="text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 whitespace-nowrap shrink-0"
                        >
                          + Clone Template
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {section === 'tests' &&
              (filteredTests.length === 0 ? (
                <EmptyListState label="No test cases match this folder/tag filter." />
              ) : (
                filteredTests.map((t) => {
                  const usage = getSuiteUsageCount(suites, 'tests', t.id);
                  const isSelected = selectedTest?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedItemId(t.id)}
                      className={`w-full px-4 py-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-zinc-100/90 dark:bg-zinc-900/90'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100 truncate">
                          {t.description || t.id}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {usage} {usage === 1 ? 'suite' : 'suites'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {Object.entries(t.vars || {})
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' · ') || 'No variables'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                        <span>{t.assert.length} asserts</span>
                        <span>·</span>
                        <span>{getFolderPath(sectionFolders, t.folderId)}</span>
                        {t.tags && t.tags.length > 0 && (
                          <>
                            <span>·</span>
                            <InlineTags tags={t.tags} />
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              ))}

            {section === 'prompts' &&
              (filteredPrompts.length === 0 ? (
                <EmptyListState label="No prompts match this folder/tag filter." />
              ) : (
                filteredPrompts.map((p) => {
                  const usage = getSuiteUsageCount(suites, 'prompts', p.id);
                  const vars = extractVariables(`${p.systemInstruction || ''}\n${p.raw}`);
                  const isSelected = selectedPrompt?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedItemId(p.id)}
                      className={`w-full px-4 py-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-zinc-100/90 dark:bg-zinc-900/90'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100 truncate">
                          {p.label}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {usage} {usage === 1 ? 'suite' : 'suites'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {p.raw}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                        {vars.length > 0 && (
                          <span className="font-mono text-zinc-600 dark:text-zinc-300">
                            {vars.map((v) => `{{${v}}}`).join(' ')}
                          </span>
                        )}
                        <span>{getFolderPath(sectionFolders, p.folderId)}</span>
                        {p.tags && p.tags.length > 0 && (
                          <>
                            <span>·</span>
                            <InlineTags tags={p.tags} />
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              ))}

            {section === 'assertions' &&
              (filteredAssertions.length === 0 ? (
                <EmptyListState label="No global assertions match this folder/tag filter." />
              ) : (
                filteredAssertions.map((g) => {
                  const usage = getSuiteUsageCount(suites, 'assertions', g.id);
                  const isSelected = selectedAssertion?.id === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedItemId(g.id)}
                      className={`w-full px-4 py-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-zinc-100/90 dark:bg-zinc-900/90'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100 truncate">
                          {g.name}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {usage} {usage === 1 ? 'suite' : 'suites'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {g.assertion.type}
                        {g.assertion.threshold !== undefined
                          ? ` <= ${g.assertion.threshold}`
                          : g.assertion.value
                            ? ` · ${g.assertion.value}`
                            : ''}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                        <span>{getFolderPath(sectionFolders, g.folderId)}</span>
                        {g.tags && g.tags.length > 0 && (
                          <>
                            <span>·</span>
                            <InlineTags tags={g.tags} />
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              ))}

            {section === 'models' &&
              (filteredModels.length === 0 ? (
                <EmptyListState label="No models match this folder/tag filter." />
              ) : (
                filteredModels.map((p) => {
                  const usage = getSuiteUsageCount(suites, 'models', p.id);
                  const testRes = testResults[p.id];
                  const isSelected = selectedModel?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedItemId(p.id)}
                      className={`w-full px-4 py-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-zinc-100/90 dark:bg-zinc-900/90'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100 truncate">
                          {p.label}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {testRes ? (
                            <span
                              className={
                                testRes.ok
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : 'text-rose-600 dark:text-rose-400 font-semibold'
                              }
                            >
                              {testRes.ok ? 'OK' : 'ERR'}
                            </span>
                          ) : (
                            `${usage} ${usage === 1 ? 'suite' : 'suites'}`
                          )}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {p.modelId} · {MODALITY_LABELS[p.modality || 'text']}
                        {p.evalSupported === false ? ' · Specialized' : ''}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                        <span>{getFolderPath(sectionFolders, p.folderId)}</span>
                        {p.tags && p.tags.length > 0 && (
                          <>
                            <span>·</span>
                            <InlineTags tags={p.tags} />
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              ))}
          </div>

          {/* Detail / Editor Column */}
          <div className="xl:col-span-7 p-6 overflow-y-auto max-h-[calc(100vh-190px)]">
            {section === 'suites' && selectedSuite && resolvedSelectedSuite && (
              <SuiteRepositoryEditor
                suite={selectedSuite}
                resolvedSuite={resolvedSelectedSuite}
                folders={sectionFolders}
                allFolders={repository.folders}
                repository={repository}
                providers={providers}
                canDelete={suites.length > 1}
                onUpdateSuite={(updater) => onUpdateSuiteById(selectedSuite.id, updater)}
                onDeleteSuite={() => onDeleteSuite(selectedSuite.id)}
                onOpenPicker={setPickerKind}
                onCreateRepoPrompt={(p) => {
                  onCreatePrompt(p);
                  onUpdateSuiteById(selectedSuite.id, (prev) => ({
                    ...prev,
                    promptIds: [...(prev.promptIds || []), p.id],
                    updatedAt: new Date().toISOString(),
                  }));
                }}
                onCreateRepoTest={(t) => {
                  onCreateTestCase(t);
                  onUpdateSuiteById(selectedSuite.id, (prev) => ({
                    ...prev,
                    testCaseIds: [...(prev.testCaseIds || []), t.id],
                    updatedAt: new Date().toISOString(),
                  }));
                }}
                onCreateRepoAssertion={(ga) => {
                  onCreateGlobalAssertion(ga);
                  onUpdateSuiteById(selectedSuite.id, (prev) => ({
                    ...prev,
                    globalAssertionIds: [...(prev.globalAssertionIds || []), ga.id],
                    updatedAt: new Date().toISOString(),
                  }));
                }}
                onOpenInDesign={() => onOpenSuiteInDesign(selectedSuite.id)}
                onOpenInMatrix={() => onOpenSuiteInMatrix(selectedSuite.id)}
              />
            )}

            {section === 'tests' && selectedTest && (
              <TestCaseRepositoryEditor
                test={selectedTest}
                folders={sectionFolders}
                usageCount={getSuiteUsageCount(suites, 'tests', selectedTest.id)}
                onChange={onUpdateTestCase}
                onDuplicate={() => {
                  const copy: TestCase = {
                    ...selectedTest,
                    id: `test-${Date.now().toString(36)}`,
                    description: `${selectedTest.description || 'Test'} (Copy)`,
                    updatedAt: new Date().toISOString(),
                  };
                  onCreateTestCase(copy);
                  setSelectedItemId(copy.id);
                }}
                onDelete={() => {
                  onDeleteTestCase(selectedTest.id);
                  setSelectedItemId(null);
                }}
              />
            )}

            {section === 'prompts' && selectedPrompt && (
              <PromptRepositoryEditor
                prompt={selectedPrompt}
                folders={sectionFolders}
                usageCount={getSuiteUsageCount(suites, 'prompts', selectedPrompt.id)}
                onChange={onUpdatePrompt}
                onDuplicate={() => {
                  const copy: PromptTemplate = {
                    ...selectedPrompt,
                    id: `prompt-${Date.now().toString(36)}`,
                    label: `${selectedPrompt.label} (Copy)`,
                    updatedAt: new Date().toISOString(),
                  };
                  onCreatePrompt(copy);
                  setSelectedItemId(copy.id);
                }}
                onDelete={() => {
                  onDeletePrompt(selectedPrompt.id);
                  setSelectedItemId(null);
                }}
              />
            )}

            {section === 'assertions' && selectedAssertion && (
              <GlobalAssertionRepositoryEditor
                item={selectedAssertion}
                folders={sectionFolders}
                usageCount={getSuiteUsageCount(suites, 'assertions', selectedAssertion.id)}
                onChange={onUpdateGlobalAssertion}
                onDuplicate={() => {
                  const id = `ga-${Date.now().toString(36)}`;
                  const copy: GlobalAssertionItem = {
                    ...selectedAssertion,
                    id,
                    name: `${selectedAssertion.name} (Copy)`,
                    assertion: { ...selectedAssertion.assertion, id },
                    updatedAt: new Date().toISOString(),
                  };
                  onCreateGlobalAssertion(copy);
                  setSelectedItemId(copy.id);
                }}
                onDelete={() => {
                  onDeleteGlobalAssertion(selectedAssertion.id);
                  setSelectedItemId(null);
                }}
              />
            )}

            {section === 'models' && selectedModel && (
              <ModelRepositoryEditor
                model={selectedModel}
                folders={sectionFolders}
                usageCount={getSuiteUsageCount(suites, 'models', selectedModel.id)}
                testResult={testResults[selectedModel.id]}
                testing={testingId === selectedModel.id}
                onTest={() => handleTestProvider(selectedModel)}
                onChange={onUpdateProvider}
                onDelete={() => {
                  onDeleteProvider(selectedModel.id);
                  setSelectedItemId(null);
                }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Repository Picker Modal (for Evaluation Suites section) */}
      {section === 'suites' && selectedSuite && pickerKind && (
        <RepositoryPickerModal
          open={Boolean(pickerKind)}
          kind={pickerKind}
          folders={repository.folders}
          prompts={repository.prompts}
          testCases={repository.testCases}
          providers={providers}
          globalAssertions={repository.globalAssertions}
          selectedIds={
            pickerKind === 'prompts'
              ? selectedSuite.promptIds || []
              : pickerKind === 'tests'
                ? selectedSuite.testCaseIds || []
                : pickerKind === 'models'
                  ? selectedSuite.providerIds || []
                  : selectedSuite.globalAssertionIds || []
          }
          onConfirm={(nextIds) => {
            onUpdateSuiteById(selectedSuite.id, (prev) => ({
              ...prev,
              ...(pickerKind === 'prompts' ? { promptIds: nextIds } : {}),
              ...(pickerKind === 'tests' ? { testCaseIds: nextIds } : {}),
              ...(pickerKind === 'models' ? { providerIds: nextIds } : {}),
              ...(pickerKind === 'assertions' ? { globalAssertionIds: nextIds } : {}),
              updatedAt: new Date().toISOString(),
            }));
          }}
          onClose={() => setPickerKind(null)}
        />
      )}
    </div>
  );
}

function EmptyListState({ label }: { label: string }) {
  return (
    <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">{label}</div>
  );
}

function FolderSelect({
  folders,
  value,
  onChange,
}: {
  folders: RepoFolder[];
  value?: string | null;
  onChange: (next: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs text-zinc-800 dark:text-zinc-200"
      >
        <option value="">Unfiled</option>
        {folders.map((f) => (
          <option key={f.id} value={f.id}>
            {getFolderPath(folders, f.id)}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ------------------ 1. SUITE EDITOR IN REPOSITORY ------------------ */
function SuiteRepositoryEditor({
  suite,
  resolvedSuite,
  folders,
  repository,
  providers,
  canDelete,
  onUpdateSuite,
  onDeleteSuite,
  onOpenPicker,
  onCreateRepoPrompt,
  onCreateRepoTest,
  onCreateRepoAssertion,
  onOpenInDesign,
  onOpenInMatrix,
}: {
  suite: EvaluationSuite;
  resolvedSuite: EvaluationSuite;
  folders: RepoFolder[];
  allFolders: RepoFolder[];
  repository: RepositoryState;
  providers: ProviderConfig[];
  canDelete: boolean;
  onUpdateSuite: (updater: (s: EvaluationSuite) => EvaluationSuite) => void;
  onDeleteSuite: () => void;
  onOpenPicker: (kind: PickerKind) => void;
  onCreateRepoPrompt: (p: PromptTemplate) => void;
  onCreateRepoTest: (t: TestCase) => void;
  onCreateRepoAssertion: (g: GlobalAssertionItem) => void;
  onOpenInDesign: () => void;
  onOpenInMatrix: () => void;
}) {
  const attachedModels = suite.providerIds
    .map((id) => providers.find((p) => p.id === id))
    .filter((p): p is ProviderConfig => Boolean(p));

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex-1 min-w-[220px] space-y-2">
          <input
            type="text"
            value={suite.name}
            onChange={(e) =>
              onUpdateSuite((prev) => ({
                ...prev,
                name: e.target.value,
                updatedAt: new Date().toISOString(),
              }))
            }
            className="w-full font-display font-semibold text-base bg-transparent text-zinc-950 dark:text-zinc-50 border-b border-transparent hover:border-zinc-300 dark:hover:border-zinc-700 focus:border-zinc-500 focus:outline-none pb-0.5"
          />
          <input
            type="text"
            value={suite.description}
            onChange={(e) =>
              onUpdateSuite((prev) => ({
                ...prev,
                description: e.target.value,
                updatedAt: new Date().toISOString(),
              }))
            }
            placeholder="Suite description..."
            className="w-full text-xs bg-transparent text-zinc-500 dark:text-zinc-400 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenInDesign}
            className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Open in Design &amp; Run</span>
          </button>
          <button
            type="button"
            onClick={onOpenInMatrix}
            className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 whitespace-nowrap"
          >
            Eval Matrix
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={onDeleteSuite}
              title="Delete suite"
              className="h-8 w-8 rounded-md border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Folder & Tags */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
        <div className="md:col-span-4">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Folder
          </label>
          <FolderSelect
            folders={folders}
            value={suite.folderId}
            onChange={(folderId) =>
              onUpdateSuite((prev) => ({ ...prev, folderId, updatedAt: new Date().toISOString() }))
            }
          />
        </div>
        <div className="md:col-span-8">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Tags
          </label>
          <TagInput
            tags={suite.tags || []}
            onChange={(tags) =>
              onUpdateSuite((prev) => ({ ...prev, tags, updatedAt: new Date().toISOString() }))
            }
          />
        </div>
      </div>

      {/* Building Block 1: Models */}
      <SuiteBuildingBlockSection
        title={`Models (${attachedModels.length})`}
        onPick={() => onOpenPicker('models')}
        pickLabel="Select from Repository"
      >
        {attachedModels.length === 0 ? (
          <div className="text-xs text-zinc-400 py-2">No models selected.</div>
        ) : (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
            {attachedModels.map((m) => (
              <div key={m.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">{m.label}</span>
                  <span className="font-mono text-[11px] text-zinc-400 ml-2">{m.modelId}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSuite((prev) => ({
                      ...prev,
                      providerIds: prev.providerIds.filter((id) => id !== m.id),
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                  className="text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </SuiteBuildingBlockSection>

      {/* Building Block 2: Prompts */}
      <SuiteBuildingBlockSection
        title={`Prompts (${resolvedSuite.prompts.length})`}
        onPick={() => onOpenPicker('prompts')}
        pickLabel="Select from Repository"
        onQuickCreate={() => {
          onCreateRepoPrompt({
            id: `prompt-${Date.now().toString(36)}`,
            label: `${suite.name} Prompt ${resolvedSuite.prompts.length + 1}`,
            systemInstruction: 'Be concise and accurate.',
            raw: 'Respond to:\n\n{{input}}',
            folderId: null,
            tags: suite.tags?.slice(0, 2) || [],
            updatedAt: new Date().toISOString(),
          });
        }}
        quickCreateLabel="+ Create Prompt"
      >
        {resolvedSuite.prompts.length === 0 ? (
          <div className="text-xs text-zinc-400 py-2">No prompts linked yet.</div>
        ) : (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
            {resolvedSuite.prompts.map((p) => {
              const isLinked = repository.prompts.some((rp) => rp.id === p.id);
              return (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {p.label}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {isLinked ? 'Linked' : 'Local'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500 truncate mt-0.5">{p.raw}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSuite((prev) => ({
                        ...prev,
                        promptIds: (prev.promptIds || []).filter((id) => id !== p.id),
                        localPrompts: (prev.localPrompts || []).filter((lp) => lp.id !== p.id),
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </SuiteBuildingBlockSection>

      {/* Building Block 3: Test Cases */}
      <SuiteBuildingBlockSection
        title={`Test Cases (${resolvedSuite.tests.length})`}
        onPick={() => onOpenPicker('tests')}
        pickLabel="Select from Repository"
        onQuickCreate={() => {
          onCreateRepoTest({
            id: `test-${Date.now().toString(36)}`,
            description: `Manual Test ${resolvedSuite.tests.length + 1}`,
            vars: { input: '' },
            assert: [{ id: `a-${Date.now().toString(36)}`, type: 'icontains', value: '' }],
            folderId: null,
            tags: suite.tags?.slice(0, 2) || [],
            updatedAt: new Date().toISOString(),
          });
        }}
        quickCreateLabel="+ Create Test"
      >
        {resolvedSuite.tests.length === 0 ? (
          <div className="text-xs text-zinc-400 py-2">No test cases linked yet.</div>
        ) : (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
            {resolvedSuite.tests.map((t) => {
              const isLinked = repository.testCases.some((rt) => rt.id === t.id);
              return (
                <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {t.description || t.id}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {isLinked ? 'Linked' : 'Local'} · {t.assert.length} asserts
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500 truncate mt-0.5">
                      {Object.entries(t.vars || {})
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSuite((prev) => ({
                        ...prev,
                        testCaseIds: (prev.testCaseIds || []).filter((id) => id !== t.id),
                        localTests: (prev.localTests || []).filter((lt) => lt.id !== t.id),
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </SuiteBuildingBlockSection>

      {/* Building Block 4: Global Assertions */}
      <SuiteBuildingBlockSection
        title={`Global Assertions (${resolvedSuite.defaultTest.assert.length})`}
        onPick={() => onOpenPicker('assertions')}
        pickLabel="Select from Repository"
        onQuickCreate={() => {
          const id = `ga-${Date.now().toString(36)}`;
          onCreateRepoAssertion({
            id,
            name: `Latency <= 5000ms`,
            description: 'Response latency budget',
            assertion: { id, type: 'latency', threshold: 5000 },
            folderId: 'fld-assert-perf',
            tags: ['latency'],
            updatedAt: new Date().toISOString(),
          });
        }}
        quickCreateLabel="+ Create Assertion"
      >
        {resolvedSuite.defaultTest.assert.length === 0 ? (
          <div className="text-xs text-zinc-400 py-2">No global assertions attached.</div>
        ) : (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
            {resolvedSuite.defaultTest.assert.map((a) => {
              const repoMatch = repository.globalAssertions.find((ga) => ga.id === a.id);
              return (
                <div key={a.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 font-mono">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {repoMatch?.name || a.type}
                    </span>
                    <span className="text-[11px] text-zinc-500 ml-2">
                      {a.type}
                      {a.threshold !== undefined
                        ? ` <= ${a.threshold}`
                        : a.value
                          ? ` · ${a.value}`
                          : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSuite((prev) => ({
                        ...prev,
                        globalAssertionIds: (prev.globalAssertionIds || []).filter((id) => id !== a.id),
                        localAssertions: (prev.localAssertions || []).filter((la) => la.id !== a.id),
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </SuiteBuildingBlockSection>
    </div>
  );
}

function SuiteBuildingBlockSection({
  title,
  onPick,
  pickLabel,
  onQuickCreate,
  quickCreateLabel,
  children,
}: {
  title: string;
  onPick: () => void;
  pickLabel: string;
  onQuickCreate?: () => void;
  quickCreateLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
      <div className="px-3.5 py-2.5 bg-[#FAFAFA] dark:bg-[#09090B] border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
          {title}
        </span>
        <div className="flex items-center gap-1.5">
          {onQuickCreate && quickCreateLabel && (
            <button
              type="button"
              onClick={onQuickCreate}
              className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              {quickCreateLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onPick}
            className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
          >
            <Library className="w-3 h-3 text-zinc-400" />
            <span>{pickLabel}</span>
          </button>
        </div>
      </div>
      <div className="px-3.5 py-1">{children}</div>
    </div>
  );
}

/* ------------------ 2. TEST CASE EDITOR ------------------ */
function TestCaseRepositoryEditor({
  test,
  folders,
  usageCount,
  onChange,
  onDuplicate,
  onDelete,
}: {
  test: TestCase;
  folders: RepoFolder[];
  usageCount: number;
  onChange: (next: TestCase) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [newVarKey, setNewVarKey] = useState('');
  const entries = Object.entries(test.vars || {});

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            value={test.description || ''}
            onChange={(e) =>
              onChange({ ...test, description: e.target.value, updatedAt: new Date().toISOString() })
            }
            placeholder="Test case description..."
            className="w-full font-display font-semibold text-base bg-transparent text-zinc-950 dark:text-zinc-50 focus:outline-none"
          />
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
            Live-linked · Used in {usageCount} {usageCount === 1 ? 'suite' : 'suites'}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onDuplicate}
            className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="h-8 w-8 rounded-md border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Folder
          </label>
          <FolderSelect
            folders={folders}
            value={test.folderId}
            onChange={(folderId) =>
              onChange({ ...test, folderId, updatedAt: new Date().toISOString() })
            }
          />
        </div>
        <div className="md:col-span-8">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Tags
          </label>
          <TagInput
            tags={test.tags || []}
            onChange={(tags) => onChange({ ...test, tags, updatedAt: new Date().toISOString() })}
          />
        </div>
      </div>

      {/* Variables */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Input Variables (<code className="font-mono text-[11px]">vars</code>)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newVarKey}
              onChange={(e) => setNewVarKey(e.target.value)}
              placeholder="variable_name"
              className="h-7 px-2 w-32 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] font-mono text-xs"
            />
            <button
              type="button"
              disabled={!newVarKey.trim()}
              onClick={() => {
                const key = newVarKey.trim();
                if (!key) return;
                onChange({
                  ...test,
                  vars: { ...(test.vars || {}), [key]: '' },
                  updatedAt: new Date().toISOString(),
                });
                setNewVarKey('');
              }}
              className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-40"
            >
              + Add Var
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {entries.map(([k, v]) => (
            <div key={k} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
                <span>{`{{${k}}}`}</span>
                {entries.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextVars = { ...test.vars };
                      delete nextVars[k];
                      onChange({ ...test, vars: nextVars, updatedAt: new Date().toISOString() });
                    }}
                    className="text-zinc-400 hover:text-rose-500"
                  >
                    Remove
                  </button>
                )}
              </div>
              <textarea
                rows={3}
                value={v}
                onChange={(e) =>
                  onChange({
                    ...test,
                    vars: { ...test.vars, [k]: e.target.value },
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] font-mono text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Per-Test Assertions */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Per-Test Assertions ({test.assert.length})
          </label>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...test,
                assert: [
                  ...test.assert,
                  { id: `a-${Date.now().toString(36)}`, type: 'icontains', value: '' },
                ],
                updatedAt: new Date().toISOString(),
              })
            }
            className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900"
          >
            + Add Assertion
          </button>
        </div>

        <div className="space-y-2">
          {test.assert.map((a, idx) => (
            <div key={a.id} className="flex items-center gap-2">
              <select
                value={a.type}
                onChange={(e) => {
                  const nextType = e.target.value as AssertionType;
                  onChange({
                    ...test,
                    assert: test.assert.map((x, i) =>
                      i === idx
                        ? {
                            ...x,
                            type: nextType,
                            threshold:
                              nextType === 'latency'
                                ? 4000
                                : nextType === 'cost'
                                  ? 0.01
                                  : undefined,
                          }
                        : x
                    ),
                    updatedAt: new Date().toISOString(),
                  });
                }}
                className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] font-mono text-xs"
              >
                {ASSERTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              {a.type === 'latency' || a.type === 'cost' ? (
                <input
                  type="number"
                  step={a.type === 'cost' ? '0.001' : '100'}
                  value={a.threshold ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...test,
                      assert: test.assert.map((x, i) =>
                        i === idx ? { ...x, threshold: Number(e.target.value) } : x
                      ),
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  placeholder={a.type === 'latency' ? 'ms threshold' : 'USD threshold'}
                  className="flex-1 h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] font-mono text-xs"
                />
              ) : a.type === 'is-json' ? (
                <span className="flex-1 text-xs text-zinc-400 font-mono px-2">
                  Validates strict JSON output
                </span>
              ) : (
                <input
                  type="text"
                  value={a.value ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...test,
                      assert: test.assert.map((x, i) =>
                        i === idx ? { ...x, value: e.target.value } : x
                      ),
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  placeholder="Expected value, regex, JS expression, or rubric..."
                  className="flex-1 h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] font-mono text-xs"
                />
              )}

              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...test,
                    assert: test.assert.filter((_, i) => i !== idx),
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="p-1.5 text-zinc-400 hover:text-rose-500"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------ 3. PROMPT EDITOR ------------------ */
function PromptRepositoryEditor({
  prompt,
  folders,
  usageCount,
  onChange,
  onDuplicate,
  onDelete,
}: {
  prompt: PromptTemplate;
  folders: RepoFolder[];
  usageCount: number;
  onChange: (next: PromptTemplate) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const detectedVars = extractVariables(`${prompt.systemInstruction || ''}\n${prompt.raw}`);

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            value={prompt.label}
            onChange={(e) =>
              onChange({ ...prompt, label: e.target.value, updatedAt: new Date().toISOString() })
            }
            placeholder="Prompt label..."
            className="w-full font-display font-semibold text-base bg-transparent text-zinc-950 dark:text-zinc-50 focus:outline-none"
          />
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
            Live-linked · Used in {usageCount} {usageCount === 1 ? 'suite' : 'suites'}
            {detectedVars.length > 0 && (
              <span className="font-mono text-zinc-700 dark:text-zinc-300 ml-2">
                · Variables: {detectedVars.map((v) => `{{${v}}}`).join(', ')}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onDuplicate}
            className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="h-8 w-8 rounded-md border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Folder
          </label>
          <FolderSelect
            folders={folders}
            value={prompt.folderId}
            onChange={(folderId) =>
              onChange({ ...prompt, folderId, updatedAt: new Date().toISOString() })
            }
          />
        </div>
        <div className="md:col-span-8">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Tags
          </label>
          <TagInput
            tags={prompt.tags || []}
            onChange={(tags) => onChange({ ...prompt, tags, updatedAt: new Date().toISOString() })}
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5">
          System Instruction
        </label>
        <textarea
          rows={4}
          value={prompt.systemInstruction || ''}
          onChange={(e) =>
            onChange({
              ...prompt,
              systemInstruction: e.target.value,
              updatedAt: new Date().toISOString(),
            })
          }
          placeholder="Optional system instruction..."
          className="w-full p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] font-mono text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5">
          Prompt Template (use <code className="font-mono">{`{{variable}}`}</code> placeholders)
        </label>
        <textarea
          rows={9}
          value={prompt.raw}
          onChange={(e) =>
            onChange({ ...prompt, raw: e.target.value, updatedAt: new Date().toISOString() })
          }
          className="w-full p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] font-mono text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
        />
      </div>
    </div>
  );
}

/* ------------------ 4. GLOBAL ASSERTION EDITOR ------------------ */
function GlobalAssertionRepositoryEditor({
  item,
  folders,
  usageCount,
  onChange,
  onDuplicate,
  onDelete,
}: {
  item: GlobalAssertionItem;
  folders: RepoFolder[];
  usageCount: number;
  onChange: (next: GlobalAssertionItem) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const a = item.assertion;

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            value={item.name}
            onChange={(e) =>
              onChange({ ...item, name: e.target.value, updatedAt: new Date().toISOString() })
            }
            className="w-full font-display font-semibold text-base bg-transparent text-zinc-950 dark:text-zinc-50 focus:outline-none"
          />
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
            Live-linked · Used in {usageCount} {usageCount === 1 ? 'suite' : 'suites'}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onDuplicate}
            className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="h-8 w-8 rounded-md border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
          Description
        </label>
        <input
          type="text"
          value={item.description || ''}
          onChange={(e) =>
            onChange({ ...item, description: e.target.value, updatedAt: new Date().toISOString() })
          }
          placeholder="What does this global guardrail verify?"
          className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Folder
          </label>
          <FolderSelect
            folders={folders}
            value={item.folderId}
            onChange={(folderId) =>
              onChange({ ...item, folderId, updatedAt: new Date().toISOString() })
            }
          />
        </div>
        <div className="md:col-span-8">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Tags
          </label>
          <TagInput
            tags={item.tags || []}
            onChange={(tags) => onChange({ ...item, tags, updatedAt: new Date().toISOString() })}
          />
        </div>
      </div>

      <div className="p-4 rounded-md border border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#111113] space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          <Sliders className="w-3.5 h-3.5 text-zinc-400" />
          <span>Assertion Rule</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label className="block text-[11px] text-zinc-500 mb-1">Type</label>
            <select
              value={a.type}
              onChange={(e) => {
                const nextType = e.target.value as AssertionType;
                onChange({
                  ...item,
                  assertion: {
                    ...a,
                    type: nextType,
                    threshold:
                      nextType === 'latency' ? 4000 : nextType === 'cost' ? 0.01 : undefined,
                  },
                  updatedAt: new Date().toISOString(),
                });
              }}
              className="w-full h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] font-mono text-xs"
            >
              {ASSERTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8">
            {a.type === 'latency' || a.type === 'cost' ? (
              <>
                <label className="block text-[11px] text-zinc-500 mb-1">
                  {a.type === 'latency' ? 'Max Latency (ms)' : 'Max Cost (USD)'}
                </label>
                <input
                  type="number"
                  step={a.type === 'cost' ? '0.001' : '100'}
                  value={a.threshold ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...item,
                      assertion: { ...a, threshold: Number(e.target.value) },
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] font-mono text-xs"
                />
              </>
            ) : a.type === 'is-json' ? (
              <div className="pt-6 text-xs font-mono text-zinc-500">
                Verifies the model output parses as valid JSON.
              </div>
            ) : (
              <>
                <label className="block text-[11px] text-zinc-500 mb-1">
                  Value / Rubric / Expression
                </label>
                <textarea
                  rows={3}
                  value={a.value ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...item,
                      assertion: { ...a, value: e.target.value },
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] font-mono text-xs"
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------ 5. MODEL EDITOR ------------------ */
function ModelRepositoryEditor({
  model,
  folders,
  usageCount,
  testResult,
  testing,
  onTest,
  onChange,
  onDelete,
}: {
  model: ProviderConfig;
  folders: RepoFolder[];
  usageCount: number;
  testResult?: { ok: boolean; message: string };
  testing: boolean;
  onTest: () => void;
  onChange: (next: ProviderConfig) => void;
  onDelete: () => void;
}) {
  const canEval = model.evalSupported !== false;

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div className="min-w-0">
          <div className="font-display font-semibold text-base text-zinc-950 dark:text-zinc-50">
            {model.label}
          </div>
          <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
            {model.modelId} · {MODALITY_LABELS[model.modality || 'text']} · Used in {usageCount}{' '}
            {usageCount === 1 ? 'suite' : 'suites'}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEval && (
            <button
              type="button"
              disabled={testing}
              onClick={onTest}
              className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:border-emerald-500/60 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 transition-colors"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
              ) : (
                <PlugZap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>Test Connection</span>
            </button>
          )}
          {!model.builtIn && (
            <button
              type="button"
              onClick={onDelete}
              title="Remove custom model"
              className="h-8 w-8 rounded-md border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {model.description && (
        <p className="text-xs text-zinc-600 dark:text-zinc-400">{model.description}</p>
      )}

      {testResult && (
        <div
          className={`px-3 py-2 rounded-md border text-xs flex items-center gap-2 ${
            testResult.ok
              ? 'border-emerald-300/80 dark:border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-300/80 dark:border-rose-500/35 bg-rose-50/70 dark:bg-rose-950/25 text-rose-800 dark:text-rose-300'
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <span className="font-mono break-words">{testResult.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Folder
          </label>
          <FolderSelect
            folders={folders}
            value={model.folderId}
            onChange={(folderId) =>
              onChange({ ...model, folderId, updatedAt: new Date().toISOString() })
            }
          />
        </div>
        <div className="md:col-span-8">
          <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
            Tags
          </label>
          <TagInput
            tags={model.tags || []}
            onChange={(tags) => onChange({ ...model, tags, updatedAt: new Date().toISOString() })}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-md border border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#111113] text-xs">
        <div>
          <span className="text-[11px] text-zinc-500 block mb-1">Provider Kind</span>
          <span className="font-mono text-zinc-900 dark:text-zinc-100">{model.kind}</span>
        </div>
        <div>
          <span className="text-[11px] text-zinc-500 block mb-1">Pricing (per 1M tokens)</span>
          <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            In ${model.pricingPer1M.input.toFixed(2)} · Out ${model.pricingPer1M.output.toFixed(2)}
          </span>
        </div>
        {supportsThinking(model) && (
          <div>
            <label className="text-[11px] text-zinc-500 block mb-1">Gemini Thinking Level</label>
            <select
              value={model.thinkingLevel || 'DEFAULT'}
              onChange={(e) =>
                onChange({
                  ...model,
                  thinkingLevel: e.target.value as GeminiThinkingLevel,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] font-mono text-xs"
            >
              {THINKING_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
        )}
        {model.baseUrl && (
          <div className="md:col-span-2">
            <span className="text-[11px] text-zinc-500 block mb-1">Endpoint Base URL</span>
            <span className="font-mono text-zinc-800 dark:text-zinc-200 break-all">
              {model.baseUrl}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
