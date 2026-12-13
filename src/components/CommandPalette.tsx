import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  CornerDownLeft,
  Cpu,
  FileCode2,
  FileText,
  FlaskConical,
  FolderKanban,
  GitCompare,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  Moon,
  Play,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Square,
  Sun,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type { DashboardTab, EvaluationSuite, WorkspaceView } from '../types/promptfoo';

export type MatrixSubTab = 'results' | 'prompts' | 'config';
export type MatrixViewMode = 'table' | 'cards';

interface CommandItem {
  id: string;
  group: 'Actions' | 'Dashboard & Repository' | 'Tools' | 'Suites';
  label: string;
  hint?: string;
  shortcut?: string;
  icon: typeof Play;
  iconColor?: string;
  onRun: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  suites: EvaluationSuite[];
  activeSuiteId: string;
  isRunning: boolean;
  isDark: boolean;
  matrixViewMode: MatrixViewMode;
  onSelectView: (view: WorkspaceView) => void;
  onSelectDashboardTab: (tab: DashboardTab) => void;
  onSelectMatrixSubTab: (tab: MatrixSubTab) => void;
  onSelectSuite: (id: string) => void;
  onCreateSuite: () => void;
  onRunEval: () => void;
  onStopEval: () => void;
  onOpenTestGenerator: () => void;
  onToggleCopilot: () => void;
  onToggleTheme: () => void;
  onToggleMatrixViewMode: () => void;
  onClearCache: () => void;
  onOpenShortcuts: () => void;
}

