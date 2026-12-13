import { ASSERTION_PRESETS } from '../data/presets';
import type {
  AssertionConfig,
  EvalRun,
  EvaluationSuite,
  GlobalAssertionItem,
  PromptTemplate,
  ProviderConfig,
  RepoFolder,
  RepoSection,
  RepositoryState,
  TestCase,
} from '../types/promptfoo';

const REPO_KEY = 'promptfoo-studio:repository:v1';

const nowIso = () => new Date().toISOString();

export function createStarterFolders(): RepoFolder[] {
  const ts = nowIso();
  return [
    // Suites
    { id: 'fld-suites-prod', section: 'suites', name: 'Production Suites', parentId: null, createdAt: ts },
    { id: 'fld-suites-exp', section: 'suites', name: 'Experiments', parentId: null, createdAt: ts },
    // Prompts
    { id: 'fld-prompts-support', section: 'prompts', name: 'Customer Support', parentId: null, createdAt: ts },
    { id: 'fld-prompts-rag', section: 'prompts', name: 'RAG & Grounding', parentId: null, createdAt: ts },
    { id: 'fld-prompts-general', section: 'prompts', name: 'General', parentId: null, createdAt: ts },
    // Test Cases
    { id: 'fld-tests-support', section: 'tests', name: 'Support & JSON', parentId: null, createdAt: ts },
    { id: 'fld-tests-rag', section: 'tests', name: 'RAG & Grounding', parentId: null, createdAt: ts },
    { id: 'fld-tests-edge', section: 'tests', name: 'Edge Cases', parentId: null, createdAt: ts },
    // Models
    { id: 'fld-models-gemini', section: 'models', name: 'Google Gemini', parentId: null, createdAt: ts },
    {
      id: 'fld-models-gemini-text',
      section: 'models',
      name: 'Text & Reasoning',
      parentId: 'fld-models-gemini',
      createdAt: ts,
    },
    {
      id: 'fld-models-gemini-multi',
      section: 'models',
      name: 'Multimodal & Specialized',
      parentId: 'fld-models-gemini',
      createdAt: ts,
    },
    { id: 'fld-models-compat', section: 'models', name: 'OpenAI-Compatible', parentId: null, createdAt: ts },
    // Global Assertions
    { id: 'fld-assert-format', section: 'assertions', name: 'Formatting & Schema', parentId: null, createdAt: ts },
    { id: 'fld-assert-perf', section: 'assertions', name: 'Performance & Cost', parentId: null, createdAt: ts },
    { id: 'fld-assert-quality', section: 'assertions', name: 'Quality & Safety', parentId: null, createdAt: ts },
  ];
}

function guessSuiteMeta(suite: EvaluationSuite): {
  folderId: string;
  tags: string[];
  promptFolder: string;
  testFolder: string;
} {
  const hay = `${suite.name} ${suite.description}`.toLowerCase();
  if (hay.includes('rag') || hay.includes('ground')) {
    return {
      folderId: 'fld-suites-prod',
      tags: ['rag', 'grounding', 'production'],
      promptFolder: 'fld-prompts-rag',
      testFolder: 'fld-tests-rag',
    };
  }
  if (hay.includes('support') || hay.includes('json') || hay.includes('triage')) {
    return {
      folderId: 'fld-suites-prod',
      tags: ['support', 'json', 'production'],
      promptFolder: 'fld-prompts-support',
      testFolder: 'fld-tests-support',
    };
  }
  return {
    folderId: 'fld-suites-exp',
    tags: ['eval'],
    promptFolder: 'fld-prompts-general',
    testFolder: 'fld-tests-edge',
  };
}

function guessAssertionFolder(type: AssertionConfig['type']): string {
  if (type === 'is-json' || type === 'regex' || type === 'equals') return 'fld-assert-format';
  if (type === 'latency' || type === 'cost') return 'fld-assert-perf';
  return 'fld-assert-quality';
}

export function assignDefaultProviderFolderAndTags(provider: ProviderConfig): ProviderConfig {
  if (provider.folderId !== undefined && provider.tags !== undefined) return provider;
  let folderId = provider.folderId;
  if (folderId === undefined) {
    if (provider.kind === 'openai-compatible') {
      folderId = 'fld-models-compat';
    } else if (!provider.modality || provider.modality === 'text') {
      folderId = 'fld-models-gemini-text';
    } else {
      folderId = 'fld-models-gemini-multi';
    }
  }
  const tags =
    provider.tags ??
    Array.from(
      new Set(
        [
          provider.kind === 'gemini' ? 'gemini' : 'openai-compat',
          provider.modality || 'text',
          provider.tier === 'paid' ? 'paid' : 'standard',
          provider.modelId.includes('lite') ? 'fast' : '',
          provider.modelId.includes('pro') || provider.modelId.includes('carbon') || provider.modelId.includes('argon')
            ? 'reasoning'
            : '',
        ].filter(Boolean)
      )
    );

  return {
    ...provider,
    folderId,
    tags,
    updatedAt: provider.updatedAt || nowIso(),
  };
}

