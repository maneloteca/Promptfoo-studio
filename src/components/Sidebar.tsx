import { useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileCode2,
  FileText,
  FlaskConical,
  FolderKanban,
  GitCompare,
  Keyboard,
  LayoutDashboard,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { DashboardTab, EvaluationSuite, WorkspaceView } from '../types/promptfoo';

interface SidebarProps {
  activeView: WorkspaceView;
  dashboardTab: DashboardTab;
  onSelectView: (view: WorkspaceView) => void;
  onSelectDashboardTab: (tab: DashboardTab) => void;
  suites: EvaluationSuite[];
  activeSuiteId: string;
  onSelectSuite: (id: string) => void;
  onCreateSuite: () => void;
  repoCounts: {
    suites: number;
    tests: number;
    prompts: number;
    models: number;
    assertions: number;
  };
  runCount: number;
  cacheCount: number;
  onClearCache: () => void;
  onOpenShortcuts: () => void;
}

const REPO_ITEMS: Array<{
  id: WorkspaceView;
  countKey: keyof SidebarProps['repoCounts'];
  label: string;
  icon: typeof FolderKanban;
  iconMuted: string;
  iconActive: string;
}> = [
  {
    id: 'repo-suites',
    countKey: 'suites',
    label: 'Evaluation Suites',
    icon: FolderKanban,
    iconMuted: 'text-blue-600/75 dark:text-blue-400/75',
    iconActive: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'repo-tests',
    countKey: 'tests',
    label: 'Test Cases',
    icon: FlaskConical,
    iconMuted: 'text-emerald-600/75 dark:text-emerald-400/75',
    iconActive: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'repo-prompts',
    countKey: 'prompts',
    label: 'Prompts',
    icon: FileText,
    iconMuted: 'text-violet-600/75 dark:text-violet-400/75',
    iconActive: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'repo-models',
    countKey: 'models',
    label: 'Models',
    icon: Cpu,
    iconMuted: 'text-cyan-600/75 dark:text-cyan-400/75',
    iconActive: 'text-cyan-600 dark:text-cyan-400',
  },
  {
    id: 'repo-assertions',
    countKey: 'assertions',
    label: 'Global Assertions',
    icon: ShieldCheck,
    iconMuted: 'text-amber-600/75 dark:text-amber-400/75',
    iconActive: 'text-amber-600 dark:text-amber-400',
  },
];

const TOOL_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
  cli: string;
  icon: typeof Table2;
  iconMuted: string;
  iconActive: string;
}> = [
  {
    id: 'matrix',
    label: 'Eval Matrix',
    cli: 'eval',
    icon: Table2,
    iconMuted: 'text-blue-600/75 dark:text-blue-400/75',
    iconActive: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'redteam',
    label: 'Red Team',
    cli: 'redteam',
    icon: ShieldAlert,
    iconMuted: 'text-rose-600/75 dark:text-rose-400/75',
    iconActive: 'text-rose-600 dark:text-rose-400',
  },
  {
    id: 'history',
    label: 'History & Diff',
    cli: 'view',
    icon: GitCompare,
    iconMuted: 'text-violet-600/75 dark:text-violet-400/75',
    iconActive: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    cli: 'metrics',
    icon: BarChart3,
    iconMuted: 'text-cyan-600/75 dark:text-cyan-400/75',
    iconActive: 'text-cyan-600 dark:text-cyan-400',
  },
  {
    id: 'yaml',
    label: 'Config & YAML',
    cli: 'validate',
    icon: FileCode2,
    iconMuted: 'text-amber-600/75 dark:text-amber-400/75',
    iconActive: 'text-amber-600 dark:text-amber-400',
  },
];

