import { Bot, Moon, Play, Search, Square, Sun } from 'lucide-react';
import type { DashboardTab, WorkspaceView } from '../types/promptfoo';

interface TopHeaderProps {
  suiteName: string;
  activeView: WorkspaceView;
  dashboardTab: DashboardTab;
  isDark: boolean;
  onToggleTheme: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  onOpenCommandPalette: () => void;
  isRunning: boolean;
  onRunEval: () => void;
  onStopEval: () => void;
  runProgressText?: string;
}

const VIEW_META: Record<WorkspaceView, { group: string; label: string; accent: string }> = {
  dashboard: { group: 'Dashboard', label: 'Overview', accent: 'text-zinc-900 dark:text-zinc-100' },
  'repo-suites': {
    group: 'Repository',
    label: 'Evaluation Suites',
    accent: 'text-blue-600 dark:text-blue-400',
  },
  'repo-tests': {
    group: 'Repository',
    label: 'Test Cases',
    accent: 'text-emerald-600 dark:text-emerald-400',
  },
  'repo-prompts': {
    group: 'Repository',
    label: 'Prompts',
    accent: 'text-violet-600 dark:text-violet-400',
  },
  'repo-models': {
    group: 'Repository',
    label: 'Models',
    accent: 'text-cyan-600 dark:text-cyan-400',
  },
  'repo-assertions': {
    group: 'Repository',
    label: 'Global Assertions',
    accent: 'text-amber-600 dark:text-amber-400',
  },
  matrix: { group: 'Tools', label: 'Eval Matrix', accent: 'text-blue-600 dark:text-blue-400' },
  analytics: { group: 'Tools', label: 'Analytics', accent: 'text-cyan-600 dark:text-cyan-400' },
  redteam: { group: 'Tools', label: 'Red Team', accent: 'text-rose-600 dark:text-rose-400' },
  yaml: { group: 'Tools', label: 'Config & YAML', accent: 'text-amber-600 dark:text-amber-400' },
  history: {
    group: 'Tools',
    label: 'History & Diff',
    accent: 'text-violet-600 dark:text-violet-400',
  },
};

export function TopHeader({
  suiteName,
  activeView,
  dashboardTab,
  isDark,
  onToggleTheme,
  copilotOpen,
  onToggleCopilot,
  onOpenCommandPalette,
  isRunning,
  onRunEval,
  onStopEval,
  runProgressText,
}: TopHeaderProps) {
  const viewInfo = VIEW_META[activeView];
  const isDashboard = activeView === 'dashboard';
  const isRepo = activeView.startsWith('repo-');

  const primaryLabel = isDashboard
    ? 'Dashboard'
    : isRepo
      ? 'Repository'
      : suiteName;

  const secondaryLabel = isDashboard
    ? dashboardTab === 'overview'
      ? 'Overview'
      : `Design & Run · ${suiteName}`
    : viewInfo.label;

  const secondaryAccent = isDashboard
    ? dashboardTab === 'design'
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-zinc-900 dark:text-zinc-100'
    : viewInfo.accent;

  return (
    <header className="h-12 shrink-0 border-b border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#09090B] px-5 flex items-center justify-between gap-6 sticky top-0 z-20">
      {/* Zone 1: Clean Contextual Breadcrumb */}
      <div className="flex items-center gap-2 text-[13px] min-w-0">
        <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[220px]">
          {primaryLabel}
        </span>
        <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
          /
        </span>
        <span className={`font-medium truncate max-w-[280px] ${secondaryAccent}`}>
          {secondaryLabel}
        </span>
        {isRunning && runProgressText && (
          <>
            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[12px] font-medium text-sky-600 dark:text-sky-400 tabular-nums whitespace-nowrap shrink-0">
              {runProgressText}
            </span>
          </>
        )}
      </div>

      {/* Zone 2 & 3: Quiet Utilities + Single Primary Run CTA */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="h-8 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] hover:border-zinc-300 dark:hover:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Command</span>
          <kbd className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 border border-zinc-200 dark:border-zinc-700 rounded px-1">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="h-8 w-8 rounded-[5px] border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors shrink-0"
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleCopilot}
          className={`h-8 px-3 rounded-[5px] border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
            copilotOpen
              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
          }`}
        >
          <Bot className={`w-3.5 h-3.5 ${copilotOpen ? '' : 'text-violet-500 dark:text-violet-400'}`} />
          <span>Copilot</span>
        </button>

        {isRunning ? (
          <button
            type="button"
            onClick={onStopEval}
            className="h-8 px-3.5 rounded-[5px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onRunEval}
            className="h-8 px-3.5 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Run Eval</span>
          </button>
        )}
      </div>
    </header>
  );
}