export function bootstrapRepositoryAndSuites(
  initialSuites: EvaluationSuite[],
  initialProviders: ProviderConfig[]
): {
  repository: RepositoryState;
  suites: EvaluationSuite[];
  providers: ProviderConfig[];
} {
  let storedRepo: RepositoryState | null = null;
  try {
    const raw = localStorage.getItem(REPO_KEY);
    if (raw) storedRepo = JSON.parse(raw) as RepositoryState;
  } catch {
    storedRepo = null;
  }

  const hydratedProviders = initialProviders.map(assignDefaultProviderFolderAndTags);

  if (storedRepo && Array.isArray(storedRepo.folders)) {
    // Ensure every suite has link arrays initialized cleanly
    const normalizedSuites = initialSuites.map((s) => ensureSuiteLinks(s, storedRepo!));
    return {
      repository: storedRepo,
      suites: normalizedSuites,
      providers: hydratedProviders,
    };
  }

  // First-time non-destructive migration from legacy suites + presets into normalized Repository
  const ts = nowIso();
  const folders = createStarterFolders();
  const promptMap = new Map<string, PromptTemplate>();
  const testMap = new Map<string, TestCase>();
  const assertionMap = new Map<string, GlobalAssertionItem>();

  // Seed starter global assertions from ASSERTION_PRESETS
  ASSERTION_PRESETS.forEach((preset, idx) => {
    const id = `ga-preset-${idx + 1}`;
    assertionMap.set(id, {
      id,
      name: preset.label,
      description: preset.description,
      assertion: { ...preset.assertion, id },
      folderId: guessAssertionFolder(preset.assertion.type),
      tags: [preset.assertion.type, 'preset'],
      updatedAt: ts,
    });
  });

  const migratedSuites: EvaluationSuite[] = initialSuites.map((suite) => {
    const meta = guessSuiteMeta(suite);
    const promptIds: string[] = [];
    const testCaseIds: string[] = [];
    const globalAssertionIds: string[] = [];

    for (const p of suite.prompts || []) {
      const pid = p.id;
      if (!promptMap.has(pid)) {
        promptMap.set(pid, {
          ...p,
          folderId: p.folderId ?? meta.promptFolder,
          tags: p.tags ?? meta.tags.slice(0, 2),
          updatedAt: p.updatedAt || ts,
        });
      }
      promptIds.push(pid);
    }

    for (const t of suite.tests || []) {
      const tid = t.id;
      if (!testMap.has(tid)) {
        const autoTags = [...meta.tags.slice(0, 2)];
        if (t.assert?.some((a) => a.type === 'is-json')) autoTags.push('json');
        if (t.assert?.some((a) => a.type === 'llm-rubric' || a.type === 'factuality')) {
          autoTags.push('llm-judge');
        }
        testMap.set(tid, {
          ...t,
          folderId: t.folderId ?? meta.testFolder,
          tags: t.tags ?? Array.from(new Set(autoTags)),
          updatedAt: t.updatedAt || ts,
        });
      }
      testCaseIds.push(tid);
    }

    for (const a of suite.defaultTest?.assert || []) {
      // Match existing preset if identical type + value + threshold
      const existingPreset = Array.from(assertionMap.values()).find(
        (ga) =>
          ga.assertion.type === a.type &&
          (ga.assertion.value ?? '') === (a.value ?? '') &&
          ga.assertion.threshold === a.threshold
      );
      if (existingPreset) {
        if (!globalAssertionIds.includes(existingPreset.id)) {
          globalAssertionIds.push(existingPreset.id);
        }
      } else {
        const gid = a.id.startsWith('ga-') ? a.id : `ga-${a.id}`;
        if (!assertionMap.has(gid)) {
          assertionMap.set(gid, {
            id: gid,
            name: `${a.type}${a.threshold ? ` <= ${a.threshold}` : a.value ? `: ${a.value.slice(0, 28)}` : ''}`,
            description: `Migrated from ${suite.name}`,
            assertion: { ...a, id: gid },
            folderId: guessAssertionFolder(a.type),
            tags: [a.type, meta.tags[0] || 'eval'],
            updatedAt: ts,
          });
        }
        globalAssertionIds.push(gid);
      }
    }

    return {
      ...suite,
      folderId: suite.folderId ?? meta.folderId,
      tags: suite.tags ?? meta.tags,
      promptIds,
      testCaseIds,
      globalAssertionIds,
      localPrompts: suite.localPrompts ?? [],
      localTests: suite.localTests ?? [],
      localAssertions: suite.localAssertions ?? [],
    };
  });

  const repository: RepositoryState = {
    folders,
    prompts: Array.from(promptMap.values()),
    testCases: Array.from(testMap.values()),
    globalAssertions: Array.from(assertionMap.values()),
  };

  saveRepositoryState(repository);

  return {
    repository,
    suites: migratedSuites,
    providers: hydratedProviders,
  };
}

