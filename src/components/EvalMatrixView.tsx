import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  CopyPlus,
  Edit3,
  LayoutGrid,
  Loader2,
  Play,
  Plus,
  Search,
  Table2,
  Terminal,
  Trash2,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AssertionConfig,
  AssertionType,
  CellResult,
  EvaluationSuite,
  PromptTemplate,
  ProviderConfig,
  TestCase,
} from '../types/promptfoo';
import { buildCliCommand, extractTemplateVariables } from '../lib/yaml';
import type { MatrixSubTab, MatrixViewMode } from './CommandPalette';

interface EvalMatrixViewProps {
  suite: EvaluationSuite;
  providers: ProviderConfig[];
  liveResults: Record<string, CellResult>;
  isRunning: boolean;
  copilotOpen: boolean;
  activeSubTab: MatrixSubTab;
  onChangeSubTab: (tab: MatrixSubTab) => void;
  viewMode: MatrixViewMode;
  onChangeViewMode: (mode: MatrixViewMode) => void;
  noCache: boolean;
  onToggleNoCache: () => void;
  maxConcurrency: number;
  onChangeConcurrency: (n: number) => void;
  onUpdateSuite: (updater: (suite: EvaluationSuite) => EvaluationSuite) => void;
  onInspectCell: (cell: CellResult) => void;
  onRunTests: (testIds: string[]) => void;
  onNavigateEndpoints: () => void;
  onOpenTestGenerator: () => void;
  onNotify: (msg: string) => void;
}

const ASSERTION_TYPES: AssertionType[] = [
  'contains',
  'icontains',
  'not-contains',
  'equals',
  'is-json',
  'regex',
  'javascript',
  'latency',
  'cost',
  'llm-rubric',
  'factuality',
];

