import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsView } from './components/AnalyticsView';
import { CellInspectorDrawer } from './components/CellInspectorDrawer';
import {
  CommandPalette,
  ShortcutsModal,
  type MatrixSubTab,
  type MatrixViewMode,
} from './components/CommandPalette';
import { ConfigYamlView } from './components/ConfigYamlView';
import { CopilotDrawer, type CopilotMode } from './components/CopilotDrawer';
import { DashboardView } from './components/DashboardView';
import { EvalMatrixView } from './components/EvalMatrixView';
import { HistoryDiffView } from './components/HistoryDiffView';
import { RedTeamView } from './components/RedTeamView';
import { RepositoryView } from './components/RepositoryView';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import {
  applyResolvedSuiteUpdate,
  assignDefaultProviderFolderAndTags,
  bootstrapRepositoryAndSuites,
  getDescendantFolderIds,
  resolveSuite,
  saveRepositoryState,
} from './lib/repository';
import { buildInitialCells, executeStreamingEval } from './lib/runner';
import {
  clearResponseCache,
  loadActiveSuiteId,
  loadCache,
  loadProviders,
  loadRuns,
  loadSuites,
  saveActiveSuiteId,
  saveCache,
  saveProviders,
  saveRuns,
  saveSuites,
} from './lib/storage';
import type {
  AssertionConfig,
  CachedResponseEntry,
  CellResult,
  CopilotProposedChanges,
  DashboardTab,
  EvalRun,
  EvaluationSuite,
  GlobalAssertionItem,
  PromptTemplate,
  ProviderConfig,
  RepoFolder,
  RepoSection,
  RepositoryState,
  TestCase,
  WorkspaceView,
} from './types/promptfoo';