export function CommandPalette({
  open,
  onClose,
  suites,
  activeSuiteId,
  isRunning,
  isDark,
  matrixViewMode,
  onSelectView,
  onSelectDashboardTab,
  onSelectMatrixSubTab,
  onSelectSuite,
  onCreateSuite,
  onRunEval,
  onStopEval,
  onOpenTestGenerator,
  onToggleCopilot,
  onToggleTheme,
  onToggleMatrixViewMode,
  onClearCache,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      isRunning
        ? {
            id: 'stop-eval',
            group: 'Actions',
            label: 'Stop Active Evaluation Run',
            icon: Square,
            iconColor: 'text-rose-500',
            onRun: onStopEval,
          }
        : {
            id: 'run-eval',
            group: 'Actions',
            label: 'Run Full Evaluation Suite',
            shortcut: 'R',
            icon: Play,
            iconColor: 'text-emerald-500',
            onRun: onRunEval,
          },
      {
        id: 'gen-tests',
        group: 'Actions',
        label: 'Generate Test Cases with AI',
        hint: 'Opens right-side AI Test Generator',
        icon: Bot,
        iconColor: 'text-violet-500',
        onRun: onOpenTestGenerator,
      },
      {
        id: 'toggle-view-mode',
        group: 'Actions',
        label:
          matrixViewMode === 'table'
            ? 'Switch Results to Card View'
            : 'Switch Results to Dense Table View',
        icon: matrixViewMode === 'table' ? LayoutGrid : Table2,
        onRun: onToggleMatrixViewMode,
      },
      {
        id: 'toggle-copilot',
        group: 'Actions',
        label: 'Toggle AI Copilot Drawer',
        icon: Bot,
        iconColor: 'text-violet-500',
        onRun: onToggleCopilot,
      },
      {
        id: 'create-suite',
        group: 'Actions',
        label: 'Create New Evaluation Suite',
        icon: Plus,
        onRun: onCreateSuite,
      },
      {
        id: 'toggle-theme',
        group: 'Actions',
        label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        icon: isDark ? Sun : Moon,
        onRun: onToggleTheme,
      },
      {
        id: 'clear-cache',
        group: 'Actions',
        label: 'Clear Promptfoo Response Cache',
        icon: Trash2,
        iconColor: 'text-rose-500',
        onRun: onClearCache,
      },
      {
        id: 'shortcuts',
        group: 'Actions',
        label: 'Show Keyboard Shortcuts',
        shortcut: '?',
        icon: Keyboard,
        onRun: onOpenShortcuts,
      },
      // Dashboard & Repository
      {
        id: 'nav-dash-overview',
        group: 'Dashboard & Repository',
        label: 'Dashboard / Overview',
        hint: 'repository, runs, analytics summary',
        icon: LayoutDashboard,
        onRun: () => {
          onSelectView('dashboard');
          onSelectDashboardTab('overview');
        },
      },
      {
        id: 'nav-dash-design',
        group: 'Dashboard & Repository',
        label: 'Dashboard / Design & Run',
        hint: 'assemble suite and run inline',
        icon: Play,
        iconColor: 'text-emerald-500',
        onRun: () => {
          onSelectView('dashboard');
          onSelectDashboardTab('design');
        },
      },
      {
        id: 'nav-repo-suites',
        group: 'Dashboard & Repository',
        label: 'Repository / Evaluation Suites',
        hint: 'folders · tags',
        icon: FolderKanban,
        iconColor: 'text-blue-500',
        onRun: () => onSelectView('repo-suites'),
      },
      {
        id: 'nav-repo-tests',
        group: 'Dashboard & Repository',
        label: 'Repository / Test Cases',
        hint: 'folders · tags',
        icon: FlaskConical,
        iconColor: 'text-emerald-500',
        onRun: () => onSelectView('repo-tests'),
      },
      {
        id: 'nav-repo-prompts',
        group: 'Dashboard & Repository',
        label: 'Repository / Prompts',
        hint: 'folders · tags',
        icon: FileText,
        iconColor: 'text-violet-500',
        onRun: () => onSelectView('repo-prompts'),
      },
      {
        id: 'nav-repo-models',
        group: 'Dashboard & Repository',
        label: 'Repository / Models & Endpoints',
        hint: 'gemini · openai-compatible',
        icon: Cpu,
        iconColor: 'text-cyan-500',
        onRun: () => onSelectView('repo-models'),
      },
      {
        id: 'nav-repo-assertions',
        group: 'Dashboard & Repository',
        label: 'Repository / Global Assertions',
        hint: 'guardrails · presets',
        icon: ShieldCheck,
        iconColor: 'text-amber-500',
        onRun: () => onSelectView('repo-assertions'),
      },
      // Tools
      {
        id: 'nav-results',
        group: 'Tools',
        label: 'Eval Matrix / Results',
        hint: 'eval',
        icon: Table2,
        iconColor: 'text-blue-500',
        onRun: () => {
          onSelectView('matrix');
          onSelectMatrixSubTab('results');
        },
      },
      {
        id: 'nav-prompts',
        group: 'Tools',
        label: 'Eval Matrix / Prompts Editor',
        hint: 'prompts',
        icon: FileCode2,
        iconColor: 'text-blue-500',
        onRun: () => {
          onSelectView('matrix');
          onSelectMatrixSubTab('prompts');
        },
      },
      {
        id: 'nav-config',
        group: 'Tools',
        label: 'Eval Matrix / Models & Assertions',
        hint: 'providers · defaultTest',
        icon: Sliders,
        iconColor: 'text-blue-500',
        onRun: () => {
          onSelectView('matrix');
          onSelectMatrixSubTab('config');
        },
      },
      {
        id: 'nav-analytics',
        group: 'Tools',
        label: 'Analytics & Telemetry',
        hint: 'metrics',
        icon: BarChart3,
        iconColor: 'text-cyan-500',
        onRun: () => onSelectView('analytics'),
      },
      {
        id: 'nav-redteam',
        group: 'Tools',
        label: 'Red-Team Scanner',
        hint: 'redteam',
        icon: ShieldAlert,
        iconColor: 'text-rose-500',
        onRun: () => onSelectView('redteam'),
      },
      {
        id: 'nav-yaml',
        group: 'Tools',
        label: 'Config & YAML Studio',
        hint: 'validate',
        icon: FileCode2,
        iconColor: 'text-amber-500',
        onRun: () => onSelectView('yaml'),
      },
      {
        id: 'nav-history',
        group: 'Tools',
        label: 'Run History & Diff Studio',
        hint: 'view',
        icon: GitCompare,
        iconColor: 'text-violet-500',
        onRun: () => onSelectView('history'),
      },
      // Suites
      ...suites.map<CommandItem>((s) => ({
        id: `suite-${s.id}`,
        group: 'Suites',
        label: s.name,
        hint: `${s.prompts.length} prompts · ${s.tests.length} tests${s.id === activeSuiteId ? ' · Active' : ''}`,
        icon: FolderKanban,
        onRun: () => onSelectSuite(s.id),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint || '').toLowerCase().includes(q)
    );
  }, [
    isRunning,
    isDark,
    matrixViewMode,
    suites,
    activeSuiteId,
    query,
    onStopEval,
    onRunEval,
    onOpenTestGenerator,
    onToggleMatrixViewMode,
    onToggleCopilot,
    onCreateSuite,
    onToggleTheme,
    onClearCache,
    onOpenShortcuts,
    onSelectView,
    onSelectDashboardTab,
    onSelectMatrixSubTab,
    onSelectSuite,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const groups: Array<'Actions' | 'Dashboard & Repository' | 'Tools' | 'Suites'> = [
    'Actions',
    'Dashboard & Repository',
    'Tools',
    'Suites',
  ];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (commands.length ? (i + 1) % commands.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (commands.length ? (i - 1 + commands.length) % commands.length : 0));
    } else if (e.key === 'Enter' && commands[activeIndex]) {
      e.preventDefault();
      commands[activeIndex].onRun();
      onClose();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let flatIdx = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] shadow-2xl overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-3.5 h-12 border-b border-zinc-200 dark:border-zinc-800">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, view, or suite name..."
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
          />
          <kbd className="text-[10px] font-mono text-zinc-400 border border-zinc-200 dark:border-zinc-700 rounded px-1.5 py-0.5">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto py-2">
          {commands.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No matching commands found.
            </div>
          ) : (
            groups.map((groupName) => {
              const groupItems = commands.filter((c) => c.group === groupName);
              if (groupItems.length === 0) return null;
              return (
                <div key={groupName} className="mb-1 last:mb-0">
                  <div className="px-3.5 py-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {groupName}
                  </div>
                  {groupItems.map((item) => {
                    flatIdx += 1;
                    const idx = flatIdx;
                    const Icon = item.icon;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          item.onRun();
                          onClose();
                        }}
                        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-[13px] transition-colors ${
                          isActive
                            ? 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-50'
                            : 'text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              item.iconColor || 'text-zinc-400 dark:text-zinc-500'
                            }`}
                          />
                          <span className="truncate font-medium">{item.label}</span>
                          {item.hint && (
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                              {item.hint}
                            </span>
                          )}
                        </span>

                        {item.shortcut ? (
                          <kbd className="text-[10px] font-mono text-zinc-400 border border-zinc-200 dark:border-zinc-700 rounded px-1.5 py-0.5 shrink-0">
                            {item.shortcut}
                          </kbd>
                        ) : isActive ? (
                          <CornerDownLeft className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] flex items-center justify-between text-[11px] text-zinc-400">
          <span>↑↓ Navigate · Enter Execute</span>
          <span>? Keyboard shortcuts</span>
        </div>
      </div>
    </div>
  );
}

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_LIST = [
  { keys: '⌘K / Ctrl+K', desc: 'Open command palette' },
  { keys: 'J / K', desc: 'Move focus down / up across test cases' },
  { keys: 'Enter', desc: 'Inspect focused test output' },
  { keys: 'E', desc: 'Inline edit focused test case & assertions' },
  { keys: 'X', desc: 'Select / deselect focused test case' },
  { keys: 'R', desc: 'Run selected tests (or full suite if none selected)' },
  { keys: 'F', desc: 'Toggle full-screen reader inside output inspector' },
  { keys: '?', desc: 'Toggle keyboard shortcuts reference' },
  { keys: 'Esc', desc: 'Close inspector, command palette, or inline editor' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-display font-semibold text-zinc-900 dark:text-zinc-100">
            <Keyboard className="w-4 h-4 text-zinc-400" />
            <span>Keyboard Shortcuts</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
          {SHORTCUT_LIST.map((item) => (
            <div
              key={item.keys}
              className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
            >
              <span className="text-zinc-600 dark:text-zinc-300">{item.desc}</span>
              <kbd className="font-mono text-[11px] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 rounded px-1.5 py-0.5 whitespace-nowrap shrink-0">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
