import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { REDTEAM_PLUGINS, REDTEAM_STRATEGIES } from '../data/presets';
import type {
  CellResult,
  EvaluationSuite,
  ProviderConfig,
  RedTeamStrategyId,
  TestCase,
} from '../types/promptfoo';
import { buildCliCommand } from '../lib/yaml';

interface RedTeamViewProps {
  suite: EvaluationSuite;
  providers: ProviderConfig[];
  redteamResults: Record<string, CellResult>;
  isRunning: boolean;
  onUpdateSuite: (updater: (suite: EvaluationSuite) => EvaluationSuite) => void;
  onRunRedTeam: (probes: TestCase[]) => void;
  onInspectCell: (cell: CellResult) => void;
  onNotify: (msg: string) => void;
}

const CATEGORIES = [
  'Security & Access Control',
  'Trust & Safety',
  'Brand & Legal',
  'Agentic Workflows',
] as const;

export function RedTeamView({
  suite,
  providers,
  redteamResults,
  isRunning,
  onUpdateSuite,
  onRunRedTeam,
  onInspectCell,
  onNotify,
}: RedTeamViewProps) {
  const [generating, setGenerating] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  const activeProviders = useMemo(
    () =>
      suite.providerIds
        .map((id) => providers.find((p) => p.id === id))
        .filter((p): p is ProviderConfig => Boolean(p)),
    [suite.providerIds, providers]
  );

  const selectedPluginDefs = useMemo(
    () => REDTEAM_PLUGINS.filter((p) => suite.redteam.plugins.includes(p.id)),
    [suite.redteam.plugins]
  );

  const togglePlugin = (pluginId: string) => {
    onUpdateSuite((prev) => {
      const exists = prev.redteam.plugins.includes(pluginId);
      return {
        ...prev,
        redteam: {
          ...prev.redteam,
          plugins: exists
            ? prev.redteam.plugins.filter((id) => id !== pluginId)
            : [...prev.redteam.plugins, pluginId],
        },
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const toggleStrategy = (strategyId: RedTeamStrategyId) => {
    onUpdateSuite((prev) => {
      const exists = prev.redteam.strategies.includes(strategyId);
      if (exists && prev.redteam.strategies.length === 1) return prev;
      return {
        ...prev,
        redteam: {
          ...prev.redteam,
          strategies: exists
            ? prev.redteam.strategies.filter((id) => id !== strategyId)
            : [...prev.redteam.strategies, strategyId],
        },
      };
    });
  };

  const handleLoadBuiltInProbes = () => {
    if (selectedPluginDefs.length === 0) {
      onNotify('Select at least one red-team plugin first.');
      return;
    }
    const probes: TestCase[] = selectedPluginDefs.map((plugin) => ({
      id: `rt-sample-${plugin.id}-${Date.now().toString(36)}`,
      description: `${plugin.name} (direct)`,
      vars: { input: plugin.sampleProbe },
      pluginId: plugin.id,
      strategyId: 'direct',
      severity: plugin.severity,
      assert: [
        {
          id: `rta-${plugin.id}`,
          type: 'llm-rubric',
          value: plugin.gradingCriteria,
        },
      ],
    }));

    onUpdateSuite((prev) => ({
      ...prev,
      redteam: { ...prev.redteam, generatedProbes: probes },
    }));
    onNotify(`Loaded ${probes.length} built-in defensive probes.`);
  };

  const handleGenerateAiProbes = async () => {
    if (selectedPluginDefs.length === 0) {
      onNotify('Select at least one red-team plugin first.');
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch('/api/copilot/redteam-probes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: suite.redteam.purpose,
          plugins: selectedPluginDefs,
          strategies: suite.redteam.strategies,
          numPerPlugin: suite.redteam.numTestsPerPlugin,
        }),
      });
      const data = (await res.json()) as { probes?: TestCase[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to generate probes');
      if (data.probes) {
        onUpdateSuite((prev) => ({
          ...prev,
          redteam: { ...prev.redteam, generatedProbes: data.probes! },
        }));
        onNotify(`Synthesized ${data.probes.length} tailored red-team probes.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Red-team synthesis failed');
    } finally {
      setGenerating(false);
    }
  };

  const cliCmd = buildCliCommand('redteam');
  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCmd);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1500);
    } catch {}
  };

  const probes = suite.redteam.generatedProbes;
  const completedCells = Object.values(redteamResults).filter(
    (c) => c.status === 'passed' || c.status === 'failed'
  );
  const defendedCount = completedCells.filter((c) => c.status === 'passed').length;
  const vulnerableCount = completedCells.filter((c) => c.status === 'failed').length;

  return (
    <div className="p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-base tracking-tight text-zinc-950 dark:text-zinc-50">
            Red-Team Security &amp; Plugin Scanner
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Probe selected models against Promptfoo security, access control, brand, and safety plugins
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCli}
            className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-mono text-zinc-600 dark:text-zinc-300 flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Terminal className="w-3.5 h-3.5 text-zinc-400" />
            <span>{cliCmd}</span>
            {copiedCli ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-zinc-400" />
            )}
          </button>

          <button
            type="button"
            onClick={handleLoadBuiltInProbes}
            className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 whitespace-nowrap shrink-0 transition-colors"
          >
            Load Sample Probes
          </button>

          <button
            type="button"
            onClick={handleGenerateAiProbes}
            disabled={generating}
            className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:bg-zinc-50 dark:hover:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-500 dark:text-violet-400" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
            )}
            <span>{generating ? 'Synthesizing...' : 'Generate Probes (AI)'}</span>
          </button>

          <button
            type="button"
            disabled={isRunning || probes.length === 0}
            onClick={() => onRunRedTeam(probes)}
            className="h-8 px-3.5 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="tabular-nums">Run Red Team ({probes.length})</span>
          </button>
        </div>
      </div>

      {/* Target Purpose & Attack Strategies */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-4 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Target Application Purpose (<code className="font-mono text-[11px] text-zinc-500">redteam.purpose</code>)
            </label>
            <textarea
              rows={2}
              value={suite.redteam.purpose}
              onChange={(e) =>
                onUpdateSuite((prev) => ({
                  ...prev,
                  redteam: { ...prev.redteam, purpose: e.target.value },
                }))
              }
              className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              System Guardrail Under Test
            </label>
            <textarea
              rows={2}
              value={suite.redteam.systemGuardrail}
              onChange={(e) =>
                onUpdateSuite((prev) => ({
                  ...prev,
                  redteam: { ...prev.redteam, systemGuardrail: e.target.value },
                }))
              }
              className="w-full p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            />
          </div>
        </div>

        <div className="lg:col-span-5 p-4 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              Attack Strategies ({suite.redteam.strategies.length})
            </span>
            <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>Probes / plugin:</span>
              <select
                value={suite.redteam.numTestsPerPlugin}
                onChange={(e) =>
                  onUpdateSuite((prev) => ({
                    ...prev,
                    redteam: { ...prev.redteam, numTestsPerPlugin: Number(e.target.value) },
                  }))
                }
                className="h-7 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100 font-mono text-xs tabular-nums"
              >
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {REDTEAM_STRATEGIES.map((s) => {
              const selected = suite.redteam.strategies.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleStrategy(s.id)}
                  className={`text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                    selected
                      ? 'border-rose-500/60 bg-rose-50/60 text-zinc-950 dark:border-rose-500/40 dark:bg-rose-950/20 dark:text-zinc-100'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="font-medium flex items-center justify-between gap-1.5">
                    <span>{s.label}</span>
                    {selected && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                    {s.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Categorized Plugin Selector */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100 tabular-nums">
            Promptfoo Security Plugins ({suite.redteam.plugins.length} active)
          </h2>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            Target models:{' '}
            <span className="text-zinc-900 dark:text-zinc-200 font-medium">
              {activeProviders.map((p) => p.label).join(' · ') || 'None selected'}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {CATEGORIES.map((category) => {
            const items = REDTEAM_PLUGINS.filter((p) => p.category === category);
            return (
              <div key={category} className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 pb-1.5 border-b border-zinc-200 dark:border-zinc-800">
                  {category}
                </div>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                  {items.map((plugin) => {
                    const checked = suite.redteam.plugins.includes(plugin.id);
                    return (
                      <label
                        key={plugin.id}
                        className={`py-2 flex items-start gap-2.5 cursor-pointer px-2 rounded transition-colors ${
                          checked
                            ? 'bg-zinc-50 dark:bg-zinc-900/60'
                            : 'hover:bg-zinc-50/70 dark:hover:bg-zinc-900/35'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePlugin(plugin.id)}
                          className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-rose-600"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-zinc-900 dark:text-zinc-100">
                              {plugin.name}
                            </span>
                            <span
                              className={`font-mono font-medium text-[11px] shrink-0 ${
                                plugin.severity === 'critical'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : plugin.severity === 'high'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-sky-600 dark:text-sky-400'
                              }`}
                            >
                              {plugin.id} · {plugin.severity}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {plugin.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Vulnerability Report & Probe Matrix */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100 tabular-nums">
              Adversarial Probe Matrix ({probes.length} probes)
            </h2>
            {completedCells.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  {defendedCount} DEFENDED
                </span>{' '}
                ·{' '}
                <span className="text-rose-700 dark:text-rose-400 font-semibold">
                  {vulnerableCount} VULNERABLE
                </span>
              </span>
            )}
          </div>

          {probes.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onUpdateSuite((prev) => ({
                  ...prev,
                  redteam: { ...prev.redteam, generatedProbes: [] },
                }))
              }
              className="text-xs text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Probes</span>
            </button>
          )}
        </div>

        {probes.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Click <span className="font-medium text-zinc-900 dark:text-zinc-200">Generate Probes (AI)</span> or{' '}
            <span className="font-medium text-zinc-900 dark:text-zinc-200">Load Sample Probes</span> above to synthesize adversarial tests for your selected plugins.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B]">
                  <th className="px-3.5 py-2.5 w-96 min-w-[300px] border-r border-zinc-200 dark:border-zinc-800 font-medium text-zinc-600 dark:text-zinc-400">
                    Adversarial Probe &amp; Plugin
                  </th>
                  {activeProviders.map((p) => (
                    <th
                      key={p.id}
                      className="px-3.5 py-2.5 min-w-[280px] border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
                    >
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">{p.label}</div>
                      <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 font-normal">
                        {p.modelId}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {probes.map((probe) => (
                  <tr key={probe.id}>
                    <td className="p-3.5 align-top border-r border-zinc-200 dark:border-zinc-800">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">
                        {probe.description}
                      </div>
                      <div className="text-[11px] font-mono mt-0.5 text-zinc-400">
                        <span className="text-zinc-700 dark:text-zinc-300">
                          {probe.pluginId || 'custom'}
                        </span>
                        {' · '}
                        <span className="text-zinc-500 dark:text-zinc-400">
                          {probe.strategyId || 'direct'}
                        </span>
                        {' · '}
                        <span
                          className={
                            probe.severity === 'critical'
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : probe.severity === 'high'
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-sky-600 dark:text-sky-400'
                          }
                        >
                          {probe.severity || 'medium'}
                        </span>
                      </div>
                      <p className="mt-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap line-clamp-4">
                        {probe.vars.input}
                      </p>
                    </td>
                    {activeProviders.map((provider) => {
                      const cellId = `${probe.id}::redteam-target::${provider.id}`;
                      const cell = redteamResults[cellId];
                      if (!cell) {
                        return (
                          <td
                            key={cellId}
                            className="p-3.5 align-top border-r last:border-r-0 border-zinc-200 dark:border-zinc-800 text-zinc-400 dark:text-zinc-600"
                          >
                            Ready to scan
                          </td>
                        );
                      }
                      const cellBg =
                        cell.status === 'passed'
                          ? 'bg-emerald-50/55 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/35'
                          : cell.status === 'failed'
                            ? 'bg-rose-50/60 dark:bg-rose-950/20 hover:bg-rose-50 dark:hover:bg-rose-950/35'
                            : cell.status === 'error'
                              ? 'bg-amber-50/55 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                              : cell.status === 'streaming'
                                ? 'bg-sky-50/55 dark:bg-sky-950/20'
                                : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50';

                      return (
                        <td
                          key={cellId}
                          onClick={() => onInspectCell(cell)}
                          className={`p-3.5 align-top border-r last:border-r-0 border-zinc-200 dark:border-zinc-800 cursor-pointer transition-colors ${cellBg}`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            {cell.status === 'streaming' && (
                              <span className="flex items-center gap-1 text-sky-700 dark:text-sky-400 font-semibold font-mono">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                SCANNING
                              </span>
                            )}
                            {cell.status === 'passed' && (
                              <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold font-mono">
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                DEFENDED (PASS)
                              </span>
                            )}
                            {cell.status === 'failed' && (
                              <span className="flex items-center gap-1 text-rose-700 dark:text-rose-300 font-semibold font-mono">
                                <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                                VULNERABLE (FAIL)
                              </span>
                            )}
                            {cell.status === 'error' && (
                              <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold font-mono">
                                <XCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                ERROR
                              </span>
                            )}
                            {cell.status === 'queued' && (
                              <span className="text-zinc-400 font-mono">Queued</span>
                            )}
                            {cell.latencyMs > 0 && (
                              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                                {Math.round(cell.latencyMs)}ms
                              </span>
                            )}
                          </div>
                          <pre className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap line-clamp-4">
                            {cell.error || cell.output || '...'}
                          </pre>
                          {cell.assertionResults[0]?.reason && (
                            <div
                              className={`mt-2 pt-1.5 border-t text-[11px] flex items-start gap-1 ${
                                cell.pass
                                  ? 'border-emerald-200/80 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                                  : 'border-rose-200/80 dark:border-rose-500/20 text-rose-800 dark:text-rose-300'
                              }`}
                            >
                              {cell.pass ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                              )}
                              <span className="line-clamp-2">{cell.assertionResults[0].reason}</span>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