export function EvalMatrixView({
  suite,
  providers,
  liveResults,
  isRunning,
  copilotOpen,
  activeSubTab,
  onChangeSubTab,
  viewMode,
  onChangeViewMode,
  noCache,
  onToggleNoCache,
  maxConcurrency,
  onChangeConcurrency,
  onUpdateSuite,
  onInspectCell,
  onRunTests,
  onNavigateEndpoints,
  onOpenTestGenerator,
  onNotify,
}: EvalMatrixViewProps) {
  const [selectedPromptId, setSelectedPromptId] = useState<string>(suite.prompts[0]?.id || '');
  const [promptFilterId, setPromptFilterId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'failed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [providerSearch, setProviderSearch] = useState('');
  const [copiedCli, setCopiedCli] = useState(false);
  const [suggestingAsserts, setSuggestingAsserts] = useState(false);

  // Inline test case editor (replaces popup modal)
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [newTestDraft, setNewTestDraft] = useState<TestCase | null>(null);

  // Multi-select + keyboard row focus state
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [focusedTestId, setFocusedTestId] = useState<string | null>(null);
  const lastClickedIndexRef = useRef<number | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const validIds = new Set(suite.tests.map((t) => t.id));
    setSelectedTestIds((prev) => prev.filter((id) => validIds.has(id)));
    if (focusedTestId && !validIds.has(focusedTestId)) {
      setFocusedTestId(null);
    }
    if (inlineEditId && !validIds.has(inlineEditId)) {
      setInlineEditId(null);
    }
  }, [suite.id, suite.tests, focusedTestId, inlineEditId]);

  useEffect(() => {
    if (promptFilterId !== 'all' && !suite.prompts.some((p) => p.id === promptFilterId)) {
      setPromptFilterId('all');
    }
  }, [suite.prompts, promptFilterId]);

  const activePrompt =
    suite.prompts.find((p) => p.id === selectedPromptId) || suite.prompts[0];

  const activeProviders = useMemo(
    () =>
      suite.providerIds
        .map((id) => providers.find((p) => p.id === id))
        .filter((p): p is ProviderConfig => Boolean(p)),
    [suite.providerIds, providers]
  );

  const detectedVars = useMemo(() => extractTemplateVariables(suite.prompts), [suite.prompts]);

  const visibleColumns = useMemo(() => {
    const cols: Array<{ prompt: PromptTemplate; provider: ProviderConfig; key: string }> = [];
    const targetPrompts =
      promptFilterId === 'all'
        ? suite.prompts
        : suite.prompts.filter((p) => p.id === promptFilterId);
    for (const prompt of targetPrompts) {
      for (const provider of activeProviders) {
        cols.push({
          prompt,
          provider,
          key: `${prompt.id}::${provider.id}`,
        });
      }
    }
    return cols;
  }, [suite.prompts, activeProviders, promptFilterId]);

  const cliCommand = useMemo(
    () => buildCliCommand('eval', { noCache, maxConcurrency }),
    [noCache, maxConcurrency]
  );

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1500);
    } catch {}
  };

  const toggleProvider = (providerId: string) => {
    onUpdateSuite((prev) => {
      const exists = prev.providerIds.includes(providerId);
      if (exists && prev.providerIds.length === 1) return prev;
      return {
        ...prev,
        providerIds: exists
          ? prev.providerIds.filter((id) => id !== providerId)
          : [...prev.providerIds, providerId],
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const handleAddPrompt = () => {
    const newId = `prompt-${Date.now().toString(36)}`;
    const nextPrompt: PromptTemplate = {
      id: newId,
      label: `Variant ${suite.prompts.length + 1}`,
      systemInstruction: activePrompt?.systemInstruction || '',
      raw: activePrompt?.raw || 'Answer clearly:\n{{input}}',
    };
    onUpdateSuite((prev) => ({
      ...prev,
      prompts: [...prev.prompts, nextPrompt],
      updatedAt: new Date().toISOString(),
    }));
    setSelectedPromptId(newId);
  };

  const handleRemovePrompt = (id: string) => {
    if (suite.prompts.length <= 1) return;
    onUpdateSuite((prev) => ({
      ...prev,
      prompts: prev.prompts.filter((p) => p.id !== id),
      updatedAt: new Date().toISOString(),
    }));
    if (selectedPromptId === id) {
      const remaining = suite.prompts.find((p) => p.id !== id);
      if (remaining) setSelectedPromptId(remaining.id);
    }
  };

  const handleStartAddTest = () => {
    const vars: Record<string, string> = {};
    for (const v of detectedVars.length > 0 ? detectedVars : ['input']) {
      vars[v] = '';
    }
    setInlineEditId(null);
    setNewTestDraft({
      id: `test-${Date.now().toString(36)}`,
      description: `Test Case ${suite.tests.length + 1}`,
      vars,
      assert: [{ id: `a-${Date.now().toString(36)}`, type: 'contains', value: '' }],
    });
  };

  const handleSaveTest = (updated: TestCase) => {
    onUpdateSuite((prev) => {
      const exists = prev.tests.some((t) => t.id === updated.id);
      return {
        ...prev,
        tests: exists
          ? prev.tests.map((t) => (t.id === updated.id ? updated : t))
          : [...prev.tests, updated],
        updatedAt: new Date().toISOString(),
      };
    });
    setInlineEditId(null);
    setNewTestDraft(null);
    onNotify('Saved test case.');
  };

  const handleDeleteTest = (testId: string) => {
    onUpdateSuite((prev) => ({
      ...prev,
      tests: prev.tests.filter((t) => t.id !== testId),
      updatedAt: new Date().toISOString(),
    }));
    setSelectedTestIds((prev) => prev.filter((id) => id !== testId));
  };

  const handleDuplicateTest = (test: TestCase) => {
    const clone: TestCase = {
      ...test,
      id: `test-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      description: `${test.description || 'Test'} (Copy)`,
      vars: { ...test.vars },
      assert: test.assert.map((a, idx) => ({ ...a, id: `a-${Date.now().toString(36)}-${idx}` })),
    };
    onUpdateSuite((prev) => ({
      ...prev,
      tests: [...prev.tests, clone],
      updatedAt: new Date().toISOString(),
    }));
    onNotify(`Duplicated "${test.description || 'test case'}".`);
  };

  const handleAddDefaultAssertion = () => {
    onUpdateSuite((prev) => ({
      ...prev,
      defaultTest: {
        assert: [
          ...prev.defaultTest.assert,
          { id: `def-${Date.now().toString(36)}`, type: 'not-contains', value: 'error' },
        ],
      },
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleSuggestAssertions = async () => {
    if (suggestingAsserts) return;
    setSuggestingAsserts(true);
    try {
      const res = await fetch('/api/copilot/suggest-assertions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptRaw: activePrompt?.raw || '',
          systemInstruction: activePrompt?.systemInstruction || '',
          sampleVars: suite.tests[0]?.vars || {},
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to suggest assertions');
      const suggested = (data.assertions || []) as AssertionConfig[];
      if (suggested.length > 0) {
        onUpdateSuite((prev) => ({
          ...prev,
          defaultTest: {
            assert: [...prev.defaultTest.assert, ...suggested],
          },
          updatedAt: new Date().toISOString(),
        }));
        onNotify(`Added ${suggested.length} suggested default assertions.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to suggest assertions');
    } finally {
      setSuggestingAsserts(false);
    }
  };

  const filteredTests = useMemo(() => {
    return suite.tests.filter((t) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${t.description || ''} ${Object.values(t.vars).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === 'all') return true;
      const testCells = visibleColumns
        .map((c) => liveResults[`${c.prompt.id}::${c.provider.id}::${t.id}`])
        .filter((cell): cell is CellResult => Boolean(cell));
      if (testCells.length === 0) return false;
      if (statusFilter === 'passed') return testCells.every((c) => c.status === 'passed');
      return testCells.some((c) => c.status === 'failed' || c.status === 'error');
    });
  }, [suite.tests, searchQuery, statusFilter, visibleColumns, liveResults]);

  const visibleTestIds = useMemo(() => filteredTests.map((t) => t.id), [filteredTests]);
  const selectedSet = useMemo(() => new Set(selectedTestIds), [selectedTestIds]);
  const selectedVisibleCount = useMemo(
    () => visibleTestIds.filter((id) => selectedSet.has(id)).length,
    [visibleTestIds, selectedSet]
  );
  const allVisibleSelected =
    visibleTestIds.length > 0 && selectedVisibleCount === visibleTestIds.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleTestIds);
      setSelectedTestIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedTestIds((prev) => Array.from(new Set([...prev, ...visibleTestIds])));
    }
  };

  const toggleSelectRow = (testId: string, index: number, shiftKey: boolean) => {
    if (shiftKey && lastClickedIndexRef.current !== null) {
      const start = Math.min(lastClickedIndexRef.current, index);
      const end = Math.max(lastClickedIndexRef.current, index);
      const rangeIds = filteredTests.slice(start, end + 1).map((t) => t.id);
      const shouldSelect = !selectedSet.has(testId);
      setSelectedTestIds((prev) => {
        const next = new Set(prev);
        for (const id of rangeIds) {
          if (shouldSelect) next.add(id);
          else next.delete(id);
        }
        return Array.from(next);
      });
    } else {
      setSelectedTestIds((prev) =>
        prev.includes(testId) ? prev.filter((id) => id !== testId) : [...prev, testId]
      );
    }
    lastClickedIndexRef.current = index;
  };

  const handleBulkDuplicate = () => {
    if (selectedTestIds.length === 0) return;
    const toClone = suite.tests.filter((t) => selectedSet.has(t.id));
    const clones: TestCase[] = toClone.map((test, idx) => ({
      ...test,
      id: `test-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 4)}`,
      description: `${test.description || 'Test'} (Copy)`,
      vars: { ...test.vars },
      assert: test.assert.map((a, aIdx) => ({
        ...a,
        id: `a-${Date.now().toString(36)}-${idx}-${aIdx}`,
      })),
    }));
    onUpdateSuite((prev) => ({
      ...prev,
      tests: [...prev.tests, ...clones],
      updatedAt: new Date().toISOString(),
    }));
    onNotify(`Duplicated ${clones.length} test case${clones.length === 1 ? '' : 's'}.`);
  };

  const handleBulkDelete = () => {
    if (selectedTestIds.length === 0) return;
    const count = selectedTestIds.length;
    onUpdateSuite((prev) => ({
      ...prev,
      tests: prev.tests.filter((t) => !selectedSet.has(t.id)),
      updatedAt: new Date().toISOString(),
    }));
    setSelectedTestIds([]);
    onNotify(`Deleted ${count} test case${count === 1 ? '' : 's'}.`);
  };

  // Matrix Keyboard Navigation (J/K focus, Enter inspect, E inline edit, X select, R run)
  useEffect(() => {
    if (activeSubTab !== 'results') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inInput) return;

      const key = e.key.toLowerCase();
      if (filteredTests.length === 0) return;

      if (key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedTestId((curr) => {
          if (!curr) return filteredTests[0].id;
          const idx = filteredTests.findIndex((t) => t.id === curr);
          return filteredTests[Math.min(filteredTests.length - 1, idx + 1)]?.id || curr;
        });
      } else if (key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedTestId((curr) => {
          if (!curr) return filteredTests[filteredTests.length - 1].id;
          const idx = filteredTests.findIndex((t) => t.id === curr);
          return filteredTests[Math.max(0, idx - 1)]?.id || curr;
        });
      } else if (key === 'x' && focusedTestId) {
        e.preventDefault();
        const idx = filteredTests.findIndex((t) => t.id === focusedTestId);
        if (idx >= 0) toggleSelectRow(focusedTestId, idx, false);
      } else if (key === 'e' && focusedTestId) {
        e.preventDefault();
        setNewTestDraft(null);
        setInlineEditId((curr) => (curr === focusedTestId ? null : focusedTestId));
      } else if (e.key === 'Enter' && focusedTestId && !inlineEditId && !newTestDraft) {
        const firstCol = visibleColumns[0];
        if (!firstCol) return;
        const cell = liveResults[`${firstCol.prompt.id}::${firstCol.provider.id}::${focusedTestId}`];
        if (cell) {
          e.preventDefault();
          onInspectCell(cell);
        }
      } else if (key === 'r' && !isRunning) {
        e.preventDefault();
        if (selectedTestIds.length > 0) {
          onRunTests(selectedTestIds);
        } else if (focusedTestId) {
          onRunTests([focusedTestId]);
        } else {
          onRunTests(suite.tests.map((t) => t.id));
        }
      } else if (e.key === 'Escape') {
        if (inlineEditId) setInlineEditId(null);
        if (newTestDraft) setNewTestDraft(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSubTab,
    filteredTests,
    focusedTestId,
    inlineEditId,
    newTestDraft,
    visibleColumns,
    liveResults,
    isRunning,
    selectedTestIds,
    suite.tests,
    onInspectCell,
    onRunTests,
  ]);

  const columnSummaries = useMemo(() => {
    return visibleColumns.map((col) => {
      const cells = suite.tests
        .map((t) => liveResults[`${col.prompt.id}::${col.provider.id}::${t.id}`])
        .filter((c): c is CellResult => Boolean(c) && c.status !== 'queued');
      const done = cells.filter((c) => c.status !== 'streaming');
      const passed = done.filter((c) => c.status === 'passed').length;
      const avgLatency =
        done.length > 0 ? done.reduce((s, c) => s + c.latencyMs, 0) / done.length : 0;
      const totalTokens = done.reduce((s, c) => s + c.totalTokens, 0);
      return {
        key: col.key,
        promptLabel: col.prompt.label,
        providerLabel: col.provider.label,
        modelId: col.provider.modelId,
        doneCount: done.length,
        passedCount: passed,
        passRate: done.length > 0 ? Math.round((passed / done.length) * 100) : null,
        avgLatency: Math.round(avgLatency),
        totalTokens,
      };
    });
  }, [visibleColumns, suite.tests, liveResults]);

  const outputGridColsClass = useMemo(() => {
    const count = visibleColumns.length;
    if (count <= 1) return 'grid-cols-1';
    if (copilotOpen) return 'grid-cols-1 xl:grid-cols-2';
    if (count === 2) return 'grid-cols-1 md:grid-cols-2';
    return 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';
  }, [visibleColumns.length, copilotOpen]);

  const evalSupportedProviders = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    return providers
      .filter((p) => p.evalSupported !== false)
      .filter(
        (p) =>
          !q ||
          p.label.toLowerCase().includes(q) ||
          p.modelId.toLowerCase().includes(q) ||
          p.kind.toLowerCase().includes(q)
      );
  }, [providers, providerSearch]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-3rem)]">
      {/* Flush Workspace Sub-Tab Ribbon (Results | Prompts | Models & Assertions) */}
      <div className="px-5 border-b border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#09090B] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          {(
            [
              { id: 'results' as const, label: 'Results', count: suite.tests.length },
              { id: 'prompts' as const, label: 'Prompts', count: suite.prompts.length },
              {
                id: 'config' as const,
                label: 'Models & Assertions',
                count: activeProviders.length + suite.defaultTest.assert.length,
              },
            ] as const
          ).map((tab) => {
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeSubTab(tab.id)}
                className={`relative py-2.5 text-[13px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'text-zinc-950 dark:text-zinc-50'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                  {tab.count}
                </span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-zinc-900 dark:bg-zinc-100 rounded-t-sm" />
                )}
              </button>
            );
          })}
        </div>

        {/* Quiet Inline Suite Context & CLI Copy */}
        <div className="flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400 py-1.5">
          <span className="hidden md:inline font-mono tabular-nums">
            {activeProviders.length} model{activeProviders.length === 1 ? '' : 's'} ·{' '}
            {suite.prompts.length} prompt{suite.prompts.length === 1 ? '' : 's'}
          </span>
          <span className="hidden md:inline text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={handleCopyCli}
            title={cliCommand}
            className="flex items-center gap-1.5 font-mono text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors whitespace-nowrap"
          >
            {copiedCli ? (
              <Check className="w-3 h-3 text-emerald-500" />
            ) : (
              <Terminal className="w-3 h-3" />
            )}
            <span>{copiedCli ? 'Copied CLI' : 'CLI'}</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* SUB-TAB 1: RESULTS MATRIX (Full-Screen Above the Fold)              */}
      {/* =================================================================== */}
      {activeSubTab === 'results' && (
        <div className="flex-1 flex flex-col">
          {/* Flat Hairline Model Summary Strip (Zero Nested Cards) */}
          {columnSummaries.length > 0 && (
            <div className="border-b border-zinc-200 dark:border-zinc-800/80 bg-[#FAFAFA] dark:bg-[#111113] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800/80">
              {columnSummaries.map((sum) => {
                const rateColor =
                  sum.passRate === null
                    ? 'text-zinc-400 dark:text-zinc-500'
                    : sum.passRate >= 80
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : sum.passRate >= 50
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400';
                const barColor =
                  sum.passRate === null
                    ? 'bg-zinc-200 dark:bg-zinc-800'
                    : sum.passRate >= 80
                      ? 'bg-emerald-500'
                      : sum.passRate >= 50
                        ? 'bg-amber-500'
                        : 'bg-rose-500';
                return (
                  <div key={sum.key} className="px-5 py-3 flex flex-col justify-between gap-1.5">
                    <div className="flex items-baseline justify-between gap-2 min-w-0">
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {sum.providerLabel}
                        {suite.prompts.length > 1 && (
                          <span className="text-zinc-400 dark:text-zinc-500 font-normal">
                            {' '}
                            · {sum.promptLabel}
                          </span>
                        )}
                      </span>
                      <span className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${rateColor}`}>
                        {sum.passRate !== null ? `${sum.passRate}%` : '—'}
                      </span>
                    </div>

                    <div className="h-[3px] w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${barColor}`}
                        style={{
                          width: sum.passRate !== null ? `${Math.max(4, sum.passRate)}%` : '0%',
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      <span>
                        {sum.doneCount > 0 ? `${sum.passedCount}/${sum.doneCount} passed` : 'Not run'}
                      </span>
                      <span>
                        {sum.doneCount > 0 ? `${sum.avgLatency}ms · ${sum.totalTokens} tok` : sum.modelId}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Toolbar: Search, Status Filter, Table/Cards Toggle, Add & Generate */}
          <div className="px-5 py-2.5 border-b border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#09090B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter tests..."
                  className="h-7 pl-8 pr-2.5 w-48 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                />
              </div>

              {/* Status Filter */}
              <div className="flex items-center p-0.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-[#111113]">
                {(
                  [
                    { id: 'all', label: 'All', active: 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50' },
                    { id: 'passed', label: 'Pass', active: 'bg-emerald-600 text-white' },
                    { id: 'failed', label: 'Fail', active: 'bg-rose-600 text-white' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStatusFilter(s.id)}
                    className={`px-2.5 py-0.5 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                      statusFilter === s.id
                        ? s.active
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {suite.prompts.length > 1 && (
                <select
                  value={promptFilterId}
                  onChange={(e) => setPromptFilterId(e.target.value)}
                  className="h-7 px-2 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] text-xs text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">All Prompts ({suite.prompts.length})</option>
                  {suite.prompts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              )}

              <span className="hidden xl:inline text-[11px] text-zinc-400 dark:text-zinc-500 ml-1">
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">Pass</span>
                {' · '}
                <span className="text-rose-600 dark:text-rose-400 font-medium">Fail</span>
                {' · '}
                <span className="text-amber-600 dark:text-amber-400 font-medium">Error</span>
                {' · '}
                <span className="text-sky-600 dark:text-sky-400 font-medium">Live</span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Table vs Cards Toggle */}
              <div className="flex items-center p-0.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-[#111113]">
                <button
                  type="button"
                  onClick={() => onChangeViewMode('table')}
                  title="Dense spreadsheet table view"
                  className={`px-2 py-0.5 rounded-[3px] text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                    viewMode === 'table'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Table2 className="w-3 h-3" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeViewMode('cards')}
                  title="Expanded card view"
                  className={`px-2 py-0.5 rounded-[3px] text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                    viewMode === 'cards'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>Cards</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenTestGenerator}
                className="h-7 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Bot className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
                <span>AI Generate</span>
              </button>

              <button
                type="button"
                onClick={handleStartAddTest}
                className="h-7 px-2.5 rounded-[5px] bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Test</span>
              </button>
            </div>
          </div>

          {/* Multi-Select Bulk Action Bar */}
          {selectedTestIds.length > 0 && (
            <div className="px-5 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900/90 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {selectedTestIds.length} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTestIds([])}
                  className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Clear
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => onRunTests(selectedTestIds)}
                  className="h-7 px-3 rounded-[4px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Run Selected</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkDuplicate}
                  className="h-7 px-2.5 rounded-[4px] border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111113] hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                >
                  <CopyPlus className="w-3 h-3" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  className="h-7 px-2.5 rounded-[4px] border border-rose-500/35 bg-rose-500/10 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          )}

          {/* Inline New Test Case Creation Panel */}
          {newTestDraft && (
            <InlineTestEditor
              initialTest={newTestDraft}
              detectedVars={detectedVars}
              isNew
              onSave={handleSaveTest}
              onCancel={() => setNewTestDraft(null)}
            />
          )}

          {/* Empty State */}
          {filteredTests.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {suite.tests.length === 0
                  ? 'No test cases in this suite yet'
                  : 'No test cases match the current filter'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
                {suite.tests.length === 0
                  ? 'Add a test case inline or generate targeted edge cases with AI.'
                  : 'Clear your search query or status filter to see all test cases.'}
              </p>
              <div className="mt-4 flex items-center gap-2">
                {suite.tests.length === 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={handleStartAddTest}
                      className="h-8 px-3.5 rounded-[5px] bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add First Test</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenTestGenerator}
                      className="h-8 px-3.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      Generate with AI
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    className="h-8 px-3.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === 'table' ? (
            /* ============================================================= */
            /* DENSE SPREADSHEET TABLE VIEW (Linear / Vercel Data Grid)      */
            /* ============================================================= */
            <div className="flex-1 overflow-x-auto bg-white dark:bg-[#09090B]">
              <table className="w-full text-left border-collapse table-fixed">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800/80 bg-[#FAFAFA] dark:bg-[#111113] text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <th className="py-2 pl-5 pr-3 w-[34%]">
                      <div className="flex items-center gap-2.5">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          aria-label="Select all visible tests"
                          className="rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
                        />
                        <span>Test Case ({filteredTests.length})</span>
                      </div>
                    </th>
                    {visibleColumns.map((col) => (
                      <th key={col.key} className="py-2 px-3 truncate">
                        <span className="text-zinc-800 dark:text-zinc-200 font-medium">
                          {col.provider.label}
                        </span>
                        {suite.prompts.length > 1 && (
                          <span className="text-zinc-400 dark:text-zinc-500 font-normal">
                            {' '}
                            · {col.prompt.label}
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70 text-xs">
                  {filteredTests.map((test, rowIdx) => {
                    const isSelected = selectedSet.has(test.id);
                    const isFocused = focusedTestId === test.id;
                    const isEditingThis = inlineEditId === test.id;
                    const varPreview = Object.entries(test.vars)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ');

                    return (
                      <TableRowGroup
                        key={test.id}
                        test={test}
                        rowIdx={rowIdx}
                        varPreview={varPreview}
                        visibleColumns={visibleColumns}
                        liveResults={liveResults}
                        isSelected={isSelected}
                        isFocused={isFocused}
                        isEditing={isEditingThis}
                        isRunning={isRunning}
                        detectedVars={detectedVars}
                        onFocus={() => setFocusedTestId(test.id)}
                        onToggleSelect={(shift) => toggleSelectRow(test.id, rowIdx, shift)}
                        onRun={() => onRunTests([test.id])}
                        onEdit={() => {
                          setNewTestDraft(null);
                          setInlineEditId(isEditingThis ? null : test.id);
                        }}
                        onDuplicate={() => handleDuplicateTest(test)}
                        onDelete={() => handleDeleteTest(test.id)}
                        onSaveInline={handleSaveTest}
                        onCancelInline={() => setInlineEditId(null)}
                        onInspectCell={onInspectCell}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* ============================================================= */
            /* FLAT CARD VIEW (Fit-to-Screen, Zero Nested Box Clutter)       */
            /* ============================================================= */
            <div className="flex-1 divide-y divide-zinc-200 dark:divide-zinc-800/80 bg-white dark:bg-[#09090B]">
              {/* Header row for Select All */}
              <div className="px-5 py-2 bg-[#FAFAFA] dark:bg-[#111113] flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
                  />
                  <span>
                    {filteredTests.length} test case{filteredTests.length === 1 ? '' : 's'} · J/K
                    navigate · E edit · Enter inspect
                  </span>
                </label>
              </div>

              {filteredTests.map((test, rowIdx) => {
                const isSelected = selectedSet.has(test.id);
                const isFocused = focusedTestId === test.id;
                const isEditingThis = inlineEditId === test.id;

                return (
                  <div
                    key={test.id}
                    onClick={() => setFocusedTestId(test.id)}
                    className={`transition-colors ${
                      isFocused
                        ? 'bg-zinc-50/90 dark:bg-zinc-900/60 ring-1 ring-inset ring-zinc-300 dark:ring-zinc-700'
                        : isSelected
                          ? 'bg-zinc-50 dark:bg-zinc-900/40'
                          : 'hover:bg-zinc-50/50 dark:hover:bg-zinc-900/25'
                    }`}
                  >
                    <div className="px-5 py-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectRow(test.id, rowIdx, e.shiftKey);
                            }}
                            onChange={() => {}}
                            className="mt-1 rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                                #{rowIdx + 1}
                              </span>
                              <span className="text-[13px] font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                                {test.description || `Test ${rowIdx + 1}`}
                              </span>
                            </div>

                            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                              {Object.entries(test.vars).map(([k, v]) => (
                                <span key={k} className="truncate max-w-full">
                                  <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                                    {k}:
                                  </span>{' '}
                                  <span className="text-zinc-800 dark:text-zinc-200">{v}</span>
                                </span>
                              ))}
                            </div>

                            {test.assert.length > 0 && (
                              <div className="mt-1 text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
                                {test.assert
                                  .map(
                                    (a) =>
                                      `${a.type}${a.value ? `(${a.value})` : a.threshold !== undefined ? `(${a.threshold})` : ''}`
                                  )
                                  .join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Row Quick Actions */}
                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => onRunTests([test.id])}
                            className="h-7 px-2.5 rounded-[4px] border border-zinc-200 dark:border-zinc-800 hover:border-emerald-500/50 hover:text-emerald-600 dark:hover:text-emerald-400 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 flex items-center gap-1 transition-colors disabled:opacity-40"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Run</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNewTestDraft(null);
                              setInlineEditId(isEditingThis ? null : test.id);
                            }}
                            className="h-7 px-2 rounded-[4px] border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300 flex items-center gap-1 transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>{isEditingThis ? 'Close' : 'Edit'}</span>
                          </button>
                          <button
                            type="button"
                            title="Duplicate"
                            onClick={() => handleDuplicateTest(test)}
                            className="h-7 w-7 rounded-[4px] border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 flex items-center justify-center transition-colors"
                          >
                            <CopyPlus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Delete"
                            onClick={() => handleDeleteTest(test.id)}
                            className="h-7 w-7 rounded-[4px] border border-zinc-200 dark:border-zinc-800 hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400 text-zinc-500 flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Output Cells Grid — Flat Hairline Surface, Sharp Semantic Status */}
                      <div className={`grid ${outputGridColsClass} gap-2.5 pl-6`}>
                        {visibleColumns.map((col) => {
                          const cellId = `${col.prompt.id}::${col.provider.id}::${test.id}`;
                          const cell = liveResults[cellId];
                          return (
                            <CompactResultCell
                              key={col.key}
                              providerLabel={col.provider.label}
                              promptLabel={suite.prompts.length > 1 ? col.prompt.label : undefined}
                              cell={cell}
                              multiLine
                              onClick={() => cell && onInspectCell(cell)}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {isEditingThis && (
                      <InlineTestEditor
                        initialTest={test}
                        detectedVars={detectedVars}
                        onSave={handleSaveTest}
                        onCancel={() => setInlineEditId(null)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 2: PROMPTS EDITOR (Full-Height Distraction-Free Split)      */}
      {/* =================================================================== */}
      {activeSubTab === 'prompts' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800/80 bg-white dark:bg-[#09090B]">
          {/* Left Rail: Prompt Variants */}
          <div className="lg:col-span-3 p-4 bg-[#FAFAFA] dark:bg-[#111113] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Prompt Variants ({suite.prompts.length})
              </h2>
              <button
                type="button"
                onClick={handleAddPrompt}
                className="h-7 px-2.5 rounded-[4px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 flex items-center gap-1 transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>New Variant</span>
              </button>
            </div>

            <div className="space-y-1">
              {suite.prompts.map((p) => {
                const isSelected = p.id === activePrompt?.id;
                return (
                  <div
                    key={p.id}
                    className={`group flex items-center justify-between px-2.5 py-2 rounded-[5px] text-xs transition-colors ${
                      isSelected
                        ? 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 font-medium'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/40 dark:hover:bg-zinc-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedPromptId(p.id)}
                      className="text-left min-w-0 flex-1 pr-2"
                    >
                      <div className="truncate">{p.label}</div>
                      <div className="font-mono text-[10px] text-zinc-400 truncate mt-0.5">
                        {p.raw.slice(0, 48)}
                      </div>
                    </button>
                    {suite.prompts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemovePrompt(p.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-rose-500 transition-opacity"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/80">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Detected Template Variables
              </div>
              <div className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                {detectedVars.length > 0
                  ? detectedVars.map((v) => `{{${v}}}`).join(' · ')
                  : 'None — add {{variable}} syntax'}
              </div>
            </div>
          </div>

          {/* Right Pane: Full-Height Prompt & System Instruction Editor */}
          {activePrompt && (
            <div className="lg:col-span-9 p-6 space-y-5 max-w-4xl">
              <div>
                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Variant Label
                </label>
                <input
                  type="text"
                  value={activePrompt.label}
                  onChange={(e) =>
                    onUpdateSuite((prev) => ({
                      ...prev,
                      prompts: prev.prompts.map((p) =>
                        p.id === activePrompt.id ? { ...p, label: e.target.value } : p
                      ),
                    }))
                  }
                  className="w-full max-w-md h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] text-xs font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  System Instruction
                </label>
                <textarea
                  rows={4}
                  value={activePrompt.systemInstruction || ''}
                  onChange={(e) =>
                    onUpdateSuite((prev) => ({
                      ...prev,
                      prompts: prev.prompts.map((p) =>
                        p.id === activePrompt.id
                          ? { ...p, systemInstruction: e.target.value }
                          : p
                      ),
                    }))
                  }
                  placeholder="Optional system instruction sent before the user prompt..."
                  className="w-full p-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] text-xs font-mono leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none resize-y"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Prompt Template
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400">
                    Use {'{{var}}'} placeholders matching your test case variables
                  </span>
                </div>
                <textarea
                  rows={12}
                  value={activePrompt.raw}
                  onChange={(e) =>
                    onUpdateSuite((prev) => ({
                      ...prev,
                      prompts: prev.prompts.map((p) =>
                        p.id === activePrompt.id ? { ...p, raw: e.target.value } : p
                      ),
                    }))
                  }
                  className="w-full p-3.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] text-[13px] font-mono leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none resize-y"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 3: MODELS & ASSERTIONS (Clean 2-Pane Configuration)         */}
      {/* =================================================================== */}
      {activeSubTab === 'config' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800/80 bg-white dark:bg-[#09090B]">
          {/* Left Pane: Target Models */}
          <div className="lg:col-span-6 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
                  Target Providers ({activeProviders.length} active)
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Select which Gemini or OpenAI-compatible models run side-by-side in the matrix.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateEndpoints}
                className="text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 underline underline-offset-4"
              >
                Manage Catalog
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={providerSearch}
                onChange={(e) => setProviderSearch(e.target.value)}
                placeholder="Search models by name or ID..."
                className="w-full h-8 pl-8 pr-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </div>

            <div className="border border-zinc-200 dark:border-zinc-800 rounded-md divide-y divide-zinc-200 dark:divide-zinc-800/80 max-h-[520px] overflow-y-auto">
              {evalSupportedProviders.map((prov) => {
                const checked = suite.providerIds.includes(prov.id);
                return (
                  <label
                    key={prov.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-zinc-100/80 dark:bg-zinc-800/60'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProvider(prov.id)}
                        className="rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
                      />
                      <span className="min-w-0">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 block truncate">
                          {prov.label}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 block truncate">
                          {prov.modelId}
                        </span>
                      </span>
                    </span>
                    <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                      {prov.kind === 'gemini' ? 'Gemini' : 'OpenAI'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Right Pane: Global Assertions + Execution Settings */}
          <div className="lg:col-span-6 p-6 space-y-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
                    Global Default Assertions ({suite.defaultTest.assert.length})
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Applied automatically to every test case in this suite (`defaultTest.assert`).
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleSuggestAssertions}
                    disabled={suggestingAsserts}
                    className="h-7 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {suggestingAsserts ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Wand2 className="w-3 h-3 text-violet-500" />
                    )}
                    <span>Suggest</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddDefaultAssertion}
                    className="h-7 px-2.5 rounded-[5px] bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              <div className="border border-zinc-200 dark:border-zinc-800 rounded-md divide-y divide-zinc-200 dark:divide-zinc-800/80">
                {suite.defaultTest.assert.length === 0 ? (
                  <div className="p-4 text-xs text-zinc-500 dark:text-zinc-400">
                    No global assertions configured.
                  </div>
                ) : (
                  suite.defaultTest.assert.map((a) => (
                    <div key={a.id} className="p-2.5 flex items-center gap-2 text-xs">
                      <select
                        value={a.type}
                        onChange={(e) => {
                          const nextType = e.target.value as AssertionType;
                          onUpdateSuite((prev) => ({
                            ...prev,
                            defaultTest: {
                              assert: prev.defaultTest.assert.map((item) =>
                                item.id === a.id ? { ...item, type: nextType } : item
                              ),
                            },
                          }));
                        }}
                        className="h-7 px-2 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111113] font-mono text-[11px] text-zinc-800 dark:text-zinc-200 shrink-0"
                      >
                        {ASSERTION_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>

                      {a.type !== 'is-json' && (
                        <input
                          type={a.type === 'latency' || a.type === 'cost' ? 'number' : 'text'}
                          step={a.type === 'cost' ? '0.001' : undefined}
                          value={
                            a.type === 'latency' || a.type === 'cost'
                              ? a.threshold ?? ''
                              : a.value ?? ''
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateSuite((prev) => ({
                              ...prev,
                              defaultTest: {
                                assert: prev.defaultTest.assert.map((item) =>
                                  item.id === a.id
                                    ? a.type === 'latency' || a.type === 'cost'
                                      ? { ...item, threshold: Number(val) }
                                      : { ...item, value: val }
                                    : item
                                ),
                              },
                            }));
                          }}
                          placeholder={
                            a.type === 'latency'
                              ? 'Max ms (e.g. 4000)'
                              : a.type === 'cost'
                                ? 'Max USD (e.g. 0.01)'
                                : 'Expected value or rubric...'
                          }
                          className="flex-1 min-w-0 h-7 px-2.5 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111113] font-mono text-[11px] text-zinc-800 dark:text-zinc-200"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSuite((prev) => ({
                            ...prev,
                            defaultTest: {
                              assert: prev.defaultTest.assert.filter((item) => item.id !== a.id),
                            },
                          }))
                        }
                        className="p-1 text-zinc-400 hover:text-rose-500 transition-colors shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Execution Runtime Flags */}
            <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800/80 space-y-3">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Execution Options &amp; CLI Parity
              </h3>
              <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-600 dark:text-zinc-300">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={noCache}
                    onChange={onToggleNoCache}
                    className="rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
                  />
                  <span>Bypass response cache (`--no-cache`)</span>
                </label>

                <label className="flex items-center gap-2">
                  <span>Concurrency (`-j`)</span>
                  <select
                    value={maxConcurrency}
                    onChange={(e) => onChangeConcurrency(Number(e.target.value))}
                    className="h-7 px-2 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111113] font-mono text-xs tabular-nums"
                  >
                    {[1, 2, 4, 8].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                <span className="truncate">
                  <span className="text-emerald-600 dark:text-emerald-400">$</span> {cliCommand}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCli}
                  className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1 shrink-0"
                >
                  {copiedCli ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCli ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================ */
/* Dense Table Row + Inline Expandable Editor                                   */
/* ============================================================================ */
interface TableRowGroupProps {
  test: TestCase;
  rowIdx: number;
  varPreview: string;
  visibleColumns: Array<{ prompt: PromptTemplate; provider: ProviderConfig; key: string }>;
  liveResults: Record<string, CellResult>;
  isSelected: boolean;
  isFocused: boolean;
  isEditing: boolean;
  isRunning: boolean;
  detectedVars: string[];
  onFocus: () => void;
  onToggleSelect: (shiftKey: boolean) => void;
  onRun: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSaveInline: (updated: TestCase) => void;
  onCancelInline: () => void;
  onInspectCell: (cell: CellResult) => void;
}

function TableRowGroup({
  test,
  rowIdx,
  varPreview,
  visibleColumns,
  liveResults,
  isSelected,
  isFocused,
  isEditing,
  isRunning,
  detectedVars,
  onFocus,
  onToggleSelect,
  onRun,
  onEdit,
  onDuplicate,
  onDelete,
  onSaveInline,
  onCancelInline,
  onInspectCell,
}: TableRowGroupProps) {
  return (
    <>
      <tr
        onClick={onFocus}
        className={`group transition-colors align-top ${
          isFocused
            ? 'bg-zinc-100/80 dark:bg-zinc-800/45'
            : isSelected
              ? 'bg-zinc-50 dark:bg-zinc-900/50'
              : 'hover:bg-zinc-50/75 dark:hover:bg-zinc-900/35'
        }`}
      >
        {/* Test Case Metadata Cell */}
        <td className="py-2.5 pl-5 pr-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <input
              type="checkbox"
              checked={isSelected}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(e.shiftKey);
              }}
              onChange={() => {}}
              className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                  <span className="font-mono text-[11px] text-zinc-400 mr-1.5 tabular-nums">
                    {rowIdx + 1}
                  </span>
                  {test.description || `Test ${rowIdx + 1}`}
                </span>

                {/* Hover Action Controls */}
                <div
                  className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={onRun}
                    title="Run test case (R)"
                    className="p-1 rounded text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 disabled:opacity-40"
                  >
                    <Play className="w-3 h-3 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={onEdit}
                    title="Inline edit (E)"
                    className="p-1 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={onDuplicate}
                    title="Duplicate"
                    className="p-1 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                  >
                    <CopyPlus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={onDelete}
                    title="Delete"
                    className="p-1 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5 font-mono">
                {varPreview || 'No variables'}
              </div>
            </div>
          </div>
        </td>

        {/* Model Output Columns */}
        {visibleColumns.map((col) => {
          const cellId = `${col.prompt.id}::${col.provider.id}::${test.id}`;
          const cell = liveResults[cellId];
          return (
            <td key={col.key} className="py-2 px-2 align-top">
              <CompactResultCell
                cell={cell}
                onClick={() => cell && onInspectCell(cell)}
              />
            </td>
          );
        })}
      </tr>

      {isEditing && (
        <tr>
          <td colSpan={visibleColumns.length + 1} className="p-0">
            <InlineTestEditor
              initialTest={test}
              detectedVars={detectedVars}
              onSave={onSaveInline}
              onCancel={onCancelInline}
            />
          </td>
        </tr>
      )}
    </>
  );
}

/* ============================================================================ */
/* Semantic Result Cell (PASS = Green, FAIL = Red, ERROR = Amber, LIVE = Sky)   */
/* ============================================================================ */
function CompactResultCell({
  providerLabel,
  promptLabel,
  cell,
  multiLine = false,
  onClick,
}: {
  providerLabel?: string;
  promptLabel?: string;
  cell?: CellResult;
  multiLine?: boolean;
  onClick: () => void;
}) {
  if (!cell) {
    return (
      <div className="px-2.5 py-2 rounded-[4px] border border-dashed border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-400 dark:text-zinc-600">
        {providerLabel ? `${providerLabel} · Not run` : '—'}
      </div>
    );
  }

  const tone =
    cell.status === 'passed'
      ? 'border-emerald-500/30 bg-emerald-500/[0.06] hover:bg-emerald-500/[0.11]'
      : cell.status === 'failed'
        ? 'border-rose-500/35 bg-rose-500/[0.06] hover:bg-rose-500/[0.12]'
        : cell.status === 'error'
          ? 'border-amber-500/40 bg-amber-500/[0.07] hover:bg-amber-500/[0.13]'
          : 'border-sky-500/35 bg-sky-500/[0.06]';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`w-full text-left px-2.5 py-2 rounded-[4px] border transition-colors ${tone}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
        <span className="flex items-center gap-1.5 min-w-0 font-semibold">
          {cell.status === 'passed' && (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-emerald-700 dark:text-emerald-400">
                PASS {Math.round(cell.score * 100)}%
              </span>
            </>
          )}
          {cell.status === 'failed' && (
            <>
              <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="text-rose-700 dark:text-rose-400">
                FAIL {Math.round(cell.score * 100)}%
              </span>
            </>
          )}
          {cell.status === 'error' && (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="text-amber-700 dark:text-amber-400">ERROR</span>
            </>
          )}
          {(cell.status === 'streaming' || cell.status === 'queued') && (
            <>
              <Loader2 className="w-3 h-3 animate-spin text-sky-500 shrink-0" />
              <span className="text-sky-700 dark:text-sky-400">
                {cell.status === 'streaming' ? 'LIVE' : 'QUEUED'}
              </span>
            </>
          )}
          {providerLabel && (
            <span className="font-sans font-medium text-zinc-700 dark:text-zinc-300 truncate ml-1">
              {providerLabel}
              {promptLabel ? ` · ${promptLabel}` : ''}
            </span>
          )}
        </span>

        {cell.latencyMs > 0 && (
          <span className="text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
            {Math.round(cell.latencyMs)}ms · {cell.totalTokens}t
          </span>
        )}
      </div>

      <div
        className={`mt-1 text-xs font-mono text-zinc-700 dark:text-zinc-300 ${
          multiLine ? 'line-clamp-3 whitespace-pre-wrap break-words' : 'truncate'
        }`}
      >
        {cell.error
          ? cell.error
          : cell.output || (cell.status === 'streaming' ? 'Streaming...' : '(Empty)')}
      </div>
    </button>
  );
}

/* ============================================================================ */
/* Inline Test & Assertion Editor (Replaces Heavy Popup Modal)                  */
/* ============================================================================ */
function InlineTestEditor({
  initialTest,
  detectedVars,
  isNew = false,
  onSave,
  onCancel,
}: {
  initialTest: TestCase;
  detectedVars: string[];
  isNew?: boolean;
  onSave: (test: TestCase) => void;
  onCancel: () => void;
}) {
  const [description, setDescription] = useState(initialTest.description || '');
  const [varEntries, setVarEntries] = useState<Array<{ key: string; value: string }>>(() => {
    const map = new Map<string, string>(Object.entries(initialTest.vars));
    for (const v of detectedVars) {
      if (!map.has(v)) map.set(v, '');
    }
    if (map.size === 0) map.set('input', '');
    return Array.from(map.entries()).map(([key, value]) => ({ key, value }));
  });
  const [assertions, setAssertions] = useState<AssertionConfig[]>(initialTest.assert);

  const commit = () => {
    const vars: Record<string, string> = {};
    for (const entry of varEntries) {
      const k = entry.key.trim();
      if (k) vars[k] = entry.value;
    }
    onSave({
      ...initialTest,
      description: description.trim() || 'Untitled Test',
      vars,
      assert: assertions,
    });
  };

  return (
    <div
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
      className="border-y border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#111113] px-5 py-4 space-y-4"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          {isNew ? 'New Test Case' : `Editing: ${initialTest.description || 'Test Case'}`}
        </span>
        <span className="text-[11px] font-mono text-zinc-400">
          ⌘Enter Save · Esc Cancel
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Description & Variables */}
        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
              Description
            </label>
            <input
              type="text"
              autoFocus
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full h-8 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Variables
              </span>
              <button
                type="button"
                onClick={() => setVarEntries((prev) => [...prev, { key: '', value: '' }])}
                className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Add Variable</span>
              </button>
            </div>
            {varEntries.map((entry, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <input
                  type="text"
                  value={entry.key}
                  onChange={(e) =>
                    setVarEntries((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item))
                    )
                  }
                  placeholder="var_name"
                  className="w-28 h-8 px-2 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#09090B] font-mono text-xs text-zinc-800 dark:text-zinc-200 shrink-0"
                />
                <textarea
                  rows={2}
                  value={entry.value}
                  onChange={(e) =>
                    setVarEntries((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                    )
                  }
                  placeholder="Variable value..."
                  className="flex-1 p-2 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 resize-y"
                />
                {varEntries.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setVarEntries((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-zinc-400 hover:text-rose-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right: Per-Test Assertions */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Assertions ({assertions.length})
            </span>
            <button
              type="button"
              onClick={() =>
                setAssertions((prev) => [
                  ...prev,
                  { id: `a-${Date.now().toString(36)}`, type: 'icontains', value: '' },
                ])
              }
              className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Add Assertion</span>
            </button>
          </div>

          {assertions.length === 0 ? (
            <div className="p-3 rounded-[4px] border border-dashed border-zinc-200 dark:border-zinc-800 text-xs text-zinc-400">
              Uses global default assertions only.
            </div>
          ) : (
            <div className="space-y-1.5">
              {assertions.map((a, idx) => (
                <div key={a.id} className="flex items-center gap-1.5">
                  <select
                    value={a.type}
                    onChange={(e) => {
                      const nextType = e.target.value as AssertionType;
                      setAssertions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, type: nextType } : item))
                      );
                    }}
                    className="h-8 px-2 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#09090B] font-mono text-[11px] text-zinc-800 dark:text-zinc-200 shrink-0"
                  >
                    {ASSERTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>

                  {a.type !== 'is-json' && (
                    <input
                      type={a.type === 'latency' || a.type === 'cost' ? 'number' : 'text'}
                      value={
                        a.type === 'latency' || a.type === 'cost'
                          ? a.threshold ?? ''
                          : a.value ?? ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setAssertions((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? a.type === 'latency' || a.type === 'cost'
                                ? { ...item, threshold: Number(val) }
                                : { ...item, value: val }
                              : item
                          )
                        );
                      }}
                      placeholder={
                        a.type === 'latency'
                          ? 'Max ms'
                          : a.type === 'cost'
                            ? 'Max USD'
                            : 'Expected match / rubric...'
                      }
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#09090B] font-mono text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setAssertions((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-zinc-400 hover:text-rose-500 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={onCancel}
          className="h-7 px-3 rounded-[4px] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={commit}
          className="h-7 px-3.5 rounded-[4px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
        >
          {isNew ? 'Add Test Case' : 'Save Changes'}
        </button>
      </div>
    </div>
  );
}