function ensureSuiteLinks(suite: EvaluationSuite, repo: RepositoryState): EvaluationSuite {
  const hasLinks =
    Array.isArray(suite.promptIds) ||
    Array.isArray(suite.testCaseIds) ||
    Array.isArray(suite.globalAssertionIds);
  if (hasLinks) {
    return {
      ...suite,
      promptIds: suite.promptIds ?? [],
      testCaseIds: suite.testCaseIds ?? [],
      globalAssertionIds: suite.globalAssertionIds ?? [],
      localPrompts: suite.localPrompts ?? [],
      localTests: suite.localTests ?? [],
      localAssertions: suite.localAssertions ?? [],
      tags: suite.tags ?? [],
      folderId: suite.folderId ?? null,
    };
  }

  // Fallback for any newly created legacy-shaped suite
  const promptIds: string[] = [];
  const localPrompts: PromptTemplate[] = [];
  for (const p of suite.prompts || []) {
    if (repo.prompts.some((rp) => rp.id === p.id)) promptIds.push(p.id);
    else localPrompts.push(p);
  }

  const testCaseIds: string[] = [];
  const localTests: TestCase[] = [];
  for (const t of suite.tests || []) {
    if (repo.testCases.some((rt) => rt.id === t.id)) testCaseIds.push(t.id);
    else localTests.push(t);
  }

  const globalAssertionIds: string[] = [];
  const localAssertions: AssertionConfig[] = [];
  for (const a of suite.defaultTest?.assert || []) {
    if (repo.globalAssertions.some((ga) => ga.id === a.id || ga.assertion.id === a.id)) {
      const match = repo.globalAssertions.find((ga) => ga.id === a.id || ga.assertion.id === a.id);
      if (match) globalAssertionIds.push(match.id);
    } else {
      localAssertions.push(a);
    }
  }

  return {
    ...suite,
    folderId: suite.folderId ?? null,
    tags: suite.tags ?? [],
    promptIds,
    testCaseIds,
    globalAssertionIds,
    localPrompts,
    localTests,
    localAssertions,
  };
}

