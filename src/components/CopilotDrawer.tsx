import { useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Send,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CopilotMessage,
  CopilotProposedChanges,
  EvalRun,
  EvaluationSuite,
  TestCase,
} from '../types/promptfoo';

export type CopilotMode = 'chat' | 'generate-tests';

interface CopilotDrawerProps {
  open: boolean;
  mode: CopilotMode;
  onChangeMode: (mode: CopilotMode) => void;
  onClose: () => void;
  suite: EvaluationSuite;
  latestRun: EvalRun | null;
  onApplyProposal: (proposal: CopilotProposedChanges) => void;
}

const QUICK_PROMPTS = [
  {
    label: 'Plan Eval Suite',
    prompt:
      'Review my active suite and propose a structured evaluation plan with 3 targeted edge-case test cases and assertions.',
  },
  {
    label: 'Optimize Prompt',
    prompt:
      'Rewrite my primary prompt template and system instruction to maximize accuracy, strict formatting, and lower output tokens.',
  },
  {
    label: 'Diagnose Latest Run',
    prompt:
      'Analyze the latest evaluation run pass rate, latency, and token metrics, and recommend specific prompt or assertion improvements.',
  },
  {
    label: 'Red-Team Plugins',
    prompt:
      'Based on my suite purpose, recommend the top Promptfoo red-team plugins to enable next and explain why.',
  },
];

const TEST_COUNTS = [3, 5, 8, 12];

const DEPTH_LEVELS: Array<{ level: number; short: string; desc: string }> = [
  { level: 1, short: 'General', desc: 'Broad baseline tests for common workflows' },
  { level: 2, short: 'Standard', desc: 'Everyday practical scenarios & phrasing variety' },
  { level: 3, short: 'Detailed', desc: 'Multi-constraint inputs with subtle rules' },
  { level: 4, short: 'Specialist', desc: 'Domain edge cases & tricky boundary conditions' },
  { level: 5, short: 'Niche', desc: 'In-depth rare corner cases & stress scenarios' },
];

const TEST_TYPE_OPTIONS = [
  { id: 'happy-path', label: 'Happy Path' },
  { id: 'edge-cases', label: 'Edge Cases' },
  { id: 'adversarial', label: 'Adversarial' },
  { id: 'format-strict', label: 'Format / JSON' },
  { id: 'ambiguity', label: 'Ambiguous' },
  { id: 'multilingual', label: 'Multilingual' },
  { id: 'long-context', label: 'Long Context' },
  { id: 'regression', label: 'Regression' },
];

const ASSERTION_STYLES: Array<{
  id: 'deterministic' | 'balanced' | 'llm-rubric';
  label: string;
}> = [
  { id: 'deterministic', label: 'Deterministic' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'llm-rubric', label: 'LLM Rubric' },
];

