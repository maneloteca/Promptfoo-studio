import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileText,
  FlaskConical,
  Folder,
  FolderKanban,
  GitBranch,
  Library,
  Link2,
  Loader2,
  Pencil,
  Play,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AssertionConfig,
  AssertionType,
  CellResult,
  DashboardTab,
  EvalRun,
  EvaluationSuite,
  GeminiThinkingLevel,
  GlobalAssertionItem,
  PromptTemplate,
  ProviderConfig,
  RepositoryState,
  TestCase,
  WorkspaceView,
} from '../types/promptfoo';
import {
  collectAllTags,
  computeCellConsistency,
  getFolderPath,
  getSuiteUsageCount,
} from '../lib/repository';
import { extractVariables } from '../lib/yaml';
import { InlineTags, TagInput } from './TagInput';
import { type PickerKind, RepositoryPickerModal } from './RepositoryPickerModal';

interface DashboardViewProps {
  activeTab: DashboardTab;
  onChangeTab: (tab: DashboardTab) => void;
  repository: RepositoryState;
  suites: EvaluationSuite[];
  activeSuite: EvaluationSuite; // Resolved suite
  rawActiveSuite: EvaluationSuite; // Raw suite with links + local items
  providers: ProviderConfig[];
  runs: EvalRun[];
  liveResults: Record<string, CellResult>;
  batchRuns: EvalRun[];
  activeBatchIndex: number;
  onSelectBatchIndex: (index: number) => void;
  isRunning: boolean;
  runProgressText?: string;
  noCache: boolean;
  onToggleNoCache: () => void;
  maxConcurrency: number;
  onChangeConcurrency: (n: number) => void;
  repeatRuns: number;
  onChangeRepeatRuns: (n: number) => void;
  // Actions
  onSelectSuite: (id: string) => void;
  onCreateSuite: () => void;
  onUpdateRawSuite: (updater: (suite: EvaluationSuite) => EvaluationSuite) => void;
  onUpdateProvider: (provider: ProviderConfig) => void;
  onAddProvider: (provider: ProviderConfig) => void;
  onCreateRepoPrompt: (prompt: PromptTemplate) => void;
  onUpdateRepoPrompt: (prompt: PromptTemplate) => void;
  onCreateRepoTest: (test: TestCase) => void;
  onUpdateRepoTest: (test: TestCase) => void;
  onCreateRepoAssertion: (item: GlobalAssertionItem) => void;
  onUpdateRepoAssertion: (item: GlobalAssertionItem) => void;
  onPromoteLocalPrompt: (prompt: PromptTemplate, folderId: string | null) => void;
  onPromoteLocalTest: (test: TestCase, folderId: string | null) => void;
  onPromoteLocalAssertion: (assertion: AssertionConfig, name: string, folderId: string | null) => void;
  onForkLinkedPrompt: (prompt: PromptTemplate) => void;
  onForkLinkedTest: (test: TestCase) => void;
  onRunSuite: (opts?: { testIds?: string[]; repeatCount?: number }) => void;
  onStopRun: () => void;
  onInspectCell: (cell: CellResult) => void;
  onOpenTestGenerator: () => void;
  onNavigate: (view: WorkspaceView) => void;
  onNotify: (msg: string) => void;
}

const RUN_COUNTS = [1, 2, 3, 5, 10];
const THINKING_LEVELS: GeminiThinkingLevel[] = [
  'DEFAULT',
  'LOW',
  'MEDIUM',
  'HIGH',
  'XHIGH',
  'MINIMAL',
];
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

function supportsThinking(p: ProviderConfig): boolean {
  if (p.modality && p.modality !== 'text') return false;
  const id = p.modelId.toLowerCase();
  return id.startsWith('gemini-3') || id.startsWith('gemini-4');
}