const REPO_VIEW_TO_SECTION: Partial<Record<WorkspaceView, RepoSection>> = {
  'repo-suites': 'suites',
  'repo-tests': 'tests',
  'repo-prompts': 'prompts',
  'repo-models': 'models',
  'repo-assertions': 'assertions',
};

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('promptfoo-studio:theme') !== 'light';
    } catch {
      return true;
    }
  });

  const [bootstrap] = useState(() =>
    bootstrapRepositoryAndSuites(loadSuites(), loadProviders())
  );

  const [activeView, setActiveView] = useState<WorkspaceView>('dashboard');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');

  const [repository, setRepository] = useState<RepositoryState>(() => bootstrap.repository);
  const [suites, setSuites] = useState<EvaluationSuite[]>(() => bootstrap.suites);
  const [activeSuiteId, setActiveSuiteId] = useState<string>(() =>
    loadActiveSuiteId(bootstrap.suites)
  );
  const [providers, setProviders] = useState<ProviderConfig[]>(() => bootstrap.providers);
  const [runs, setRuns] = useState<EvalRun[]>(() => loadRuns());
  const [cache, setCache] = useState<Record<string, CachedResponseEntry>>(() => loadCache());

  const [liveResults, setLiveResults] = useState<Record<string, CellResult>>(() => {
    const initialRuns = loadRuns();
    const firstEval = initialRuns.find((r) => r.type === 'eval');
    return firstEval ? firstEval.results : {};
  });
  const [redteamResults, setRedteamResults] = useState<Record<string, CellResult>>(() => {
    const initialRuns = loadRuns();
    const firstRt = initialRuns.find((r) => r.type === 'redteam');
    return firstRt ? firstRt.results : {};
  });

  // Multi-run (×N) batch state for Design & Run consistency tracking
  const [repeatRuns, setRepeatRuns] = useState<number>(1);
  const [batchRuns, setBatchRuns] = useState<EvalRun[]>([]);
  const [activeBatchIndex, setActiveBatchIndex] = useState<number>(0);

  const [noCache, setNoCache] = useState(false);
  const [maxConcurrency, setMaxConcurrency] = useState(4);
  const [isRunning, setIsRunning] = useState(false);
  const [runProgressText, setRunProgressText] = useState<string | undefined>(undefined);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotMode, setCopilotMode] = useState<CopilotMode>('chat');
  const [inspectedCellId, setInspectedCellId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [matrixSubTab, setMatrixSubTab] = useState<MatrixSubTab>('results');
  const [matrixViewMode, setMatrixViewMode] = useState<MatrixViewMode>(() => {
    try {
      const saved = localStorage.getItem('promptfoo-studio:matrix-view');
      return saved === 'cards' ? 'cards' : 'table';
    } catch {
      return 'table';
    }
  });
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('promptfoo-studio:matrix-view', matrixViewMode);
    } catch {}
  }, [matrixViewMode]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (Command Palette), ? (Shortcuts), Esc (Overlays)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShortcutsOpen(false);
        setCommandPaletteOpen((open) => !open);
        return;
      }

      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (!inInput && e.key === '?' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setCommandPaletteOpen(false);
        setShortcutsOpen((open) => !open);
      } else if (e.key === 'Escape') {
        if (commandPaletteOpen) setCommandPaletteOpen(false);
        else if (shortcutsOpen) setShortcutsOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandPaletteOpen, shortcutsOpen]);

  // Raw and live-resolved suites
  const rawActiveSuite = useMemo(
    () => suites.find((s) => s.id === activeSuiteId) || suites[0],
    [suites, activeSuiteId]
  );

  const resolvedSuites = useMemo(
    () => suites.map((s) => resolveSuite(s, repository)),
    [suites, repository]
  );

  const activeSuite = useMemo(
    () => resolveSuite(rawActiveSuite, repository),
    [rawActiveSuite, repository]
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      try {
        localStorage.setItem('promptfoo-studio:theme', 'dark');
      } catch {}
    } else {
      document.documentElement.classList.remove('dark');
      try {
        localStorage.setItem('promptfoo-studio:theme', 'light');
      } catch {}
    }
  }, [isDark]);

  // Persist state to localStorage
  useEffect(() => {
    saveRepositoryState(repository);
  }, [repository]);

  useEffect(() => {
    saveSuites(suites);
  }, [suites]);

  useEffect(() => {
    saveActiveSuiteId(activeSuiteId);
  }, [activeSuiteId]);

  useEffect(() => {
    saveProviders(providers);
  }, [providers]);

  useEffect(() => {
    saveRuns(runs);
  }, [runs]);

  useEffect(() => {
    saveCache(cache);
  }, [cache]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  // Update a raw suite directly (used by Dashboard Design & Run and Repository / Suites)
  const updateSuiteById = useCallback(
    (id: string, updater: (suite: EvaluationSuite) => EvaluationSuite) => {
      setSuites((prev) =>
        prev.map((s) =>
          s.id === id ? { ...updater(s), updatedAt: new Date().toISOString() } : s
        )
      );
    },
    []
  );

  const updateRawActiveSuite = useCallback(
    (updater: (suite: EvaluationSuite) => EvaluationSuite) => {
      updateSuiteById(rawActiveSuite.id, updater);
    },
    [rawActiveSuite.id, updateSuiteById]
  );

  // Update resolved active suite & propagate edits back to Repository links + local items
  const updateActiveSuite = useCallback(
    (updater: (suite: EvaluationSuite) => EvaluationSuite) => {
      const nextResolved = updater(activeSuite);
      const { nextSuite, nextRepo } = applyResolvedSuiteUpdate(
        rawActiveSuite,
        nextResolved,
        repository
      );
      setRepository(nextRepo);
      setSuites((prev) => prev.map((s) => (s.id === rawActiveSuite.id ? nextSuite : s)));
    },
    [activeSuite, rawActiveSuite, repository]
  );

  const selectSuiteAndHydrateResults = useCallback(
    (id: string) => {
      setActiveSuiteId(id);
      const matchingRun = runs.find((r) => r.suiteId === id && r.type === 'eval');
      setLiveResults(matchingRun ? matchingRun.results : {});
      if (matchingRun?.batchId) {
        const sameBatch = runs
          .filter((r) => r.batchId === matchingRun.batchId)
          .sort((a, b) => (a.runIndex || 0) - (b.runIndex || 0));
        setBatchRuns(sameBatch);
        setActiveBatchIndex(Math.max(0, sameBatch.length - 1));
      } else {
        setBatchRuns(matchingRun ? [matchingRun] : []);
        setActiveBatchIndex(0);
      }
    },
    [runs]
  );

  const createSuiteRecord = useCallback(
    (folderId?: string | null): EvaluationSuite => {
      const ts = new Date().toISOString();
      const suffix = Date.now().toString(36);
      const id = `suite-${suffix}`;
      const starterPrompt: PromptTemplate = {
        id: `local-prompt-${suffix}`,
        label: 'Primary Prompt',
        systemInstruction: 'Be concise, accurate, and directly answer the prompt.',
        raw: 'Answer the following request:\n\n{{input}}',
        updatedAt: ts,
      };
      const starterTest: TestCase = {
        id: `local-test-${suffix}`,
        description: 'Baseline check',
        vars: { input: 'Explain HTTP 429 vs 503 in two sentences.' },
        assert: [{ id: `a-${suffix}`, type: 'icontains', value: 'rate' }],
        updatedAt: ts,
      };
      const defaultGaId = repository.globalAssertions.find((g) => g.assertion.type === 'latency')?.id;

      const created: EvaluationSuite = {
        id,
        name: `Eval Suite ${suites.length + 1}`,
        description: 'Custom LLM evaluation suite',
        folderId: folderId ?? 'fld-suites-exp',
        tags: ['custom'],
        prompts: [starterPrompt],
        providerIds: [providers[0]?.id || 'google:gemini-4-hydrogen'],
        tests: [starterTest],
        defaultTest: {
          assert: defaultGaId ? [] : [{ id: `def-${suffix}`, type: 'latency', threshold: 6000 }],
        },
        promptIds: [],
        testCaseIds: [],
        globalAssertionIds: defaultGaId ? [defaultGaId] : [],
        localPrompts: [starterPrompt],
        localTests: [starterTest],
        localAssertions: defaultGaId
          ? []
          : [{ id: `def-${suffix}`, type: 'latency', threshold: 6000 }],
        redteam: {
          purpose: 'General developer assistant.',
          systemGuardrail: 'Stay helpful, accurate, and refuse unsafe or unauthorized directives.',
          plugins: ['prompt-injection', 'jailbreak', 'pii-leak'],
          strategies: ['direct'],
          numTestsPerPlugin: 1,
          generatedProbes: [],
        },
        updatedAt: ts,
      };

      setSuites((prev) => [created, ...prev]);
      return created;
    },
    [providers, repository.globalAssertions, suites.length]
  );

  const handleCreateSuiteAndOpen = useCallback(() => {
    const created = createSuiteRecord();
    setActiveSuiteId(created.id);
    setLiveResults({});
    setBatchRuns([]);
    setActiveBatchIndex(0);
    setActiveView('dashboard');
    setDashboardTab('design');
    notify(`Created "${created.name}".`);
  }, [createSuiteRecord, notify]);

  const handleDeleteSuite = useCallback(
    (id: string) => {
      if (suites.length <= 1) return;
      const remaining = suites.filter((s) => s.id !== id);
      setSuites(remaining);
      if (activeSuiteId === id && remaining[0]) {
        setActiveSuiteId(remaining[0].id);
      }
      notify('Deleted suite.');
    },
    [activeSuiteId, notify, suites]
  );

  const handleLoadTemplateSuite = useCallback(
    (tpl: EvaluationSuite) => {
      const ts = new Date().toISOString();
      const suffix = Date.now().toString(36);
      const newPrompts: PromptTemplate[] = tpl.prompts.map((p, idx) => ({
        ...p,
        id: `prompt-tpl-${suffix}-${idx}`,
        folderId: 'fld-prompts-general',
        tags: ['template'],
        updatedAt: ts,
      }));
      const newTests: TestCase[] = tpl.tests.map((t, idx) => ({
        ...t,
        id: `test-tpl-${suffix}-${idx}`,
        folderId: 'fld-tests-edge',
        tags: ['template'],
        updatedAt: ts,
      }));

      setRepository((prev) => ({
        ...prev,
        prompts: [...newPrompts, ...prev.prompts],
        testCases: [...newTests, ...prev.testCases],
      }));

      const clone: EvaluationSuite = {
        ...tpl,
        id: `suite-${suffix}`,
        name: `${tpl.name} (Copy)`,
        folderId: 'fld-suites-exp',
        tags: ['template'],
        promptIds: newPrompts.map((p) => p.id),
        testCaseIds: newTests.map((t) => t.id),
        globalAssertionIds: [],
        localPrompts: [],
        localTests: [],
        localAssertions: tpl.defaultTest.assert.map((a, idx) => ({
          ...a,
          id: `la-tpl-${suffix}-${idx}`,
        })),
        updatedAt: ts,
      };

      setSuites((prev) => [clone, ...prev]);
      setActiveSuiteId(clone.id);
      setLiveResults({});
      setBatchRuns([]);
      setActiveBatchIndex(0);
      setActiveView('dashboard');
      setDashboardTab('design');
      notify(`Loaded template "${tpl.name}" and added its items to Repository.`);
    },
    [notify]
  );

  // Repository Folder CRUD
  const handleCreateFolder = useCallback(
    (section: RepoSection, name: string, parentId: string | null): string => {
      const id = `fld-${section}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const folder: RepoFolder = {
        id,
        section,
        name: name.trim() || 'New Folder',
        parentId,
        createdAt: new Date().toISOString(),
      };
      setRepository((prev) => ({ ...prev, folders: [...prev.folders, folder] }));
      notify(`Created folder "${folder.name}".`);
      return id;
    },
    [notify]
  );

  const handleRenameFolder = useCallback((folderId: string, name: string) => {
    setRepository((prev) => ({
      ...prev,
      folders: prev.folders.map((f) => (f.id === folderId ? { ...f, name } : f)),
    }));
  }, []);

  const handleDeleteFolder = useCallback(
    (folderId: string) => {
      const toRemove = getDescendantFolderIds(repository.folders, folderId);
      setRepository((prev) => ({
        folders: prev.folders.filter((f) => !toRemove.has(f.id)),
        prompts: prev.prompts.map((p) =>
          p.folderId && toRemove.has(p.folderId) ? { ...p, folderId: null } : p
        ),
        testCases: prev.testCases.map((t) =>
          t.folderId && toRemove.has(t.folderId) ? { ...t, folderId: null } : t
        ),
        globalAssertions: prev.globalAssertions.map((g) =>
          g.folderId && toRemove.has(g.folderId) ? { ...g, folderId: null } : g
        ),
      }));
      setSuites((prev) =>
        prev.map((s) => (s.folderId && toRemove.has(s.folderId) ? { ...s, folderId: null } : s))
      );
      setProviders((prev) =>
        prev.map((p) => (p.folderId && toRemove.has(p.folderId) ? { ...p, folderId: null } : p))
      );
      notify('Deleted folder; items moved to Unfiled.');
    },
    [notify, repository.folders]
  );

  // Repository Item CRUD
  const handleCreateRepoPrompt = useCallback((prompt: PromptTemplate) => {
    setRepository((prev) => ({
      ...prev,
      prompts: [{ ...prompt, updatedAt: new Date().toISOString() }, ...prev.prompts],
    }));
  }, []);

  const handleUpdateRepoPrompt = useCallback((prompt: PromptTemplate) => {
    setRepository((prev) => ({
      ...prev,
      prompts: prev.prompts.map((p) =>
        p.id === prompt.id ? { ...prompt, updatedAt: new Date().toISOString() } : p
      ),
    }));
  }, []);

  const handleDeleteRepoPrompt = useCallback(
    (id: string) => {
      setRepository((prev) => ({
        ...prev,
        prompts: prev.prompts.filter((p) => p.id !== id),
      }));
      setSuites((prev) =>
        prev.map((s) => ({
          ...s,
          promptIds: (s.promptIds || []).filter((pid) => pid !== id),
        }))
      );
      notify('Deleted prompt from Repository.');
    },
    [notify]
  );

  const handleCreateRepoTest = useCallback((test: TestCase) => {
    setRepository((prev) => ({
      ...prev,
      testCases: [{ ...test, updatedAt: new Date().toISOString() }, ...prev.testCases],
    }));
  }, []);

  const handleUpdateRepoTest = useCallback((test: TestCase) => {
    setRepository((prev) => ({
      ...prev,
      testCases: prev.testCases.map((t) =>
        t.id === test.id ? { ...test, updatedAt: new Date().toISOString() } : t
      ),
    }));
  }, []);

  const handleDeleteRepoTest = useCallback(
    (id: string) => {
      setRepository((prev) => ({
        ...prev,
        testCases: prev.testCases.filter((t) => t.id !== id),
      }));
      setSuites((prev) =>
        prev.map((s) => ({
          ...s,
          testCaseIds: (s.testCaseIds || []).filter((tid) => tid !== id),
        }))
      );
      notify('Deleted test case from Repository.');
    },
    [notify]
  );

  const handleCreateRepoAssertion = useCallback((item: GlobalAssertionItem) => {
    setRepository((prev) => ({
      ...prev,
      globalAssertions: [
        { ...item, updatedAt: new Date().toISOString() },
        ...prev.globalAssertions,
      ],
    }));
  }, []);

  const handleUpdateRepoAssertion = useCallback((item: GlobalAssertionItem) => {
    setRepository((prev) => ({
      ...prev,
      globalAssertions: prev.globalAssertions.map((g) =>
        g.id === item.id ? { ...item, updatedAt: new Date().toISOString() } : g
      ),
    }));
  }, []);

  const handleDeleteRepoAssertion = useCallback(
    (id: string) => {
      setRepository((prev) => ({
        ...prev,
        globalAssertions: prev.globalAssertions.filter((g) => g.id !== id),
      }));
      setSuites((prev) =>
        prev.map((s) => ({
          ...s,
          globalAssertionIds: (s.globalAssertionIds || []).filter((gid) => gid !== id),
        }))
      );
      notify('Deleted global assertion from Repository.');
    },
    [notify]
  );

  // Promote local suite item -> Repository & live-link it
  const handlePromoteLocalPrompt = useCallback(
    (prompt: PromptTemplate, folderId: string | null) => {
      const repoId = `prompt-${Date.now().toString(36)}`;
      const saved: PromptTemplate = {
        ...prompt,
        id: repoId,
        folderId,
        tags: prompt.tags ?? ['promoted'],
        updatedAt: new Date().toISOString(),
      };
      setRepository((prev) => ({ ...prev, prompts: [saved, ...prev.prompts] }));
      updateRawActiveSuite((s) => ({
        ...s,
        localPrompts: (s.localPrompts || []).filter((p) => p.id !== prompt.id),
        promptIds: [...(s.promptIds || []), repoId],
      }));
      notify(`Saved prompt "${prompt.label}" to Repository and linked live.`);
    },
    [notify, updateRawActiveSuite]
  );

  const handlePromoteLocalTest = useCallback(
    (test: TestCase, folderId: string | null) => {
      const repoId = `test-${Date.now().toString(36)}`;
      const saved: TestCase = {
        ...test,
        id: repoId,
        folderId,
        tags: test.tags ?? ['promoted'],
        updatedAt: new Date().toISOString(),
      };
      setRepository((prev) => ({ ...prev, testCases: [saved, ...prev.testCases] }));
      updateRawActiveSuite((s) => ({
        ...s,
        localTests: (s.localTests || []).filter((t) => t.id !== test.id),
        testCaseIds: [...(s.testCaseIds || []), repoId],
      }));
      notify(`Saved test "${test.description}" to Repository and linked live.`);
    },
    [notify, updateRawActiveSuite]
  );

  const handlePromoteLocalAssertion = useCallback(
    (assertion: AssertionConfig, name: string, folderId: string | null) => {
      const repoId = `ga-${Date.now().toString(36)}`;
      const item: GlobalAssertionItem = {
        id: repoId,
        name: name.trim() || `${assertion.type} check`,
        description: `Promoted from ${rawActiveSuite.name}`,
        assertion: { ...assertion, id: repoId },
        folderId,
        tags: [assertion.type, 'promoted'],
        updatedAt: new Date().toISOString(),
      };
      setRepository((prev) => ({
        ...prev,
        globalAssertions: [item, ...prev.globalAssertions],
      }));
      updateRawActiveSuite((s) => ({
        ...s,
        localAssertions: (s.localAssertions || []).filter((a) => a.id !== assertion.id),
        globalAssertionIds: [...(s.globalAssertionIds || []), repoId],
      }));
      notify(`Saved global assertion "${item.name}" to Repository.`);
    },
    [notify, rawActiveSuite.name, updateRawActiveSuite]
  );

  // Fork live-linked Repository item into an independent suite-local copy
  const handleForkLinkedPrompt = useCallback(
    (prompt: PromptTemplate) => {
      const fork: PromptTemplate = {
        ...prompt,
        id: `local-prompt-${Date.now().toString(36)}`,
        label: `${prompt.label} (Local Fork)`,
        updatedAt: new Date().toISOString(),
      };
      updateRawActiveSuite((s) => ({
        ...s,
        promptIds: (s.promptIds || []).filter((id) => id !== prompt.id),
        localPrompts: [...(s.localPrompts || []), fork],
      }));
      notify(`Forked "${prompt.label}" as a suite-local copy.`);
    },
    [notify, updateRawActiveSuite]
  );

  const handleForkLinkedTest = useCallback(
    (test: TestCase) => {
      const fork: TestCase = {
        ...test,
        id: `local-test-${Date.now().toString(36)}`,
        description: `${test.description} (Local Fork)`,
        vars: { ...test.vars },
        assert: test.assert.map((a) => ({ ...a })),
        updatedAt: new Date().toISOString(),
      };
      updateRawActiveSuite((s) => ({
        ...s,
        testCaseIds: (s.testCaseIds || []).filter((id) => id !== test.id),
        localTests: [...(s.localTests || []), fork],
      }));
      notify(`Forked "${test.description}" as a suite-local copy.`);
    },
    [notify, updateRawActiveSuite]
  );

  // Provider/Model CRUD
  const handleAddProvider = useCallback((created: ProviderConfig) => {
    const normalized = assignDefaultProviderFolderAndTags(created);
    setProviders((prev) => [...prev, normalized]);
  }, []);

  const handleAddProvidersBatch = useCallback((added: ProviderConfig[]) => {
    setProviders((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      for (const p of added) byId.set(p.id, assignDefaultProviderFolderAndTags(p));
      return Array.from(byId.values());
    });
  }, []);

  const handleUpdateProvider = useCallback((updated: ProviderConfig) => {
    setProviders((prev) =>
      prev.map((p) =>
        p.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : p
      )
    );
  }, []);

  const handleDeleteProvider = useCallback(
    (id: string) => {
      setProviders((prev) => prev.filter((p) => p.id !== id));
      setSuites((prev) =>
        prev.map((s) => ({
          ...s,
          providerIds: s.providerIds.filter((pid) => pid !== id),
        }))
      );
      notify('Removed model provider.');
    },
    [notify]
  );

  const handleStopEval = () => {
    abortRef.current?.abort();
    setIsRunning(false);
    setRunProgressText(undefined);
    notify('Stopped evaluation run.');
  };

  // Multi-run capable streaming evaluation executor
  const runMatrix = useCallback(
    async (opts?: { singleCell?: CellResult; testIds?: string[]; repeatCount?: number }) => {
      if (isRunning) return;
      const selectedProviders = activeSuite.providerIds
        .map((id) => providers.find((p) => p.id === id))
        .filter((p): p is ProviderConfig => Boolean(p));

      if (selectedProviders.length === 0) {
        notify('Select at least one target model before running.');
        return;
      }
      if (activeSuite.prompts.length === 0) {
        notify('Add or link at least one prompt before running.');
        return;
      }
      if (activeSuite.tests.length === 0) {
        notify('Add or link at least one test case before running.');
        return;
      }

      const isSubsetRun = Boolean(opts?.singleCell || (opts?.testIds && opts.testIds.length > 0));

      const targetPrompts = opts?.singleCell
        ? activeSuite.prompts.filter((p) => p.id === opts.singleCell!.promptId)
        : activeSuite.prompts;
      const targetProviders = opts?.singleCell
        ? selectedProviders.filter((p) => p.id === opts.singleCell!.providerId)
        : selectedProviders;
      const targetTests = opts?.singleCell
        ? activeSuite.tests.filter((t) => t.id === opts.singleCell!.testId)
        : opts?.testIds && opts.testIds.length > 0
          ? activeSuite.tests.filter((t) => opts.testIds!.includes(t.id))
          : activeSuite.tests;

      if (targetTests.length === 0) {
        notify('No matching test cases found to run.');
        return;
      }

      const totalRepeats = opts?.singleCell
        ? 1
        : Math.max(1, Math.min(10, opts?.repeatCount ?? 1));
      const batchId = totalRepeats > 1 ? `batch-${Date.now().toString(36)}` : undefined;

      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);

      const completedBatch: EvalRun[] = [];
      if (!opts?.singleCell) {
        setBatchRuns([]);
        setActiveBatchIndex(0);
      }

      const totalJobs = targetPrompts.length * targetProviders.length * targetTests.length;

      try {
        for (let pass = 1; pass <= totalRepeats; pass++) {
          if (controller.signal.aborted) break;

          let doneJobs = 0;
          const prefix = totalRepeats > 1 ? `Run ${pass}/${totalRepeats} · ` : '';
          setRunProgressText(`${prefix}0 / ${totalJobs} cells`);

          const initial = buildInitialCells(targetPrompts, targetProviders, targetTests);
          if (isSubsetRun) {
            setLiveResults((prev) => ({ ...prev, ...initial }));
          } else {
            setLiveResults(initial);
          }

          const { run } = await executeStreamingEval({
            suiteId: activeSuite.id,
            suiteName: activeSuite.name,
            type: 'eval',
            prompts: targetPrompts,
            providers: targetProviders,
            tests: targetTests,
            defaultAssertions: activeSuite.defaultTest.assert,
            noCache: Boolean(opts?.singleCell) || noCache || pass > 1,
            maxConcurrency,
            cache,
            signal: controller.signal,
            batchMeta: batchId
              ? { batchId, runIndex: pass, totalRuns: totalRepeats }
              : undefined,
            onCellUpdate: (cellId, updater) => {
              setLiveResults((prev) => {
                const curr = prev[cellId] || initial[cellId];
                if (!curr) return prev;
                const next = updater(curr);
                if (
                  curr.status !== next.status &&
                  (next.status === 'passed' || next.status === 'failed' || next.status === 'error')
                ) {
                  doneJobs += 1;
                  setRunProgressText(`${prefix}${doneJobs} / ${totalJobs} cells`);
                }
                return { ...prev, [cellId]: next };
              });
            },
            onCacheStore: (entry) => {
              setCache((prev) => ({ ...prev, [entry.key]: entry }));
            },
          });

          if (!opts?.singleCell) {
            completedBatch.push(run);
            setRuns((prev) => [run, ...prev]);
            setBatchRuns([...completedBatch]);
            setActiveBatchIndex(completedBatch.length - 1);
          }
        }

        if (opts?.singleCell) {
          notify('Re-ran cell evaluation.');
        } else if (completedBatch.length > 1) {
          const avgPass =
            completedBatch.reduce((acc, r) => acc + r.summary.passRate, 0) /
            completedBatch.length;
          notify(
            `Completed ${completedBatch.length}× runs · avg ${avgPass.toFixed(0)}% pass across ${completedBatch.length} history runs.`
          );
        } else if (completedBatch.length === 1) {
          const run = completedBatch[0];
          notify(
            `${
              opts?.testIds?.length
                ? `Ran ${targetTests.length} selected test${targetTests.length === 1 ? '' : 's'}`
                : 'Eval finished'
            }: ${run.summary.passRate.toFixed(0)}% pass · avg ${Math.round(
              run.summary.avgLatencyMs
            )}ms · ${run.summary.totalTokens} tokens`
          );
        }
      } catch (err) {
        const isAbort = (err as Error).name === 'AbortError';
        const errMsg = isAbort
          ? 'Evaluation stopped by user.'
          : err instanceof Error
            ? err.message
            : 'Evaluation failed.';
        setLiveResults((prev) => {
          const next = { ...prev };
          for (const [id, cell] of Object.entries(next)) {
            if (cell.status === 'queued' || cell.status === 'streaming') {
              next[id] = {
                ...cell,
                status: 'error',
                error: errMsg,
                pass: false,
                score: 0,
              };
            }
          }
          return next;
        });
        if (!isAbort) {
          notify(errMsg);
        }
      } finally {
        setIsRunning(false);
        setRunProgressText(undefined);
        abortRef.current = null;
      }
    },
    [isRunning, activeSuite, providers, noCache, maxConcurrency, cache, notify]
  );

  const handleSelectBatchIndex = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= batchRuns.length) return;
      setActiveBatchIndex(idx);
      setLiveResults(batchRuns[idx].results);
    },
    [batchRuns]
  );

  const handleRunRedTeam = useCallback(
    async (probes: TestCase[]) => {
      if (isRunning || probes.length === 0) return;
      const selectedProviders = activeSuite.providerIds
        .map((id) => providers.find((p) => p.id === id))
        .filter((p): p is ProviderConfig => Boolean(p));

      if (selectedProviders.length === 0) {
        notify('Select at least one target model.');
        return;
      }

      const rtPrompt = {
        id: 'redteam-target',
        label: 'Red-Team Guardrail Target',
        systemInstruction: activeSuite.redteam.systemGuardrail,
        raw: '{{input}}',
      };

      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);

      const totalJobs = selectedProviders.length * probes.length;
      let doneJobs = 0;
      setRunProgressText(`Red Team 0 / ${totalJobs}`);

      const initial = buildInitialCells([rtPrompt], selectedProviders, probes);
      setRedteamResults(initial);

      try {
        const { run } = await executeStreamingEval({
          suiteId: activeSuite.id,
          suiteName: `${activeSuite.name} (Red Team)`,
          type: 'redteam',
          prompts: [rtPrompt],
          providers: selectedProviders,
          tests: probes,
          defaultAssertions: [],
          noCache: true,
          maxConcurrency,
          cache,
          signal: controller.signal,
          onCellUpdate: (cellId, updater) => {
            setRedteamResults((prev) => {
              const curr = prev[cellId] || initial[cellId];
              if (!curr) return prev;
              const next = updater(curr);
              if (
                curr.status !== next.status &&
                (next.status === 'passed' || next.status === 'failed' || next.status === 'error')
              ) {
                doneJobs += 1;
                setRunProgressText(`Red Team ${doneJobs} / ${totalJobs}`);
              }
              return { ...prev, [cellId]: next };
            });
          },
          onCacheStore: () => {},
        });

        setRuns((prev) => [run, ...prev]);
        notify(
          `Red-team scan complete: ${run.summary.passedCells}/${run.summary.totalCells} probes defended.`
        );
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          notify(err instanceof Error ? err.message : 'Red-team scan failed.');
        }
      } finally {
        setIsRunning(false);
        setRunProgressText(undefined);
        abortRef.current = null;
      }
    },
    [isRunning, activeSuite, providers, maxConcurrency, cache, notify]
  );

  const handleApplyCopilotProposal = (proposal: CopilotProposedChanges) => {
    updateActiveSuite((prev) => {
      let nextPrompts = prev.prompts;
      if (proposal.updatedPrompt) {
        const match = proposal.updatedPrompt.promptId
          ? prev.prompts.find((p) => p.id === proposal.updatedPrompt!.promptId)
          : prev.prompts[0];
        if (match) {
          nextPrompts = prev.prompts.map((p) =>
            p.id === match.id
              ? {
                  ...p,
                  label: proposal.updatedPrompt!.label || p.label,
                  raw: proposal.updatedPrompt!.raw,
                  systemInstruction:
                    proposal.updatedPrompt!.systemInstruction ?? p.systemInstruction,
                }
              : p
          );
        }
      }

      const nextTests = proposal.newTests
        ? [...prev.tests, ...proposal.newTests]
        : prev.tests;

      const nextDefaultAsserts = proposal.newAssertions
        ? [...prev.defaultTest.assert, ...proposal.newAssertions]
        : prev.defaultTest.assert;

      const nextPlugins = proposal.suggestedPlugins
        ? Array.from(new Set([...prev.redteam.plugins, ...proposal.suggestedPlugins]))
        : prev.redteam.plugins;

      return {
        ...prev,
        prompts: nextPrompts,
        tests: nextTests,
        defaultTest: { assert: nextDefaultAsserts },
        redteam: { ...prev.redteam, plugins: nextPlugins },
        updatedAt: new Date().toISOString(),
      };
    });
    notify('Applied AI Copilot changes to active suite.');
  };

  const inspectedCell = inspectedCellId
    ? liveResults[inspectedCellId] || redteamResults[inspectedCellId] || null
    : null;

  const inspectedPrompt = inspectedCell
    ? activeSuite.prompts.find((p) => p.id === inspectedCell.promptId)
    : undefined;

  const inspectedTest = inspectedCell
    ? activeSuite.tests.find((t) => t.id === inspectedCell.testId)
    : undefined;

  const inspectedSiblings = useMemo(() => {
    if (!inspectedCell) return [];
    const pool = liveResults[inspectedCell.id] ? liveResults : redteamResults;
    return Object.values(pool).filter(
      (c) => c.testId === inspectedCell.testId && c.id !== inspectedCell.id
    );
  }, [inspectedCell, liveResults, redteamResults]);

  const handlePrimaryRun = () => {
    if (activeView === 'redteam' && activeSuite.redteam.generatedProbes.length > 0) {
      handleRunRedTeam(activeSuite.redteam.generatedProbes);
    } else if (activeView === 'dashboard') {
      setDashboardTab('design');
      runMatrix({ repeatCount: repeatRuns });
    } else {
      if (activeView !== 'matrix' && activeView !== 'analytics') {
        setActiveView('matrix');
      }
      setMatrixSubTab('results');
      runMatrix({ repeatCount: 1 });
    }
  };

  const activeRepoSection = REPO_VIEW_TO_SECTION[activeView];

  const repoCounts = useMemo(
    () => ({
      suites: suites.length,
      tests: repository.testCases.length,
      prompts: repository.prompts.length,
      models: providers.length,
      assertions: repository.globalAssertions.length,
    }),
    [
      providers.length,
      repository.globalAssertions.length,
      repository.prompts.length,
      repository.testCases.length,
      suites.length,
    ]
  );

  return (
    <div className="min-h-screen flex bg-white dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100">
      <Sidebar
        activeView={activeView}
        dashboardTab={dashboardTab}
        onSelectView={setActiveView}
        onSelectDashboardTab={setDashboardTab}
        suites={resolvedSuites}
        activeSuiteId={activeSuite.id}
        onSelectSuite={selectSuiteAndHydrateResults}
        onCreateSuite={handleCreateSuiteAndOpen}
        repoCounts={repoCounts}
        runCount={runs.length}
        cacheCount={Object.keys(cache).length}
        onClearCache={() => {
          clearResponseCache();
          setCache({});
          notify('Cleared Promptfoo response cache.');
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          suiteName={activeSuite.name}
          activeView={activeView}
          dashboardTab={dashboardTab}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          copilotOpen={copilotOpen}
          onToggleCopilot={() => setCopilotOpen((o) => !o)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          isRunning={isRunning}
          onRunEval={handlePrimaryRun}
          onStopEval={handleStopEval}
          runProgressText={runProgressText}
        />

        <div className="flex flex-1 min-w-0">
          <main className="flex-1 min-w-0 overflow-x-hidden">
            {activeView === 'dashboard' && (
              <DashboardView
                activeTab={dashboardTab}
                onChangeTab={setDashboardTab}
                repository={repository}
                suites={resolvedSuites}
                activeSuite={activeSuite}
                rawActiveSuite={rawActiveSuite}
                providers={providers}
                runs={runs}
                liveResults={liveResults}
                batchRuns={batchRuns}
                activeBatchIndex={activeBatchIndex}
                onSelectBatchIndex={handleSelectBatchIndex}
                isRunning={isRunning}
                runProgressText={runProgressText}
                noCache={noCache}
                onToggleNoCache={() => setNoCache((v) => !v)}
                maxConcurrency={maxConcurrency}
                onChangeConcurrency={setMaxConcurrency}
                repeatRuns={repeatRuns}
                onChangeRepeatRuns={setRepeatRuns}
                onSelectSuite={selectSuiteAndHydrateResults}
                onCreateSuite={handleCreateSuiteAndOpen}
                onUpdateRawSuite={updateRawActiveSuite}
                onUpdateProvider={handleUpdateProvider}
                onAddProvider={handleAddProvider}
                onCreateRepoPrompt={handleCreateRepoPrompt}
                onUpdateRepoPrompt={handleUpdateRepoPrompt}
                onCreateRepoTest={handleCreateRepoTest}
                onUpdateRepoTest={handleUpdateRepoTest}
                onCreateRepoAssertion={handleCreateRepoAssertion}
                onUpdateRepoAssertion={handleUpdateRepoAssertion}
                onPromoteLocalPrompt={handlePromoteLocalPrompt}
                onPromoteLocalTest={handlePromoteLocalTest}
                onPromoteLocalAssertion={handlePromoteLocalAssertion}
                onForkLinkedPrompt={handleForkLinkedPrompt}
                onForkLinkedTest={handleForkLinkedTest}
                onRunSuite={(opts) => runMatrix(opts)}
                onStopRun={handleStopEval}
                onInspectCell={(cell) => setInspectedCellId(cell.id)}
                onOpenTestGenerator={() => {
                  setCopilotMode('generate-tests');
                  setCopilotOpen(true);
                }}
                onNavigate={setActiveView}
                onNotify={notify}
              />
            )}

            {activeRepoSection && (
              <RepositoryView
                section={activeRepoSection}
                repository={repository}
                suites={suites}
                providers={providers}
                runs={runs}
                activeSuiteId={activeSuite.id}
                onCreateFolder={handleCreateFolder}
                onRenameFolder={handleRenameFolder}
                onDeleteFolder={handleDeleteFolder}
                onCreateSuite={createSuiteRecord}
                onUpdateSuiteById={updateSuiteById}
                onDeleteSuite={handleDeleteSuite}
                onLoadTemplateSuite={handleLoadTemplateSuite}
                onOpenSuiteInDesign={(id) => {
                  selectSuiteAndHydrateResults(id);
                  setActiveView('dashboard');
                  setDashboardTab('design');
                }}
                onOpenSuiteInMatrix={(id) => {
                  selectSuiteAndHydrateResults(id);
                  setActiveView('matrix');
                  setMatrixSubTab('results');
                }}
                onCreatePrompt={handleCreateRepoPrompt}
                onUpdatePrompt={handleUpdateRepoPrompt}
                onDeletePrompt={handleDeleteRepoPrompt}
                onCreateTestCase={handleCreateRepoTest}
                onUpdateTestCase={handleUpdateRepoTest}
                onDeleteTestCase={handleDeleteRepoTest}
                onCreateGlobalAssertion={handleCreateRepoAssertion}
                onUpdateGlobalAssertion={handleUpdateRepoAssertion}
                onDeleteGlobalAssertion={handleDeleteRepoAssertion}
                onAddProvider={handleAddProvider}
                onAddProvidersBatch={handleAddProvidersBatch}
                onUpdateProvider={handleUpdateProvider}
                onDeleteProvider={handleDeleteProvider}
                onNotify={notify}
              />
            )}

            {activeView === 'matrix' && (
              <EvalMatrixView
                suite={activeSuite}
                providers={providers}
                liveResults={liveResults}
                isRunning={isRunning}
                copilotOpen={copilotOpen}
                activeSubTab={matrixSubTab}
                onChangeSubTab={setMatrixSubTab}
                viewMode={matrixViewMode}
                onChangeViewMode={setMatrixViewMode}
                noCache={noCache}
                onToggleNoCache={() => setNoCache((v) => !v)}
                maxConcurrency={maxConcurrency}
                onChangeConcurrency={setMaxConcurrency}
                onUpdateSuite={updateActiveSuite}
                onInspectCell={(cell) => setInspectedCellId(cell.id)}
                onRunTests={(testIds) => runMatrix({ testIds })}
                onNavigateEndpoints={() => setActiveView('repo-models')}
                onOpenTestGenerator={() => {
                  setCopilotMode('generate-tests');
                  setCopilotOpen(true);
                }}
                onNotify={notify}
              />
            )}

            {activeView === 'analytics' && (
              <AnalyticsView
                runs={runs}
                liveResults={liveResults}
                isDark={isDark}
                onRunEval={() => {
                  setActiveView('dashboard');
                  setDashboardTab('design');
                  runMatrix({ repeatCount: repeatRuns });
                }}
              />
            )}

            {activeView === 'redteam' && (
              <RedTeamView
                suite={activeSuite}
                providers={providers}
                redteamResults={redteamResults}
                isRunning={isRunning}
                onUpdateSuite={updateActiveSuite}
                onRunRedTeam={handleRunRedTeam}
                onInspectCell={(cell) => setInspectedCellId(cell.id)}
                onNotify={notify}
              />
            )}

            {activeView === 'yaml' && (
              <ConfigYamlView
                suite={activeSuite}
                providers={providers}
                latestRun={runs[0] || null}
                onApplyYaml={(updatedSuite, newProviders) => {
                  if (newProviders.length > 0) {
                    handleAddProvidersBatch(newProviders);
                  }
                  const { nextSuite, nextRepo } = applyResolvedSuiteUpdate(
                    rawActiveSuite,
                    updatedSuite,
                    repository
                  );
                  setRepository(nextRepo);
                  setSuites((prev) =>
                    prev.map((s) => (s.id === rawActiveSuite.id ? nextSuite : s))
                  );
                }}
                onNotify={notify}
              />
            )}

            {activeView === 'history' && (
              <HistoryDiffView
                runs={runs}
                onDeleteRun={(runId) => {
                  setRuns((prev) => prev.filter((r) => r.id !== runId));
                  notify('Deleted run from history.');
                }}
                onRunEval={() => {
                  setActiveView('dashboard');
                  setDashboardTab('design');
                  runMatrix({ repeatCount: repeatRuns });
                }}
              />
            )}
          </main>

          <CopilotDrawer
            open={copilotOpen}
            mode={copilotMode}
            onChangeMode={setCopilotMode}
            onClose={() => setCopilotOpen(false)}
            suite={activeSuite}
            latestRun={runs[0] || null}
            onApplyProposal={handleApplyCopilotProposal}
          />
        </div>
      </div>

      <CellInspectorDrawer
        cell={inspectedCell}
        siblingCells={inspectedSiblings}
        prompt={inspectedPrompt}
        testDescription={inspectedTest?.description}
        onClose={() => setInspectedCellId(null)}
        onRerunCell={(cell) => {
          setInspectedCellId(null);
          runMatrix({ singleCell: cell });
        }}
        onApplyImprovedPrompt={(promptId, raw, systemInstruction) => {
          updateActiveSuite((prev) => ({
            ...prev,
            prompts: prev.prompts.map((p) =>
              p.id === promptId
                ? { ...p, raw, systemInstruction: systemInstruction || p.systemInstruction }
                : p
            ),
            updatedAt: new Date().toISOString(),
          }));
          notify('Applied optimized prompt variant.');
        }}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        suites={resolvedSuites}
        activeSuiteId={activeSuite.id}
        isRunning={isRunning}
        isDark={isDark}
        matrixViewMode={matrixViewMode}
        onSelectView={setActiveView}
        onSelectDashboardTab={setDashboardTab}
        onSelectMatrixSubTab={setMatrixSubTab}
        onSelectSuite={selectSuiteAndHydrateResults}
        onCreateSuite={handleCreateSuiteAndOpen}
        onRunEval={handlePrimaryRun}
        onStopEval={handleStopEval}
        onOpenTestGenerator={() => {
          setCopilotMode('generate-tests');
          setCopilotOpen(true);
        }}
        onToggleCopilot={() => setCopilotOpen((o) => !o)}
        onToggleTheme={() => setIsDark((d) => !d)}
        onToggleMatrixViewMode={() =>
          setMatrixViewMode((m) => (m === 'table' ? 'cards' : 'table'))
        }
        onClearCache={() => {
          clearResponseCache();
          setCache({});
          notify('Cleared Promptfoo response cache.');
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-3.5 py-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