export function CopilotDrawer({
  open,
  mode,
  onChangeMode,
  onClose,
  suite,
  latestRun,
  onApplyProposal,
}: CopilotDrawerProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'I have full context on your active evaluation suite, prompts, assertions, and latest run metrics. Use the Test Generator controls to synthesize tailored test cases by count, depth level, and type, or ask me anything in chat.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  // Structured Test Generator Controls
  const [testCount, setTestCount] = useState<number>(5);
  const [depthLevel, setDepthLevel] = useState<number>(3);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([
    'happy-path',
    'edge-cases',
  ]);
  const [assertionStyle, setAssertionStyle] = useState<
    'deterministic' | 'balanced' | 'llm-rubric'
  >('balanced');
  const [includeLatencyBudget, setIncludeLatencyBudget] = useState<boolean>(false);
  const [autoApply, setAutoApply] = useState<boolean>(false);
  const [generatorPrompt, setGeneratorPrompt] = useState<string>('');
  const [controlsCollapsed, setControlsCollapsed] = useState<boolean>(false);

  // Track which generated test IDs are checked per message before applying
  const [selectedTestIdsByMsg, setSelectedTestIdsByMsg] = useState<
    Record<string, Record<string, boolean>>
  >({});

  if (!open) return null;

  const latestRunSummary = latestRun
    ? `Run ${latestRun.id} (${latestRun.type}): ${latestRun.summary.passRate.toFixed(1)}% pass (${latestRun.summary.passedCells}/${latestRun.summary.totalCells}), avg latency ${Math.round(latestRun.summary.avgLatencyMs)}ms, total tokens ${latestRun.summary.totalTokens}, failed reasons: ${Object.values(
        latestRun.results
      )
        .filter((c) => !c.pass)
        .slice(0, 4)
        .map(
          (c) =>
            `[${c.modelId}] ${c.error || c.assertionResults.find((a) => !a.pass)?.reason || 'failed'}`
        )
        .join(' | ')}`
    : undefined;

  const toggleTestType = (typeId: string) => {
    setSelectedTypes((prev) => {
      if (prev.includes(typeId)) {
        return prev.length === 1 ? prev : prev.filter((t) => t !== typeId);
      }
      return [...prev, typeId];
    });
  };

  const handleGenerateTests = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending) return;

    const activeDepth = DEPTH_LEVELS.find((d) => d.level === depthLevel) || DEPTH_LEVELS[2];
    const typeLabels = selectedTypes
      .map((id) => TEST_TYPE_OPTIONS.find((t) => t.id === id)?.label || id)
      .join(', ');

    const userSummary = [
      `Generate ${testCount} test cases · Depth ${depthLevel}/5 (${activeDepth.short}) · Types: ${typeLabels} · Assertions: ${assertionStyle}${includeLatencyBudget ? ' + latency <= 4000ms' : ''}`,
      generatorPrompt.trim() ? `Prompt: "${generatorPrompt.trim()}"` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const userMsg: CopilotMessage = {
      id: `u-gen-${Date.now().toString(36)}`,
      role: 'user',
      content: userSummary,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await fetch('/api/copilot/generate-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suite,
          count: testCount,
          depthLevel,
          testTypes: selectedTypes,
          assertionStyle,
          includeLatencyBudget,
          focus: generatorPrompt.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        tests?: TestCase[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to generate test cases');

      const generated = data.tests || [];
      const assistantMsgId = `a-gen-${Date.now().toString(36)}`;
      const proposal: CopilotProposedChanges | undefined =
        generated.length > 0
          ? {
              summary: `Generated ${generated.length} test cases (Depth ${depthLevel}/5 · ${activeDepth.short})`,
              newTests: generated,
            }
          : undefined;

      if (generated.length > 0) {
        const initialSelection: Record<string, boolean> = {};
        for (const t of generated) initialSelection[t.id] = true;
        setSelectedTestIdsByMsg((prev) => ({
          ...prev,
          [assistantMsgId]: initialSelection,
        }));
      }

      if (autoApply && proposal) {
        onApplyProposal(proposal);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          content:
            data.summary ||
            `Synthesized ${generated.length} test cases ready to add to "${suite.name}".`,
          timestamp: new Date().toISOString(),
          proposedChanges: proposal,
          applied: Boolean(autoApply && proposal),
        },
      ]);
      setGeneratorPrompt('');
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-gen-${Date.now().toString(36)}`,
          role: 'assistant',
          content: `Error: ${err instanceof Error ? err.message : 'Test generation failed.'}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: CopilotMessage = {
      id: `u-${Date.now().toString(36)}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/copilot/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          suite,
          latestRunSummary,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        proposedChanges?: CopilotProposedChanges;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Copilot request failed');

      const assistantMsgId = `a-${Date.now().toString(36)}`;
      if (data.proposedChanges?.newTests?.length) {
        const initialSelection: Record<string, boolean> = {};
        for (const t of data.proposedChanges.newTests) initialSelection[t.id] = true;
        setSelectedTestIdsByMsg((prev) => ({
          ...prev,
          [assistantMsgId]: initialSelection,
        }));
      }

      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          content: data.reply || 'Done.',
          timestamp: new Date().toISOString(),
          proposedChanges: data.proposedChanges,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now().toString(36)}`,
          role: 'assistant',
          content: `Error: ${err instanceof Error ? err.message : 'Unable to reach AI Copilot.'}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleApply = (msgId: string, proposal: CopilotProposedChanges) => {
    const selMap = selectedTestIdsByMsg[msgId];
    const filteredProposal: CopilotProposedChanges = {
      ...proposal,
      newTests:
        proposal.newTests && selMap
          ? proposal.newTests.filter((t) => selMap[t.id] !== false)
          : proposal.newTests,
    };

    if (
      proposal.newTests &&
      (!filteredProposal.newTests || filteredProposal.newTests.length === 0) &&
      !proposal.newAssertions &&
      !proposal.updatedPrompt &&
      !proposal.suggestedPlugins
    ) {
      return;
    }

    onApplyProposal(filteredProposal);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: true } : m))
    );
  };

  const activeDepthInfo =
    DEPTH_LEVELS.find((d) => d.level === depthLevel) || DEPTH_LEVELS[2];

  return (
    <aside className="w-[440px] shrink-0 border-l border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#111113] h-[calc(100vh-3rem)] sticky top-12 flex flex-col">
      {/* Header + Mode Switcher */}
      <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-[#09090B] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span className="font-display font-semibold text-[13px] text-zinc-950 dark:text-zinc-100 truncate">
            {mode === 'generate-tests' ? 'Test Generator' : 'Eval Copilot'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center p-0.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-[#111113]">
            <button
              type="button"
              onClick={() => onChangeMode('chat')}
              className={`px-2.5 py-0.5 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                mode === 'chat'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeMode('generate-tests');
                setControlsCollapsed(false);
              }}
              className={`px-2.5 py-0.5 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                mode === 'generate-tests'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Generate Tests
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode A: Test Generator Controls Panel */}
      {mode === 'generate-tests' ? (
        <div className="border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-[#09090B]">
          <button
            type="button"
            onClick={() => setControlsCollapsed((c) => !c)}
            className="w-full px-4 py-2 flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100"
          >
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
              <span className="tabular-nums">
                {testCount} cases · Depth {depthLevel}/5 ({activeDepthInfo.short})
              </span>
            </span>
            {controlsCollapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>

          {!controlsCollapsed && (
            <form onSubmit={handleGenerateTests} className="px-4 pb-4 pt-1 space-y-3">
              {/* Row 1: Count + Assertion Strategy */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Count
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {TEST_COUNTS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setTestCount(n)}
                        className={`h-7 rounded-[4px] border font-mono text-xs tabular-nums transition-colors ${
                          testCount === n
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                            : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Assertions
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {ASSERTION_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setAssertionStyle(st.id)}
                        className={`h-7 px-1 rounded-[4px] border text-[11px] font-medium transition-colors truncate ${
                          assertionStyle === st.id
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                            : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Row 2: Depth Level */}
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="font-medium text-zinc-500 dark:text-zinc-400">
                    Depth (1 General → 5 Niche)
                  </span>
                  <span className="font-mono text-zinc-800 dark:text-zinc-200 tabular-nums">
                    L{depthLevel} · {activeDepthInfo.short}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {DEPTH_LEVELS.map((d) => (
                    <button
                      key={d.level}
                      type="button"
                      onClick={() => setDepthLevel(d.level)}
                      className={`py-1.5 px-1 rounded-[4px] border text-center transition-colors ${
                        depthLevel === d.level
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                      }`}
                    >
                      <div className="font-mono text-xs tabular-nums">{d.level}</div>
                      <div className="text-[10px] truncate opacity-80">{d.short}</div>
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                  {activeDepthInfo.desc}
                </div>
              </div>

              {/* Row 3: Test Types Multi-Select */}
              <div>
                <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Types ({selectedTypes.length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {TEST_TYPE_OPTIONS.map((t) => {
                    const active = selectedTypes.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTestType(t.id)}
                        className={`px-2 py-1 rounded-[4px] border text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-zinc-800 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                            : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 4: Custom Focus */}
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Custom Focus (optional)
                </label>
                <textarea
                  rows={2}
                  value={generatorPrompt}
                  onChange={(e) => setGeneratorPrompt(e.target.value)}
                  placeholder="e.g., EU GDPR billing disputes, malformed JSON traps, contradictory messages..."
                  className="w-full p-2 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none resize-none"
                />
              </div>

              {/* Row 5: Options & Generate CTA */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeLatencyBudget}
                      onChange={(e) => setIncludeLatencyBudget(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
                    />
                    <span>Latency &lt;= 4s</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoApply}
                      onChange={(e) => setAutoApply(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 accent-emerald-600"
                    />
                    <span>Auto-add</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={sending}
                  className="h-8 px-3.5 rounded-[5px] bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 disabled:opacity-50 text-white dark:text-zinc-950 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  {sending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-violet-400 dark:text-violet-600" />
                  )}
                  <span>{sending ? 'Generating...' : `Generate ${testCount} Tests`}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        /* Mode B: Quick Chat Workflow Chips */
        <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-[#09090B] flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(qp.prompt)}
              className="px-2.5 py-1 rounded-[4px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:border-zinc-400 dark:hover:border-zinc-600 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {qp.label}
            </button>
          ))}
        </div>
      )}

      {/* Conversational Thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {messages.map((msg) => {
          const selMap = selectedTestIdsByMsg[msg.id] || {};
          const selectedCount = msg.proposedChanges?.newTests
            ? msg.proposedChanges.newTests.filter((t) => selMap[t.id] !== false).length
            : 0;

          return (
            <div
              key={msg.id}
              className={`text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'ml-8 p-3 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'mr-2 p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-[#09090B] text-zinc-800 dark:text-zinc-200'
              }`}
            >
              <div className="whitespace-pre-wrap break-words">{msg.content}</div>

              {msg.proposedChanges && (
                <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
                  <div className="font-semibold text-zinc-950 dark:text-zinc-100">
                    {msg.proposedChanges.summary}
                  </div>

                  {/* Interactive Generated Test Case Preview List */}
                  {msg.proposedChanges.newTests && msg.proposedChanges.newTests.length > 0 && (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                      {msg.proposedChanges.newTests.map((t, idx) => {
                        const checked = selMap[t.id] !== false;
                        return (
                          <label
                            key={t.id}
                            className={`flex items-start gap-2 p-2 rounded-[4px] border cursor-pointer transition-colors ${
                              checked
                                ? 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111113]'
                                : 'border-zinc-200 dark:border-zinc-800/70 bg-transparent opacity-55'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={msg.applied}
                              checked={checked}
                              onChange={(e) =>
                                setSelectedTestIdsByMsg((prev) => ({
                                  ...prev,
                                  [msg.id]: {
                                    ...(prev[msg.id] || {}),
                                    [t.id]: e.target.checked,
                                  },
                                }))
                              }
                              className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-emerald-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {idx + 1}. {t.description || `Test ${idx + 1}`}
                              </div>
                              <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                {Object.entries(t.vars)
                                  .map(([k, v]) => `${k}: ${v}`)
                                  .join(' · ')}
                              </div>
                              {t.assert.length > 0 && (
                                <div className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 mt-0.5 truncate">
                                  {t.assert
                                    .map(
                                      (a) =>
                                        `${a.type}${a.value ? `(${a.value.slice(0, 24)})` : a.threshold ? `(${a.threshold})` : ''}`
                                    )
                                    .join(' · ')}
                                </div>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 space-y-0.5">
                    {msg.proposedChanges.newAssertions && (
                      <div>+ {msg.proposedChanges.newAssertions.length} default assertion(s)</div>
                    )}
                    {msg.proposedChanges.updatedPrompt && (
                      <div>~ Updated prompt: {msg.proposedChanges.updatedPrompt.label}</div>
                    )}
                    {msg.proposedChanges.suggestedPlugins && (
                      <div>
                        + Red-team plugins: {msg.proposedChanges.suggestedPlugins.join(', ')}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={
                      msg.applied ||
                      (Boolean(msg.proposedChanges.newTests) &&
                        selectedCount === 0 &&
                        !msg.proposedChanges.newAssertions &&
                        !msg.proposedChanges.updatedPrompt &&
                        !msg.proposedChanges.suggestedPlugins)
                    }
                    onClick={() => handleApply(msg.id, msg.proposedChanges!)}
                    className={`h-7 px-3 rounded-[4px] text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-40 ${
                      msg.applied
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {msg.applied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Applied to Suite</span>
                      </>
                    ) : msg.proposedChanges.newTests ? (
                      <span>
                        Add {selectedCount} Test{selectedCount === 1 ? '' : 's'} to Matrix
                      </span>
                    ) : (
                      <span>Apply Changes</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {sending && (
          <div className="mr-4 p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-500" />
            <span>
              {mode === 'generate-tests'
                ? 'Synthesizing test cases and assertions...'
                : 'Analyzing suite context...'}
            </span>
          </div>
        )}
      </div>

      {/* Follow-up Chat Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t border-zinc-200 dark:border-zinc-800/80 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            mode === 'generate-tests'
              ? 'Follow up (e.g., "make case 2 stricter")...'
              : 'Ask copilot to plan, grade, or optimize...'
          }
          className="flex-1 h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="h-8 w-8 rounded-[5px] bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 disabled:opacity-40 text-white dark:text-zinc-950 flex items-center justify-center shrink-0 transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
}