export function saveRepositoryState(repo: RepositoryState): void {
  try {
    localStorage.setItem(REPO_KEY, JSON.stringify(repo));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/**
 * Resolves a suite's live Repository links + local quick-adds into the complete EvaluationSuite shape
 * expected by EvalMatrixView, ConfigYamlView, RedTeamView, CopilotDrawer, and the SSE runner.
 */
export function resolveSuite(suite: EvaluationSuite, repo: RepositoryState): EvaluationSuite {
  const promptById = new Map(repo.prompts.map((p) => [p.id, p]));
  const testById = new Map(repo.testCases.map((t) => [t.id, t]));
  const gaById = new Map(repo.globalAssertions.map((g) => [g.id, g]));

  const hasLinks =
    Array.isArray(suite.promptIds) ||
    Array.isArray(suite.testCaseIds) ||
    Array.isArray(suite.globalAssertionIds);

  if (!hasLinks) return suite;

  const linkedPrompts = (suite.promptIds || [])
    .map((id) => promptById.get(id))
    .filter((p): p is PromptTemplate => Boolean(p));
  const prompts = [...linkedPrompts, ...(suite.localPrompts || [])];

  const linkedTests = (suite.testCaseIds || [])
    .map((id) => testById.get(id))
    .filter((t): t is TestCase => Boolean(t));
  const tests = [...linkedTests, ...(suite.localTests || [])];

  const linkedAssertions = (suite.globalAssertionIds || [])
    .map((id) => gaById.get(id)?.assertion)
    .filter((a): a is AssertionConfig => Boolean(a));
  const defaultAsserts = [...linkedAssertions, ...(suite.localAssertions || [])];

  return {
    ...suite,
    prompts,
    tests,
    defaultTest: { assert: defaultAsserts },
  };
}

/**
 * Synchronizes edits made through legacy suite-scoped editors (EvalMatrixView, ConfigYamlView,
 * CopilotDrawer, CellInspector) back into the normalized Repository + Suite links.
 */
export function applyResolvedSuiteUpdate(
  rawSuite: EvaluationSuite,
  nextResolved: EvaluationSuite,
  repo: RepositoryState
): { nextSuite: EvaluationSuite; nextRepo: RepositoryState } {
  const repoPromptIds = new Set(repo.prompts.map((p) => p.id));
  const repoTestIds = new Set(repo.testCases.map((t) => t.id));
  const repoGaIds = new Set(repo.globalAssertions.map((g) => g.id));

  let nextPromptsRepo = [...repo.prompts];
  const nextPromptIds: string[] = [];
  const nextLocalPrompts: PromptTemplate[] = [];

  for (const p of nextResolved.prompts) {
    if (repoPromptIds.has(p.id)) {
      nextPromptIds.push(p.id);
      nextPromptsRepo = nextPromptsRepo.map((rp) =>
        rp.id === p.id ? { ...rp, ...p, updatedAt: nowIso() } : rp
      );
    } else {
      nextLocalPrompts.push(p);
    }
  }

  let nextTestsRepo = [...repo.testCases];
  const nextTestIds: string[] = [];
  const nextLocalTests: TestCase[] = [];

  for (const t of nextResolved.tests) {
    if (repoTestIds.has(t.id)) {
      nextTestIds.push(t.id);
      nextTestsRepo = nextTestsRepo.map((rt) =>
        rt.id === t.id ? { ...rt, ...t, updatedAt: nowIso() } : rt
      );
    } else {
      nextLocalTests.push(t);
    }
  }

  let nextGaRepo = [...repo.globalAssertions];
  const nextGaIds: string[] = [];
  const nextLocalAssertions: AssertionConfig[] = [];

  for (const a of nextResolved.defaultTest?.assert || []) {
    if (repoGaIds.has(a.id)) {
      nextGaIds.push(a.id);
      nextGaRepo = nextGaRepo.map((ga) =>
        ga.id === a.id ? { ...ga, assertion: { ...a }, updatedAt: nowIso() } : ga
      );
    } else {
      nextLocalAssertions.push(a);
    }
  }

  const nextSuite: EvaluationSuite = {
    ...rawSuite,
    ...nextResolved,
    promptIds: nextPromptIds,
    localPrompts: nextLocalPrompts,
    testCaseIds: nextTestIds,
    localTests: nextLocalTests,
    globalAssertionIds: nextGaIds,
    localAssertions: nextLocalAssertions,
    updatedAt: nowIso(),
  };

  return {
    nextSuite,
    nextRepo: {
      ...repo,
      prompts: nextPromptsRepo,
      testCases: nextTestsRepo,
      globalAssertions: nextGaRepo,
    },
  };
}

// Folder tree utilities
export function getDescendantFolderIds(folders: RepoFolder[], rootId: string): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

export function getFolderPath(folders: RepoFolder[], folderId?: string | null): string {
  if (!folderId) return 'Unfiled';
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  let curr = byId.get(folderId);
  let guard = 0;
  while (curr && guard < 10) {
    parts.unshift(curr.name);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
    guard += 1;
  }
  return parts.length > 0 ? parts.join(' / ') : 'Unfiled';
}

export function collectAllTags(items: Array<{ tags?: string[] }>): string[] {
  const set = new Set<string>();
  for (const item of items) {
    for (const t of item.tags || []) {
      const clean = t.trim().toLowerCase();
      if (clean) set.add(clean);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function getSuiteUsageCount(
  suites: EvaluationSuite[],
  section: Exclude<RepoSection, 'suites'>,
  itemId: string
): number {
  let count = 0;
  for (const s of suites) {
    if (section === 'prompts' && s.promptIds?.includes(itemId)) count += 1;
    else if (section === 'tests' && s.testCaseIds?.includes(itemId)) count += 1;
    else if (section === 'models' && s.providerIds?.includes(itemId)) count += 1;
    else if (section === 'assertions' && s.globalAssertionIds?.includes(itemId)) count += 1;
  }
  return count;
}

export interface CellConsistencyStats {
  passed: number;
  failed: number;
  error: number;
  total: number;
  passRate: number; // 0..100
}

export function computeCellConsistency(
  batchRuns: EvalRun[],
  cellId: string
): CellConsistencyStats | null {
  if (batchRuns.length === 0) return null;
  let passed = 0;
  let failed = 0;
  let error = 0;
  let total = 0;
  for (const run of batchRuns) {
    const cell = run.results[cellId];
    if (!cell) continue;
    if (cell.status === 'passed') {
      passed += 1;
      total += 1;
    } else if (cell.status === 'failed') {
      failed += 1;
      total += 1;
    } else if (cell.status === 'error') {
      error += 1;
      total += 1;
    }
  }
  if (total === 0) return null;
  return {
    passed,
    failed,
    error,
    total,
    passRate: (passed / total) * 100,
  };
}