export function Sidebar({
  activeView,
  dashboardTab,
  onSelectView,
  onSelectDashboardTab,
  suites,
  activeSuiteId,
  onSelectSuite,
  onCreateSuite,
  repoCounts,
  runCount,
  cacheCount,
  onClearCache,
  onOpenShortcuts,
}: SidebarProps) {
  const [repoExpanded, setRepoExpanded] = useState(true);

  const isDashOverview = activeView === 'dashboard' && dashboardTab === 'overview';
  const isDashDesign = activeView === 'dashboard' && dashboardTab === 'design';

  return (
    <aside className="w-[236px] shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 bg-[#FAFAFA] dark:bg-[#111113] flex flex-col h-screen sticky top-0 select-none">
      {/* Crisp Monochrome Brand Lockup */}
      <button
        type="button"
        onClick={() => {
          onSelectView('dashboard');
          onSelectDashboardTab('overview');
        }}
        className="h-12 px-4 flex items-center gap-2.5 border-b border-zinc-200 dark:border-zinc-800/80 text-left hover:bg-zinc-100/60 dark:hover:bg-zinc-900/40 transition-colors"
      >
        <div
          aria-hidden="true"
          className="w-5 h-5 rounded-[4px] bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 flex items-center justify-center font-mono font-bold text-[11px] shrink-0"
        >
          P
        </div>
        <span className="font-display font-semibold text-[14px] tracking-tight text-zinc-950 dark:text-zinc-100 whitespace-nowrap">
          Promptfoo Studio
        </span>
      </button>

      {/* Scrollable Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Workspace Navigation">
        {/* Group 1: Dashboard */}
        <div>
          <div className="px-2 mb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            Dashboard
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onSelectView('dashboard');
                onSelectDashboardTab('overview');
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[5px] text-[13px] transition-colors whitespace-nowrap ${
                isDashOverview
                  ? 'bg-zinc-200/75 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-50 font-medium'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <LayoutDashboard
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isDashOverview
                      ? 'text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                />
                <span className="truncate">Overview</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectView('dashboard');
                onSelectDashboardTab('design');
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[5px] text-[13px] transition-colors whitespace-nowrap ${
                isDashDesign
                  ? 'bg-zinc-200/75 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-50 font-medium'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Play
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isDashDesign
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-emerald-600/75 dark:text-emerald-400/75'
                  }`}
                />
                <span className="truncate">Design &amp; Run</span>
              </span>
            </button>
          </div>
        </div>

        {/* Group 2: Repository (Collapsible Tree) */}
        <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800/70">
          <button
            type="button"
            onClick={() => setRepoExpanded((v) => !v)}
            className="w-full px-2 mb-1 flex items-center justify-between text-[11px] font-medium text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors"
          >
            <span>Repository</span>
            {repoExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>

          {repoExpanded && (
            <div className="space-y-0.5">
              {REPO_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                const count = repoCounts[item.countKey];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectView(item.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[5px] text-[13px] transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-zinc-200/75 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-50 font-medium'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${active ? item.iconActive : item.iconMuted}`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Group 3: Tools */}
        <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800/70">
          <div className="px-2 mb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            Tools
          </div>
          <div className="space-y-0.5">
            {TOOL_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[5px] text-[13px] transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-zinc-200/75 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-50 font-medium'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${active ? item.iconActive : item.iconMuted}`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {item.id === 'history' && runCount > 0 ? runCount : item.cli}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Active Suite Selector */}
        <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800/70">
          <div className="px-2 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              Active Suite
            </span>
            <button
              type="button"
              onClick={onCreateSuite}
              title="New Evaluation Suite"
              className="p-0.5 rounded text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="px-1">
            <select
              value={activeSuiteId}
              onChange={(e) => onSelectSuite(e.target.value)}
              aria-label="Active evaluation suite"
              className="w-full h-8 px-2 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 truncate"
            >
              {suites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </nav>

      {/* Footer: Shortcuts & Response Cache */}
      <div className="p-2.5 border-t border-zinc-200 dark:border-zinc-800/80 space-y-2 text-[11px]">
        <div className="px-1.5 flex items-center justify-between">
          <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
            Cache ·{' '}
            <span className="font-mono text-zinc-800 dark:text-zinc-200">{cacheCount}</span>
          </span>
          <button
            type="button"
            onClick={onClearCache}
            disabled={cacheCount === 0}
            className="text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-35 transition-colors whitespace-nowrap"
          >
            Clear
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenShortcuts}
          className="w-full px-1.5 py-1 rounded flex items-center justify-between text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-zinc-800/60 transition-colors"
        >
          <span className="flex items-center gap-1.5">
            <Keyboard className="w-3.5 h-3.5" />
            <span>Shortcuts</span>
          </span>
          <kbd className="font-mono text-[10px] text-zinc-400 border border-zinc-200 dark:border-zinc-700 rounded px-1">
            ?
          </kbd>
        </button>
      </div>
    </aside>
  );
}