export function DashboardView({
  activeTab,
  onChangeTab,
  repository,
  suites,
  activeSuite,
  rawActiveSuite,
  providers,
  runs,
  liveResults,
  batchRuns,
  activeBatchIndex,
  onSelectBatchIndex,
  isRunning,
  runProgressText,
  noCache,
  onToggleNoCache,
  maxConcurrency,
  onChangeConcurrency,
  repeatRuns,
  onChangeRepeatRuns,
  onSelectSuite,
  onCreateSuite,
  onUpdateRawSuite,
  onUpdateProvider,
  onAddProvider,
  onCreateRepoPrompt,
  onUpdateRepoPrompt,
  onCreateRepoTest,
  onUpdateRepoTest,
  onCreateRepoAssertion,
  onUpdateRepoAssertion,
  onPromoteLocalPrompt,
  onPromoteLocalTest,
  onPromoteLocalAssertion,
  onForkLinkedPrompt,
  onForkLinkedTest,
  onRunSuite,
  onStopRun,
  onInspectCell,
  onOpenTestGenerator,
  onNavigate,
  onNotify,
}: DashboardViewProps) {
  return (
    <div className="min-h-[calc(100vh-48px)] flex flex-col bg-white dark:bg-[#09090B]">
      {/* Flush 2-Tab Dashboard Ribbon */}
      <div className="px-6 border-b border-zinc-200 dark:border-zinc-800/80 bg-[#FAFAFA]/70 dark:bg-[#111113]/70 flex items-center justify-between gap-4">
        <div className="flex items-center gap-1" role="tablist" aria-label="Dashboard tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            onClick={() => onChangeTab('overview')}
            className={`relative h-10 px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'overview'
                ? 'text-zinc-950 dark:text-zinc-50'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Overview
            {activeTab === 'overview' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-zinc-950 dark:bg-zinc-100" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'design'}
            onClick={() => onChangeTab('design')}
            className={`relative h-10 px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'design'
                ? 'text-zinc-950 dark:text-zinc-50'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Design &amp; Run
            {activeTab === 'design' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-zinc-950 dark:bg-zinc-100" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          {activeTab === 'overview' ? (
            <button
              type="button"
              onClick={() => onChangeTab('design')}
              className="h-7 px-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Design &amp; Run</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('matrix')}
              className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1 whitespace-nowrap"
            >
              <span>Full Eval Matrix</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {activeTab === 'overview' ? (
        <DashboardOverviewTab
          repository={repository}
          suites={suites}
          providers={providers}
          runs={runs}
          onCreateSuite={() => {
            onCreateSuite();
            onChangeTab('design');
          }}
          onOpenSuiteInDesign={(id) => {
            onSelectSuite(id);
            onChangeTab('design');
          }}
          onOpenSuiteInMatrix={(id) => {
            onSelectSuite(id);
            onNavigate('matrix');
          }}
          onNavigate={onNavigate}
        />
      ) : (
        <DashboardDesignAndRunTab
          repository={repository}
          suites={suites}
          activeSuite={activeSuite}
          rawActiveSuite={rawActiveSuite}
          providers={providers}
          liveResults={liveResults}
          batchRuns={batchRuns}
          activeBatchIndex={activeBatchIndex}
          onSelectBatchIndex={onSelectBatchIndex}
          isRunning={isRunning}
          runProgressText={runProgressText}
          noCache={noCache}
          onToggleNoCache={onToggleNoCache}
          maxConcurrency={maxConcurrency}
          onChangeConcurrency={onChangeConcurrency}
          repeatRuns={repeatRuns}
          onChangeRepeatRuns={onChangeRepeatRuns}
          onSelectSuite={onSelectSuite}
          onCreateSuite={onCreateSuite}
          onUpdateRawSuite={onUpdateRawSuite}
          onUpdateProvider={onUpdateProvider}
          onAddProvider={onAddProvider}
          onCreateRepoPrompt={onCreateRepoPrompt}
          onUpdateRepoPrompt={onUpdateRepoPrompt}
          onCreateRepoTest={onCreateRepoTest}
          onUpdateRepoTest={onUpdateRepoTest}
          onCreateRepoAssertion={onCreateRepoAssertion}
          onUpdateRepoAssertion={onUpdateRepoAssertion}
          onPromoteLocalPrompt={onPromoteLocalPrompt}
          onPromoteLocalTest={onPromoteLocalTest}
          onPromoteLocalAssertion={onPromoteLocalAssertion}
          onForkLinkedPrompt={onForkLinkedPrompt}
          onForkLinkedTest={onForkLinkedTest}
          onRunSuite={onRunSuite}
          onStopRun={onStopRun}
          onInspectCell={onInspectCell}
          onOpenTestGenerator={onOpenTestGenerator}
          onNavigateMatrix={() => onNavigate('matrix')}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

/* ======================== TAB 1: OVERVIEW ======================== */
function DashboardOverviewTab({
  repository,
  suites,
  providers,
  runs,
  onCreateSuite,
  onOpenSuiteInDesign,
  onOpenSuiteInMatrix,
  onNavigate,
}: {
  repository: RepositoryState;
  suites: EvaluationSuite[];
  providers: ProviderConfig[];
  runs: EvalRun[];
  onCreateSuite: () => void;
  onOpenSuiteInDesign: (id: string) => void;
  onOpenSuiteInMatrix: (id: string) => void;
  onNavigate: (view: WorkspaceView) => void;
}) {
  const evalRuns = useMemo(() => runs.filter((r) => r.type === 'eval'), [runs]);

  const analyticsSnapshot = useMemo(() => {
    const totalRuns = runs.length;
    const avgPass =
      evalRuns.length > 0
        ? evalRuns.reduce((s, r) => s + r.summary.passRate, 0) / evalRuns.length
        : null;
    const avgLatency =
      evalRuns.length > 0
        ? evalRuns.reduce((s, r) => s + r.summary.avgLatencyMs, 0) / evalRuns.length
        : 0;
    const totalTokens = runs.reduce((s, r) => s + r.summary.totalTokens, 0);
    const totalCost = runs.reduce((s, r) => s + r.summary.totalCostUsd, 0);

    // Per-model pass rate across latest 10 eval runs
    const byModel = new Map<
      string,
      { label: string; passed: number; total: number; latencySum: number }
    >();
    for (const run of evalRuns.slice(0, 10)) {
      for (const cell of Object.values(run.results)) {
        if (cell.status !== 'passed' && cell.status !== 'failed' && cell.status !== 'error') continue;
        const curr = byModel.get(cell.providerId) || {
          label: cell.providerLabel,
          passed: 0,
          total: 0,
          latencySum: 0,
        };
        curr.total += 1;
        if (cell.status === 'passed') curr.passed += 1;
        curr.latencySum += cell.latencyMs || 0;
        byModel.set(cell.providerId, curr);
      }
    }

    const modelRows = Array.from(byModel.values())
      .map((m) => ({
        label: m.label,
        passRate: m.total > 0 ? (m.passed / m.total) * 100 : 0,
        avgLatency: m.total > 0 ? m.latencySum / m.total : 0,
        samples: m.total,
      }))
      .sort((a, b) => b.passRate - a.passRate)
      .slice(0, 5);

    return { totalRuns, avgPass, avgLatency, totalTokens, totalCost, modelRows };
  }, [runs, evalRuns]);

  const repoBlocks: Array<{
    view: WorkspaceView;
    label: string;
    count: number;
    foldersCount: number;
    icon: typeof FolderKanban;
    accent: string;
  }> = [
    {
      view: 'repo-suites',
      label: 'Evaluation Suites',
      count: suites.length,
      foldersCount: repository.folders.filter((f) => f.section === 'suites').length,
      icon: FolderKanban,
      accent: 'text-blue-600 dark:text-blue-400',
    },
    {
      view: 'repo-tests',
      label: 'Test Cases',
      count: repository.testCases.length,
      foldersCount: repository.folders.filter((f) => f.section === 'tests').length,
      icon: FlaskConical,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      view: 'repo-prompts',
      label: 'Prompts',
      count: repository.prompts.length,
      foldersCount: repository.folders.filter((f) => f.section === 'prompts').length,
      icon: FileText,
      accent: 'text-amber-600 dark:text-amber-400',
    },
    {
      view: 'repo-models',
      label: 'Models',
      count: providers.length,
      foldersCount: repository.folders.filter((f) => f.section === 'models').length,
      icon: Cpu,
      accent: 'text-cyan-600 dark:text-cyan-400',
    },
    {
      view: 'repo-assertions',
      label: 'Global Assertions',
      count: repository.globalAssertions.length,
      foldersCount: repository.folders.filter((f) => f.section === 'assertions').length,
      icon: ShieldCheck,
      accent: 'text-violet-600 dark:text-violet-400',
    },
  ];

  return (
    <div className="p-6 space-y-6 max-w-[1520px] w-full mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-lg tracking-tight text-zinc-950 dark:text-zinc-50">
            Workspace Overview
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Repository building blocks, recent evaluation runs, and model performance snapshot
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCreateSuite}
            className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:bg-zinc-50 dark:hover:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Evaluation Suite</span>
          </button>
        </div>
      </div>

      {/* 1. Repository Overview Strip */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Repository</h2>
          <button
            type="button"
            onClick={() => onNavigate('repo-suites')}
            className="text-xs text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1"
          >
            <span>Browse Repository</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] divide-y md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
          {repoBlocks.map((block) => {
            const Icon = block.icon;
            return (
              <button
                key={block.view}
                type="button"
                onClick={() => onNavigate(block.view)}
                className="p-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className={`w-4 h-4 ${block.accent}`} />
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-700 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 transition-colors" />
                </div>
                <div className="mt-3 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  {block.count}
                </div>
                <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mt-0.5">
                  {block.label}
                </div>
                <div className="text-[11px] text-zinc-400 dark:text-zinc-500 font-mono tabular-nums mt-0.5">
                  {block.foldersCount} {block.foldersCount === 1 ? 'folder' : 'folders'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Runs & Results + Analytics Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Runs & Results */}
        <section className="lg:col-span-7 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                Runs &amp; Results
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Latest evaluation and red-team executions across your suites
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1 whitespace-nowrap"
            >
              <span>History &amp; Diff</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {runs.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                No evaluation runs recorded yet. Open Design &amp; Run to assemble a suite and run
                your first benchmark.
              </p>
              {suites[0] && (
                <button
                  type="button"
                  onClick={() => onOpenSuiteInDesign(suites[0].id)}
                  className="h-8 px-3.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Open {suites[0].name} in Design &amp; Run</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] text-[11px] text-zinc-500 dark:text-zinc-400">
                    <th className="px-4 py-2 font-medium">Suite</th>
                    <th className="px-3 py-2 font-medium text-right">Pass Rate</th>
                    <th className="px-3 py-2 font-medium text-right">Latency</th>
                    <th className="px-3 py-2 font-medium text-right">Cost</th>
                    <th className="px-4 py-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {runs.slice(0, 7).map((run) => {
                    const rate = run.summary.passRate;
                    const rateTone =
                      rate >= 80
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : rate >= 50
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400';
                    return (
                      <tr
                        key={run.id}
                        className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-zinc-950 dark:text-zinc-100 truncate max-w-[220px]">
                            {run.suiteName}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                            {run.type === 'redteam' ? 'Red Team' : 'Eval'}
                            {run.totalRuns && run.totalRuns > 1
                              ? ` · Run ${run.runIndex}/${run.totalRuns}`
                              : ''}
                            {' · '}
                            {new Date(run.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${rateTone}`}>
                          {rate.toFixed(0)}%
                          <span className="text-[10px] font-normal text-zinc-400 ml-1">
                            ({run.summary.passedCells}/{run.summary.totalCells})
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                          {Math.round(run.summary.avgLatencyMs)}ms
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                          ${run.summary.totalCostUsd.toFixed(4)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenSuiteInMatrix(run.suiteId)}
                            className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-50 mr-2.5"
                          >
                            Matrix
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenSuiteInDesign(run.suiteId)}
                            className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            Design
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Analytics Snapshot */}
        <section className="lg:col-span-5 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <div>
                <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                  Analytics Snapshot
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Aggregate accuracy, latency, and token consumption
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1 whitespace-nowrap"
            >
              <span>Full Analytics</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-2 divide-x divide-y divide-zinc-200 dark:divide-zinc-800 border-b border-zinc-200 dark:border-zinc-800">
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Avg Pass Rate</div>
              <div
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  analyticsSnapshot.avgPass === null
                    ? 'text-zinc-400'
                    : analyticsSnapshot.avgPass >= 80
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : analyticsSnapshot.avgPass >= 50
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {analyticsSnapshot.avgPass !== null ? `${analyticsSnapshot.avgPass.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Avg Latency</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-100 mt-0.5">
                {analyticsSnapshot.avgLatency > 0
                  ? `${Math.round(analyticsSnapshot.avgLatency)}ms`
                  : '—'}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Total Tokens</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-100 mt-0.5">
                {analyticsSnapshot.totalTokens.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Est. Total Cost</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-100 mt-0.5">
                ${analyticsSnapshot.totalCost.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Model Pass Rate (Recent Runs)
            </div>
            {analyticsSnapshot.modelRows.length === 0 ? (
              <div className="text-xs text-zinc-400 dark:text-zinc-500 py-3">
                Run an evaluation to compare model pass rates here.
              </div>
            ) : (
              <div className="space-y-2.5">
                {analyticsSnapshot.modelRows.map((m) => {
                  const barColor =
                    m.passRate >= 80
                      ? 'bg-emerald-500'
                      : m.passRate >= 50
                        ? 'bg-amber-500'
                        : 'bg-rose-500';
                  return (
                    <div key={m.label} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                          {m.label}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                          {m.passRate.toFixed(0)}% · {Math.round(m.avgLatency)}ms
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.max(4, Math.min(100, m.passRate))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ======================== TAB 2: DESIGN & RUN ======================== */
function DashboardDesignAndRunTab({
  repository,
  suites,
  activeSuite,
  rawActiveSuite,
  providers,
  liveResults,
  batchRuns,
  activeBatchIndex,
  onSelectBatchIndex,
  isRunning,
  runProgressText,
  noCache,
  onToggleNoCache,
  maxConcurrency,
  onChangeConcurrency,
  repeatRuns,
  onChangeRepeatRuns,
  onSelectSuite,
  onCreateSuite,
  onUpdateRawSuite,
  onUpdateProvider,
  onAddProvider,
  onCreateRepoPrompt,
  onUpdateRepoPrompt,
  onCreateRepoTest,
  onUpdateRepoTest,
  onCreateRepoAssertion,
  onPromoteLocalPrompt,
  onPromoteLocalTest,
  onPromoteLocalAssertion,
  onForkLinkedPrompt,
  onForkLinkedTest,
  onRunSuite,
  onStopRun,
  onInspectCell,
  onOpenTestGenerator,
  onNavigateMatrix,
  onNotify,
}: Omit<DashboardViewProps, 'activeTab' | 'onChangeTab' | 'runs' | 'onNavigate'> & {
  onNavigateMatrix: () => void;
}) {
  const [pickerKind, setPickerKind] = useState<PickerKind | null>(null);

  // Quick-Add toggles
  const [showQuickModel, setShowQuickModel] = useState(false);
  const [quickModelId, setQuickModelId] = useState('');
  const [quickModelLabel, setQuickModelLabel] = useState('');
  const [quickModelKind, setQuickModelKind] = useState<'gemini' | 'openai-compatible'>('gemini');
  const [quickModelUrl, setQuickModelUrl] = useState('https://openrouter.ai/api/v1');
  const [quickModelEnvar, setQuickModelEnvar] = useState('OPENROUTER_API_KEY');

  const [showQuickAssertion, setShowQuickAssertion] = useState(false);
  const [quickAssertName, setQuickAssertName] = useState('');
  const [quickAssertType, setQuickAssertType] = useState<AssertionType>('icontains');
  const [quickAssertValue, setQuickAssertValue] = useState('');
  const [quickAssertThreshold, setQuickAssertThreshold] = useState('5000');
  const [quickAssertSaveRepo, setQuickAssertSaveRepo] = useState(true);

  const [showQuickPrompt, setShowQuickPrompt] = useState(false);
  const [quickPromptLabel, setQuickPromptLabel] = useState('');
  const [quickPromptSystem, setQuickPromptSystem] = useState('Be concise, accurate, and helpful.');
  const [quickPromptRaw, setQuickPromptRaw] = useState('Answer the following request:\n\n{{input}}');
  const [quickPromptSaveRepo, setQuickPromptSaveRepo] = useState(true);

  const [showQuickTest, setShowQuickTest] = useState(false);
  const [quickTestDesc, setQuickTestDesc] = useState('');
  const [quickTestInput, setQuickTestInput] = useState('');
  const [quickTestAssertType, setQuickTestAssertType] = useState<AssertionType>('icontains');
  const [quickTestAssertVal, setQuickTestAssertVal] = useState('');
  const [quickTestSaveRepo, setQuickTestSaveRepo] = useState(true);

  // Inline edit state
  const [expandedPromptId, setExpandedPromptId] = useState<string | null>(null);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testSearch, setTestSearch] = useState('');
  const [testTagFilter, setTestTagFilter] = useState<string[]>([]);

  const activeModels = useMemo(
    () =>
      activeSuite.providerIds
        .map((id) => providers.find((p) => p.id === id))
        .filter((p): p is ProviderConfig => Boolean(p)),
    [activeSuite.providerIds, providers]
  );

  const suiteFolders = useMemo(
    () => repository.folders.filter((f) => f.section === 'suites'),
    [repository.folders]
  );

  const testTags = useMemo(() => collectAllTags(activeSuite.tests), [activeSuite.tests]);

  const visibleTests = useMemo(() => {
    const q = testSearch.trim().toLowerCase();
    return activeSuite.tests.filter((t) => {
      if (testTagFilter.length > 0) {
        const lower = (t.tags || []).map((x) => x.toLowerCase());
        if (!testTagFilter.every((x) => lower.includes(x))) return false;
      }
      if (q) {
        const hay = `${t.description || ''} ${Object.values(t.vars || {}).join(' ')} ${(t.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeSuite.tests, testSearch, testTagFilter]);

  // Displayed results map: when viewing a specific iteration in a multi-run batch, show that pass's results (unless actively streaming)
  const displayedResults = useMemo(() => {
    if (!isRunning && batchRuns.length > 1 && batchRuns[activeBatchIndex]) {
      return batchRuns[activeBatchIndex].results;
    }
    return liveResults;
  }, [isRunning, batchRuns, activeBatchIndex, liveResults]);

  const liveSummary = useMemo(() => {
    const cells = Object.values(displayedResults);
    if (cells.length === 0) return null;
    const passed = cells.filter((c) => c.status === 'passed').length;
    const failed = cells.filter((c) => c.status === 'failed').length;
    const error = cells.filter((c) => c.status === 'error').length;
    const streaming = cells.filter((c) => c.status === 'streaming' || c.status === 'queued').length;
    const completed = passed + failed + error;
    const passRate = completed > 0 ? (passed / completed) * 100 : 0;

    // Multi-run batch consistency across all runs in batch
    let batchPassRate: number | null = null;
    if (batchRuns.length > 1) {
      let bPassed = 0;
      let bTotal = 0;
      for (const r of batchRuns) {
        bPassed += r.summary.passedCells;
        bTotal += r.summary.passedCells + r.summary.failedCells + r.summary.errorCells;
      }
      if (bTotal > 0) batchPassRate = (bPassed / bTotal) * 100;
    }

    return { total: cells.length, passed, failed, error, streaming, passRate, batchPassRate };
  }, [displayedResults, batchRuns]);

  const handleQuickAddModel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedId = quickModelId.trim().replace(/^models\//, '');
    if (!cleanedId) return;
    const created: ProviderConfig =
      quickModelKind === 'gemini'
        ? {
            id: `google:${cleanedId}`,
            label: quickModelLabel.trim() || cleanedId,
            kind: 'gemini',
            modelId: cleanedId,
            modality: 'text',
            evalSupported: true,
            thinkingLevel: 'DEFAULT',
            pricingPer1M: { input: 0.5, output: 2.0 },
            folderId: 'fld-models-gemini-text',
            tags: ['gemini', 'quick-add'],
            updatedAt: new Date().toISOString(),
          }
        : {
            id: `openai:${cleanedId}:${Date.now().toString(36)}`,
            label: quickModelLabel.trim() || cleanedId,
            kind: 'openai-compatible',
            modelId: cleanedId,
            modality: 'text',
            evalSupported: true,
            baseUrl: quickModelUrl.trim(),
            apiKeyEnvar: quickModelEnvar.trim() || undefined,
            pricingPer1M: { input: 0.5, output: 1.5 },
            folderId: 'fld-models-compat',
            tags: ['openai-compat', 'quick-add'],
            updatedAt: new Date().toISOString(),
          };
    onAddProvider(created);
    onUpdateRawSuite((prev) => ({
      ...prev,
      providerIds: prev.providerIds.includes(created.id)
        ? prev.providerIds
        : [...prev.providerIds, created.id],
      updatedAt: new Date().toISOString(),
    }));
    setQuickModelId('');
    setQuickModelLabel('');
    setShowQuickModel(false);
    onNotify(`Added "${created.label}" to suite and Repository / Models.`);
  };

  const handleQuickAddAssertion = (e: React.FormEvent) => {
    e.preventDefault();
    const id = quickAssertSaveRepo
      ? `ga-${Date.now().toString(36)}`
      : `la-${Date.now().toString(36)}`;
    const assertion: AssertionConfig = {
      id,
      type: quickAssertType,
      ...(quickAssertType === 'latency' || quickAssertType === 'cost'
        ? { threshold: Number(quickAssertThreshold) || (quickAssertType === 'latency' ? 5000 : 0.01) }
        : quickAssertType === 'is-json'
          ? {}
          : { value: quickAssertValue.trim() }),
    };

    if (quickAssertSaveRepo) {
      const item: GlobalAssertionItem = {
        id,
        name:
          quickAssertName.trim() ||
          `${assertion.type}${assertion.threshold !== undefined ? ` <= ${assertion.threshold}` : assertion.value ? `: ${assertion.value.slice(0, 24)}` : ''}`,
        description: `Created from ${activeSuite.name}`,
        assertion,
        folderId: null,
        tags: [assertion.type],
        updatedAt: new Date().toISOString(),
      };
      onCreateRepoAssertion(item);
      onUpdateRawSuite((prev) => ({
        ...prev,
        globalAssertionIds: [...(prev.globalAssertionIds || []), id],
        updatedAt: new Date().toISOString(),
      }));
      onNotify(`Saved "${item.name}" to Repository and linked to suite.`);
    } else {
      onUpdateRawSuite((prev) => ({
        ...prev,
        localAssertions: [...(prev.localAssertions || []), assertion],
        updatedAt: new Date().toISOString(),
      }));
      onNotify(`Added suite-local assertion (${assertion.type}).`);
    }
    setQuickAssertName('');
    setQuickAssertValue('');
    setShowQuickAssertion(false);
  };

  const handleQuickAddPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPromptRaw.trim()) return;
    const id = `prompt-${Date.now().toString(36)}`;
    const prompt: PromptTemplate = {
      id,
      label: quickPromptLabel.trim() || `Prompt ${activeSuite.prompts.length + 1}`,
      systemInstruction: quickPromptSystem.trim() || undefined,
      raw: quickPromptRaw,
      folderId: null,
      tags: [],
      updatedAt: new Date().toISOString(),
    };
    if (quickPromptSaveRepo) {
      onCreateRepoPrompt(prompt);
      onUpdateRawSuite((prev) => ({
        ...prev,
        promptIds: [...(prev.promptIds || []), id],
        updatedAt: new Date().toISOString(),
      }));
      onNotify(`Saved "${prompt.label}" to Repository and linked to suite.`);
    } else {
      onUpdateRawSuite((prev) => ({
        ...prev,
        localPrompts: [...(prev.localPrompts || []), prompt],
        updatedAt: new Date().toISOString(),
      }));
      onNotify(`Added suite-local prompt "${prompt.label}".`);
    }
    setQuickPromptLabel('');
    setShowQuickPrompt(false);
  };

  const handleQuickAddTest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTestDesc.trim() && !quickTestInput.trim()) return;
    const detectedVars = extractVariables(
      activeSuite.prompts.map((p) => `${p.systemInstruction || ''}\n${p.raw}`).join('\n')
    );
    const primaryVar = detectedVars[0] || 'input';
    const vars: Record<string, string> = { [primaryVar]: quickTestInput };
    for (const v of detectedVars.slice(1)) {
      if (!(v in vars)) vars[v] = '';
    }

    const assert: AssertionConfig[] =
      quickTestAssertType === 'is-json' || quickTestAssertVal.trim()
        ? [
            {
              id: `a-${Date.now().toString(36)}`,
              type: quickTestAssertType,
              ...(quickTestAssertType === 'is-json'
                ? {}
                : quickTestAssertType === 'latency' || quickTestAssertType === 'cost'
                  ? { threshold: Number(quickTestAssertVal) || 5000 }
                  : { value: quickTestAssertVal.trim() }),
            },
          ]
        : [];

    const id = `test-${Date.now().toString(36)}`;
    const created: TestCase = {
      id,
      description: quickTestDesc.trim() || `Test Case ${activeSuite.tests.length + 1}`,
      vars,
      assert,
      folderId: null,
      tags: [],
      updatedAt: new Date().toISOString(),
    };

    if (quickTestSaveRepo) {
      onCreateRepoTest(created);
      onUpdateRawSuite((prev) => ({
        ...prev,
        testCaseIds: [...(prev.testCaseIds || []), id],
        updatedAt: new Date().toISOString(),
      }));
      onNotify(`Saved "${created.description}" to Repository and linked to suite.`);
    } else {
      onUpdateRawSuite((prev) => ({
        ...prev,
        localTests: [...(prev.localTests || []), created],
        updatedAt: new Date().toISOString(),
      }));
      onNotify(`Added suite-local test "${created.description}".`);
    }
    setQuickTestDesc('');
    setQuickTestInput('');
    setQuickTestAssertVal('');
    setShowQuickTest(false);
  };

  return (
    <div className="p-6 space-y-5 max-w-[1320px] w-full mx-auto pb-16">
      {/* 1. EVALUATION SUITE NAME & RUN SUITE BAR */}
      <section className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Active Suite:
            </span>
            <select
              value={rawActiveSuite.id}
              onChange={(e) => onSelectSuite(e.target.value)}
              className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] text-xs font-medium text-zinc-900 dark:text-zinc-100"
            >
              {suites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onCreateSuite}
              className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] hover:bg-zinc-50 dark:hover:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-300 flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Suite</span>
            </button>
          </div>

          {/* Primary Run Suite + Number of Runs Control */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] text-xs">
              <span className="text-zinc-500 dark:text-zinc-400">Runs:</span>
              <select
                value={repeatRuns}
                onChange={(e) => onChangeRepeatRuns(Number(e.target.value))}
                disabled={isRunning}
                aria-label="Number of runs"
                className="bg-transparent font-mono font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none tabular-nums"
              >
                {RUN_COUNTS.map((n) => (
                  <option key={n} value={n} className="bg-white dark:bg-[#111113]">
                    {n}×
                  </option>
                ))}
              </select>
            </div>

            {isRunning ? (
              <button
                type="button"
                onClick={onStopRun}
                className="h-8 px-4 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop{runProgressText ? ` (${runProgressText})` : ''}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRunSuite({ repeatCount: repeatRuns })}
                className="h-8 px-4 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                <span className="tabular-nums">
                  Run Suite{repeatRuns > 1 ? ` (${repeatRuns}×)` : ''}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-zinc-200/80 dark:border-zinc-800/80">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
              Evaluation Suite Name
            </label>
            <input
              type="text"
              value={rawActiveSuite.name}
              onChange={(e) =>
                onUpdateRawSuite((prev) => ({
                  ...prev,
                  name: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-sm font-medium text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
              Repository Folder
            </label>
            <div className="flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <select
                value={rawActiveSuite.folderId || ''}
                onChange={(e) =>
                  onUpdateRawSuite((prev) => ({
                    ...prev,
                    folderId: e.target.value || null,
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="w-full h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs text-zinc-800 dark:text-zinc-200"
              >
                <option value="">Unfiled</option>
                {suiteFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {getFolderPath(suiteFolders, f.id)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
              Tags
            </label>
            <TagInput
              compact
              tags={rawActiveSuite.tags || []}
              onChange={(tags) =>
                onUpdateRawSuite((prev) => ({
                  ...prev,
                  tags,
                  updatedAt: new Date().toISOString(),
                }))
              }
            />
          </div>
        </div>
      </section>

      {/* 2. MODELS SECTION */}
      <section className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#FAFAFA] dark:bg-[#09090B] border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-zinc-400">01.</span>
            <h2 className="font-display font-semibold text-xs text-zinc-950 dark:text-zinc-100 tabular-nums">
              Models ({activeModels.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowQuickModel((v) => !v)}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Quick Add Model</span>
            </button>
            <button
              type="button"
              onClick={() => setPickerKind('models')}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Library className="w-3 h-3 text-zinc-400" />
              <span>Select from Repository</span>
            </button>
          </div>
        </div>

        {showQuickModel && (
          <form
            onSubmit={handleQuickAddModel}
            className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B]/70 space-y-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={quickModelKind}
                onChange={(e) =>
                  setQuickModelKind(e.target.value as 'gemini' | 'openai-compatible')
                }
                className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai-compatible">OpenAI-Compatible</option>
              </select>
              <input
                type="text"
                required
                value={quickModelId}
                onChange={(e) => setQuickModelId(e.target.value)}
                placeholder={
                  quickModelKind === 'gemini' ? 'gemini-4-hydrogen' : 'llama-3.3-70b-versatile'
                }
                className="h-8 px-2.5 flex-1 min-w-[160px] rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
              />
              <input
                type="text"
                value={quickModelLabel}
                onChange={(e) => setQuickModelLabel(e.target.value)}
                placeholder="Display label (optional)"
                className="h-8 px-2.5 flex-1 min-w-[140px] rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs"
              />
              {quickModelKind === 'openai-compatible' && (
                <>
                  <input
                    type="url"
                    required
                    value={quickModelUrl}
                    onChange={(e) => setQuickModelUrl(e.target.value)}
                    placeholder="Base URL"
                    className="h-8 px-2.5 w-52 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={quickModelEnvar}
                    onChange={(e) => setQuickModelEnvar(e.target.value.toUpperCase())}
                    placeholder="API Key Env Var"
                    className="h-8 px-2.5 w-40 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                  />
                </>
              )}
              <button
                type="submit"
                className="h-8 px-3 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium whitespace-nowrap"
              >
                Add Model
              </button>
            </div>
          </form>
        )}

        {activeModels.length === 0 ? (
          <div className="px-4 py-5 text-xs text-zinc-500 dark:text-zinc-400">
            No models attached. Select models from the Repository or Quick Add one above.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
            {activeModels.map((model) => (
              <div
                key={model.id}
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-zinc-950 dark:text-zinc-100">
                      {model.label}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {model.modelId}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      · ${model.pricingPer1M.input.toFixed(2)} / ${model.pricingPer1M.output.toFixed(2)} per 1M
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {supportsThinking(model) && (
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <span>Thinking:</span>
                      <select
                        value={model.thinkingLevel || 'DEFAULT'}
                        onChange={(e) =>
                          onUpdateProvider({
                            ...model,
                            thinkingLevel: e.target.value as GeminiThinkingLevel,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] font-mono text-[11px]"
                      >
                        {THINKING_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateRawSuite((prev) => ({
                        ...prev,
                        providerIds: prev.providerIds.filter((id) => id !== model.id),
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    title="Remove model from suite"
                    className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. EXECUTION SETTINGS & GLOBAL ASSERTIONS */}
      <section className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#FAFAFA] dark:bg-[#09090B] border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-zinc-400">02.</span>
            <h2 className="font-display font-semibold text-xs text-zinc-950 dark:text-zinc-100">
              Execution Settings &amp; Global Assertions ({activeSuite.defaultTest.assert.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowQuickAssertion((v) => !v)}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Quick Add Assertion</span>
            </button>
            <button
              type="button"
              onClick={() => setPickerKind('assertions')}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Library className="w-3 h-3 text-zinc-400" />
              <span>Select from Repository</span>
            </button>
          </div>
        </div>

        {/* Execution Parameters Row */}
        <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800/80 flex flex-wrap items-center gap-5 text-xs">
          <div className="flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5 text-zinc-400" />
            <span className="text-zinc-500 dark:text-zinc-400">Concurrency (-j):</span>
            <select
              value={maxConcurrency}
              onChange={(e) => onChangeConcurrency(Number(e.target.value))}
              className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] font-mono text-xs tabular-nums"
            >
              {[1, 2, 4, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Number of Runs:</span>
            <div className="inline-flex items-center p-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-[#09090B]">
              {RUN_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onChangeRepeatRuns(n)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    repeatRuns === n
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 font-semibold shadow-2xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {n}×
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={noCache}
              onChange={onToggleNoCache}
              className="rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
            />
            <span>Bypass cache (<code className="font-mono text-[11px]">--no-cache</code>)</span>
          </label>

          {repeatRuns > 1 && (
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              Passes 2–{repeatRuns} bypass cache automatically to measure consistency.
            </span>
          )}
        </div>

        {/* Quick Add Assertion Form */}
        {showQuickAssertion && (
          <form
            onSubmit={handleQuickAddAssertion}
            className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B]/70 space-y-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={quickAssertName}
                onChange={(e) => setQuickAssertName(e.target.value)}
                placeholder="Assertion label (optional)"
                className="h-8 px-2.5 w-44 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs"
              />
              <select
                value={quickAssertType}
                onChange={(e) => setQuickAssertType(e.target.value as AssertionType)}
                className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
              >
                {ASSERTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {quickAssertType === 'latency' || quickAssertType === 'cost' ? (
                <input
                  type="number"
                  step={quickAssertType === 'cost' ? '0.001' : '100'}
                  value={quickAssertThreshold}
                  onChange={(e) => setQuickAssertThreshold(e.target.value)}
                  placeholder={quickAssertType === 'latency' ? 'ms' : 'USD'}
                  className="h-8 px-2.5 w-32 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                />
              ) : quickAssertType !== 'is-json' ? (
                <input
                  type="text"
                  value={quickAssertValue}
                  onChange={(e) => setQuickAssertValue(e.target.value)}
                  placeholder="Expected value / rubric / expression..."
                  className="h-8 px-2.5 flex-1 min-w-[180px] rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                />
              ) : null}

              <label className="flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={quickAssertSaveRepo}
                  onChange={(e) => setQuickAssertSaveRepo(e.target.checked)}
                />
                <span>Save to Repository</span>
              </label>

              <button
                type="submit"
                className="h-8 px-3 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium whitespace-nowrap"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {/* Attached Global Assertions */}
        {activeSuite.defaultTest.assert.length > 0 && (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
            {activeSuite.defaultTest.assert.map((a) => {
              const repoItem = repository.globalAssertions.find((g) => g.id === a.id);
              const isLinked = Boolean(repoItem);
              return (
                <div
                  key={a.id}
                  className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                      {repoItem?.name || a.type}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500 truncate max-w-md">
                      {a.type}
                      {a.threshold !== undefined
                        ? ` <= ${a.threshold}`
                        : a.value
                          ? ` · ${a.value}`
                          : ''}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      {isLinked ? '· Linked' : '· Local'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isLinked && (
                      <button
                        type="button"
                        onClick={() =>
                          onPromoteLocalAssertion(
                            a,
                            `${a.type}${a.threshold !== undefined ? ` <= ${a.threshold}` : ''}`,
                            null
                          )
                        }
                        className="text-[11px] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-50 flex items-center gap-1"
                      >
                        <Save className="w-3 h-3" />
                        <span>Save to Repo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateRawSuite((prev) => ({
                          ...prev,
                          globalAssertionIds: (prev.globalAssertionIds || []).filter((id) => id !== a.id),
                          localAssertions: (prev.localAssertions || []).filter((la) => la.id !== a.id),
                          updatedAt: new Date().toISOString(),
                        }))
                      }
                      className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. PROMPTS SECTION */}
      <section className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#FAFAFA] dark:bg-[#09090B] border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-zinc-400">03.</span>
            <h2 className="font-display font-semibold text-xs text-zinc-950 dark:text-zinc-100 tabular-nums">
              Prompts ({activeSuite.prompts.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowQuickPrompt((v) => !v)}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Quick Add Prompt</span>
            </button>
            <button
              type="button"
              onClick={() => setPickerKind('prompts')}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Library className="w-3 h-3 text-zinc-400" />
              <span>Select from Repository</span>
            </button>
          </div>
        </div>

        {showQuickPrompt && (
          <form
            onSubmit={handleQuickAddPrompt}
            className="p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B]/70 space-y-2.5"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={quickPromptLabel}
                onChange={(e) => setQuickPromptLabel(e.target.value)}
                placeholder="Prompt label..."
                className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs"
              />
              <input
                type="text"
                value={quickPromptSystem}
                onChange={(e) => setQuickPromptSystem(e.target.value)}
                placeholder="System instruction (optional)..."
                className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
              />
            </div>
            <textarea
              rows={3}
              required
              value={quickPromptRaw}
              onChange={(e) => setQuickPromptRaw(e.target.value)}
              placeholder="Prompt template with {{input}} variables..."
              className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={quickPromptSaveRepo}
                  onChange={(e) => setQuickPromptSaveRepo(e.target.checked)}
                />
                <span>Save to Repository / Prompts (reusable across suites)</span>
              </label>
              <button
                type="submit"
                className="h-8 px-3.5 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium"
              >
                Add Prompt
              </button>
            </div>
          </form>
        )}

        {activeSuite.prompts.length === 0 ? (
          <div className="px-4 py-5 text-xs text-zinc-500 dark:text-zinc-400">
            No prompts attached. Select from Repository or Quick Add one above.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
            {activeSuite.prompts.map((p) => {
              const isLinked = repository.prompts.some((rp) => rp.id === p.id);
              const usage = isLinked ? getSuiteUsageCount(suites, 'prompts', p.id) : 0;
              const vars = extractVariables(`${p.systemInstruction || ''}\n${p.raw}`);
              const isExpanded = expandedPromptId === p.id;

              const commitPromptChange = (next: PromptTemplate) => {
                if (isLinked) {
                  onUpdateRepoPrompt(next);
                } else {
                  onUpdateRawSuite((prev) => ({
                    ...prev,
                    localPrompts: (prev.localPrompts || []).map((lp) =>
                      lp.id === next.id ? next : lp
                    ),
                    updatedAt: new Date().toISOString(),
                  }));
                }
              };

              return (
                <div key={p.id}>
                  <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setExpandedPromptId(isExpanded ? null : p.id)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      )}
                      <span className="font-medium text-zinc-950 dark:text-zinc-100 truncate">
                        {p.label}
                      </span>
                      {vars.length > 0 && (
                        <span className="font-mono text-[11px] text-zinc-400 truncate">
                          {vars.map((v) => `{{${v}}}`).join(' ')}
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                        {isLinked ? `· Linked (${usage} ${usage === 1 ? 'suite' : 'suites'})` : '· Local'}
                      </span>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isLinked ? (
                        <button
                          type="button"
                          onClick={() => onPromoteLocalPrompt(p, null)}
                          className="text-[11px] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-50 flex items-center gap-1"
                        >
                          <Save className="w-3 h-3" />
                          <span>Save to Repo</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onForkLinkedPrompt(p)}
                          title="Fork a suite-local copy so edits don't affect other suites"
                          className="text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1"
                        >
                          <GitBranch className="w-3 h-3" />
                          <span>Fork</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedPromptId(isExpanded ? null : p.id)}
                        className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                        title="Edit prompt"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateRawSuite((prev) => ({
                            ...prev,
                            promptIds: (prev.promptIds || []).filter((id) => id !== p.id),
                            localPrompts: (prev.localPrompts || []).filter((lp) => lp.id !== p.id),
                            updatedAt: new Date().toISOString(),
                          }))
                        }
                        title="Remove prompt from suite"
                        className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 bg-zinc-50/60 dark:bg-[#09090B]/60 border-t border-zinc-200/70 dark:border-zinc-800/70 space-y-2.5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-zinc-500 mb-1">Label</label>
                          <input
                            type="text"
                            value={p.label}
                            onChange={(e) =>
                              commitPromptChange({
                                ...p,
                                label: e.target.value,
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-500 mb-1">Tags</label>
                          <TagInput
                            compact
                            tags={p.tags || []}
                            onChange={(tags) =>
                              commitPromptChange({
                                ...p,
                                tags,
                                updatedAt: new Date().toISOString(),
                              })
                            }
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-1">
                          System Instruction
                        </label>
                        <textarea
                          rows={2}
                          value={p.systemInstruction || ''}
                          onChange={(e) =>
                            commitPromptChange({
                              ...p,
                              systemInstruction: e.target.value,
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-1">
                          Prompt Template
                        </label>
                        <textarea
                          rows={4}
                          value={p.raw}
                          onChange={(e) =>
                            commitPromptChange({
                              ...p,
                              raw: e.target.value,
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. TEST CASES SECTION (WITH PER-TEST RUN + INLINE LIVE RESULTS + CONSISTENCY) */}
      <section className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#FAFAFA] dark:bg-[#09090B] border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-zinc-400">04.</span>
            <h2 className="font-display font-semibold text-xs text-zinc-950 dark:text-zinc-100 tabular-nums">
              Test Cases ({activeSuite.tests.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={testSearch}
                onChange={(e) => setTestSearch(e.target.value)}
                placeholder="Filter tests..."
                className="h-7 pl-6 pr-2 w-36 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onOpenTestGenerator}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Bot className="w-3 h-3 text-violet-500 dark:text-violet-400" />
              <span>AI Generate</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQuickTest((v) => !v)}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Quick Add Test</span>
            </button>

            <button
              type="button"
              onClick={() => setPickerKind('tests')}
              className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
            >
              <Library className="w-3 h-3 text-zinc-400" />
              <span>Select from Repository</span>
            </button>
          </div>
        </div>

        {/* Tag Filter Strip for Test Cases */}
        {testTags.length > 0 && (
          <div className="px-4 py-2 border-b border-zinc-200/80 dark:border-zinc-800/80 flex flex-wrap items-center gap-1 text-[11px]">
            <span className="text-zinc-400 mr-1">Filter tags:</span>
            {testTags.map((tag) => {
              const active = testTagFilter.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setTestTagFilter((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                    )
                  }
                  className={`px-1.5 py-0.5 rounded font-mono transition-colors ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
            {testTagFilter.length > 0 && (
              <button
                type="button"
                onClick={() => setTestTagFilter([])}
                className="ml-1 text-zinc-500 hover:text-rose-500"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {/* Inline Live Summary & Multi-Run Iteration Switcher */}
        {liveSummary && (
          <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
              <span
                className={`font-semibold ${
                  liveSummary.passRate >= 80
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : liveSummary.passRate >= 50
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {liveSummary.passRate.toFixed(0)}% PASS
              </span>
              <span className="text-zinc-400">·</span>
              <span className="text-emerald-600 dark:text-emerald-400">{liveSummary.passed} passed</span>
              <span className="text-rose-600 dark:text-rose-400">{liveSummary.failed} failed</span>
              {liveSummary.error > 0 && (
                <span className="text-amber-600 dark:text-amber-400">{liveSummary.error} error</span>
              )}
              {liveSummary.streaming > 0 && (
                <span className="text-sky-600 dark:text-sky-400 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {liveSummary.streaming} live
                </span>
              )}
              {liveSummary.batchPassRate !== null && (
                <>
                  <span className="text-zinc-400">·</span>
                  <span className="text-zinc-700 dark:text-zinc-200">
                    Consistency ({batchRuns.length} runs):{' '}
                    <strong>{liveSummary.batchPassRate.toFixed(0)}%</strong>
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {batchRuns.length > 1 && !isRunning && (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113]">
                  {batchRuns.map((br, idx) => (
                    <button
                      key={br.id}
                      type="button"
                      onClick={() => onSelectBatchIndex(idx)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors ${
                        activeBatchIndex === idx
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                          : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      #{idx + 1}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={onNavigateMatrix}
                className="text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-zinc-50 flex items-center gap-1 whitespace-nowrap"
              >
                <span>Open in Eval Matrix</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Quick Add Test Case Form */}
        {showQuickTest && (
          <form
            onSubmit={handleQuickAddTest}
            className="p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B]/70 space-y-2.5"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={quickTestDesc}
                onChange={(e) => setQuickTestDesc(e.target.value)}
                placeholder="Test case description..."
                className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs"
              />
              <div className="flex items-center gap-1.5">
                <select
                  value={quickTestAssertType}
                  onChange={(e) => setQuickTestAssertType(e.target.value as AssertionType)}
                  className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                >
                  {ASSERTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {quickTestAssertType !== 'is-json' && (
                  <input
                    type="text"
                    value={quickTestAssertVal}
                    onChange={(e) => setQuickTestAssertVal(e.target.value)}
                    placeholder="Expected value / rubric (optional)"
                    className="flex-1 h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                  />
                )}
              </div>
            </div>
            <textarea
              rows={2}
              value={quickTestInput}
              onChange={(e) => setQuickTestInput(e.target.value)}
              placeholder="Primary input variable value..."
              className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={quickTestSaveRepo}
                  onChange={(e) => setQuickTestSaveRepo(e.target.checked)}
                />
                <span>Save to Repository / Test Cases</span>
              </label>
              <button
                type="submit"
                className="h-8 px-3.5 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium"
              >
                Add Test Case
              </button>
            </div>
          </form>
        )}

        {/* Test Cases List with Individual Run Buttons & Inline Results */}
        {visibleTests.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No test cases in this suite yet. Select from Repository, Quick Add, or use AI Generate.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {visibleTests.map((test, idx) => {
              const isLinked = repository.testCases.some((rt) => rt.id === test.id);
              const usage = isLinked ? getSuiteUsageCount(suites, 'tests', test.id) : 0;
              const isEditing = editingTestId === test.id;

              const testCells: CellResult[] = [];
              for (const prompt of activeSuite.prompts) {
                for (const model of activeModels) {
                  const cid = `${test.id}::${prompt.id}::${model.id}`;
                  if (displayedResults[cid]) testCells.push(displayedResults[cid]);
                }
              }

              const commitTestChange = (next: TestCase) => {
                if (isLinked) {
                  onUpdateRepoTest(next);
                } else {
                  onUpdateRawSuite((prev) => ({
                    ...prev,
                    localTests: (prev.localTests || []).map((lt) =>
                      lt.id === next.id ? next : lt
                    ),
                    updatedAt: new Date().toISOString(),
                  }));
                }
              };

              return (
                <div key={test.id} className="p-4 space-y-3">
                  {/* Test Row Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                          #{idx + 1}
                        </span>
                        <span className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100">
                          {test.description || test.id}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-400 flex items-center gap-1">
                          {isLinked ? (
                            <>
                              <Link2 className="w-3 h-3" />
                              <span>Linked ({usage})</span>
                            </>
                          ) : (
                            <span>Local</span>
                          )}
                        </span>
                        {test.tags && test.tags.length > 0 && (
                          <>
                            <span className="text-zinc-300 dark:text-zinc-700">·</span>
                            <InlineTags tags={test.tags} />
                          </>
                        )}
                      </div>

                      <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 line-clamp-2">
                        {Object.entries(test.vars || {})
                          .map(([k, v]) => `${k}: ${v}`)
                          .join('  |  ')}
                      </div>

                      {test.assert.length > 0 && (
                        <div className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
                          Assertions:{' '}
                          {test.assert
                            .map((a) =>
                              a.type === 'is-json'
                                ? 'is-json'
                                : a.threshold !== undefined
                                  ? `${a.type}<=${a.threshold}`
                                  : `${a.type}(${(a.value || '').slice(0, 26)})`
                            )
                            .join(' · ')}
                        </div>
                      )}
                    </div>

                    {/* Per-Test Actions + Dedicated Run Button */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isLinked ? (
                        <button
                          type="button"
                          onClick={() => onPromoteLocalTest(test, null)}
                          className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
                        >
                          <Save className="w-3 h-3" />
                          <span>Save to Repo</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onForkLinkedTest(test)}
                          title="Fork a suite-local copy"
                          className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 flex items-center gap-1 whitespace-nowrap"
                        >
                          <GitBranch className="w-3 h-3" />
                          <span>Fork</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingTestId(isEditing ? null : test.id)}
                        className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{isEditing ? 'Done' : 'Edit'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => onRunSuite({ testIds: [test.id], repeatCount: repeatRuns })}
                        className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Run{repeatRuns > 1 ? ` ${repeatRuns}×` : ''}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateRawSuite((prev) => ({
                            ...prev,
                            testCaseIds: (prev.testCaseIds || []).filter((id) => id !== test.id),
                            localTests: (prev.localTests || []).filter((lt) => lt.id !== test.id),
                            updatedAt: new Date().toISOString(),
                          }))
                        }
                        title="Remove test case from suite"
                        className="h-7 w-7 rounded border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Test Case Editor */}
                  {isEditing && (
                    <div className="p-3.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-zinc-500 mb-1">Description</label>
                          <input
                            type="text"
                            value={test.description || ''}
                            onChange={(e) =>
                              commitTestChange({
                                ...test,
                                description: e.target.value,
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className="w-full h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-500 mb-1">Tags</label>
                          <TagInput
                            compact
                            tags={test.tags || []}
                            onChange={(tags) =>
                              commitTestChange({
                                ...test,
                                tags,
                                updatedAt: new Date().toISOString(),
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        {Object.entries(test.vars || {}).map(([k, v]) => (
                          <div key={k}>
                            <label className="block text-[11px] font-mono text-zinc-500 mb-1">
                              {`{{${k}}}`}
                            </label>
                            <textarea
                              rows={2}
                              value={v}
                              onChange={(e) =>
                                commitTestChange({
                                  ...test,
                                  vars: { ...test.vars, [k]: e.target.value },
                                  updatedAt: new Date().toISOString(),
                                })
                              }
                              className="w-full p-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-zinc-500">
                            Per-Test Assertions
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              commitTestChange({
                                ...test,
                                assert: [
                                  ...test.assert,
                                  { id: `a-${Date.now().toString(36)}`, type: 'icontains', value: '' },
                                ],
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className="text-[11px] text-zinc-700 dark:text-zinc-300 hover:underline"
                          >
                            + Add Assertion
                          </button>
                        </div>
                        {test.assert.map((a, aIdx) => (
                          <div key={a.id} className="flex items-center gap-2">
                            <select
                              value={a.type}
                              onChange={(e) =>
                                commitTestChange({
                                  ...test,
                                  assert: test.assert.map((x, i) =>
                                    i === aIdx
                                      ? { ...x, type: e.target.value as AssertionType }
                                      : x
                                  ),
                                  updatedAt: new Date().toISOString(),
                                })
                              }
                              className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-[11px]"
                            >
                              {ASSERTION_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                            {a.type !== 'is-json' && (
                              <input
                                type="text"
                                value={
                                  a.type === 'latency' || a.type === 'cost'
                                    ? String(a.threshold ?? '')
                                    : a.value ?? ''
                                }
                                onChange={(e) =>
                                  commitTestChange({
                                    ...test,
                                    assert: test.assert.map((x, i) =>
                                      i === aIdx
                                        ? a.type === 'latency' || a.type === 'cost'
                                          ? { ...x, threshold: Number(e.target.value) }
                                          : { ...x, value: e.target.value }
                                        : x
                                    ),
                                    updatedAt: new Date().toISOString(),
                                  })
                                }
                                className="flex-1 h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-[11px]"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                commitTestChange({
                                  ...test,
                                  assert: test.assert.filter((_, i) => i !== aIdx),
                                  updatedAt: new Date().toISOString(),
                                })
                              }
                              className="p-1 text-zinc-400 hover:text-rose-500"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Inline Live Results Grid for this Test Case */}
                  {testCells.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                      {testCells.map((cell) => {
                        const promptLabel =
                          activeSuite.prompts.length > 1
                            ? activeSuite.prompts.find((p) => p.id === cell.promptId)?.label
                            : undefined;
                        const consistency =
                          batchRuns.length > 1
                            ? computeCellConsistency(batchRuns, cell.id)
                            : null;

                        const tone =
                          cell.status === 'passed'
                            ? 'border-emerald-300/70 dark:border-emerald-500/30 bg-emerald-50/45 dark:bg-emerald-950/20 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/35'
                            : cell.status === 'failed'
                              ? 'border-rose-300/70 dark:border-rose-500/30 bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-50/80 dark:hover:bg-rose-950/35'
                              : cell.status === 'error'
                                ? 'border-amber-300/70 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20'
                                : cell.status === 'streaming'
                                  ? 'border-sky-300/70 dark:border-sky-500/30 bg-sky-50/45 dark:bg-sky-950/20'
                                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-[#09090B]';

                        return (
                          <button
                            key={cell.id}
                            type="button"
                            onClick={() => onInspectCell(cell)}
                            className={`p-2.5 rounded-md border text-left transition-colors ${tone}`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {cell.providerLabel}
                                {promptLabel ? ` · ${promptLabel}` : ''}
                              </span>
                              <span className="font-mono font-semibold shrink-0 flex items-center gap-1 tabular-nums">
                                {cell.status === 'passed' && (
                                  <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" />
                                    PASS
                                  </span>
                                )}
                                {cell.status === 'failed' && (
                                  <span className="text-rose-700 dark:text-rose-400 flex items-center gap-1">
                                    <XCircle className="w-3 h-3" />
                                    FAIL
                                  </span>
                                )}
                                {cell.status === 'error' && (
                                  <span className="text-amber-700 dark:text-amber-400 flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" />
                                    ERR
                                  </span>
                                )}
                                {cell.status === 'streaming' && (
                                  <span className="text-sky-700 dark:text-sky-400 flex items-center gap-1">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    LIVE
                                  </span>
                                )}
                                {cell.status === 'queued' && (
                                  <span className="text-zinc-400">QUEUED</span>
                                )}
                              </span>
                            </div>

                            <div className="mt-1 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 line-clamp-2 whitespace-pre-wrap">
                              {cell.error || cell.output || '...'}
                            </div>

                            <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                              <span>
                                {cell.latencyMs > 0 ? `${Math.round(cell.latencyMs)}ms` : ''}
                                {cell.totalTokens > 0 ? ` · ${cell.totalTokens} tok` : ''}
                              </span>
                              {consistency && (
                                <span
                                  className={`font-semibold ${
                                    consistency.passRate >= 80
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : consistency.passRate >= 50
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {consistency.passed}/{consistency.total} PASS (
                                  {consistency.passRate.toFixed(0)}%)
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom Run Suite Footer Bar */}
        <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {activeSuite.prompts.length} prompts × {activeModels.length} models ×{' '}
            {activeSuite.tests.length} tests ={' '}
            <strong className="text-zinc-900 dark:text-zinc-100">
              {activeSuite.prompts.length * activeModels.length * activeSuite.tests.length * repeatRuns}
            </strong>{' '}
            total executions ({repeatRuns}×)
          </span>

          <div className="flex items-center gap-2">
            <select
              value={repeatRuns}
              onChange={(e) => onChangeRepeatRuns(Number(e.target.value))}
              disabled={isRunning}
              className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] font-mono text-xs tabular-nums"
            >
              {RUN_COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'run' : 'runs'}
                </option>
              ))}
            </select>

            {isRunning ? (
              <button
                type="button"
                onClick={onStopRun}
                className="h-8 px-4 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop Run</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRunSuite({ repeatCount: repeatRuns })}
                className="h-8 px-4 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Run Suite{repeatRuns > 1 ? ` (${repeatRuns}×)` : ''}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Repository Picker Modal */}
      {pickerKind && (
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
              ? rawActiveSuite.promptIds || []
              : pickerKind === 'tests'
                ? rawActiveSuite.testCaseIds || []
                : pickerKind === 'models'
                  ? rawActiveSuite.providerIds || []
                  : rawActiveSuite.globalAssertionIds || []
          }
          onConfirm={(nextIds) => {
            onUpdateRawSuite((prev) => ({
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
