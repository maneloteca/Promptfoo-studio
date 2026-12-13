import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Play } from 'lucide-react';
import type { CellResult, EvalRun } from '../types/promptfoo';
import { downloadTextFile, exportRunToCsv } from '../lib/storage';

interface AnalyticsViewProps {
  runs: EvalRun[];
  liveResults: Record<string, CellResult>;
  isDark: boolean;
  onRunEval: () => void;
}

export function AnalyticsView({ runs, liveResults, isDark, onRunEval }: AnalyticsViewProps) {
  const [scope, setScope] = useState<string>('latest');

  const activeCells = useMemo(() => {
    if (scope === 'all') {
      return runs.flatMap((r) => Object.values(r.results)).filter((c) => c.status !== 'queued');
    }
    if (scope === 'latest') {
      const live = Object.values(liveResults).filter(
        (c) => c.status !== 'queued' && c.status !== 'streaming'
      );
      if (live.length > 0) return live;
      if (runs[0]) return Object.values(runs[0].results);
      return [];
    }
    const found = runs.find((r) => r.id === scope);
    return found ? Object.values(found.results) : [];
  }, [scope, runs, liveResults]);

  const selectedRunObj = useMemo(() => {
    if (scope === 'latest') return runs[0] || null;
    return runs.find((r) => r.id === scope) || null;
  }, [scope, runs]);

  const kpis = useMemo(() => {
    const total = activeCells.length;
    const passed = activeCells.filter((c) => c.status === 'passed').length;
    const latencies = activeCells
      .filter((c) => c.latencyMs > 0)
      .map((c) => c.latencyMs)
      .sort((a, b) => a - b);
    const avgLatency =
      latencies.length > 0 ? latencies.reduce((s, v) => s + v, 0) / latencies.length : 0;
    const p95Latency =
      latencies.length > 0
        ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))]
        : 0;
    const totalTokens = activeCells.reduce((s, c) => s + c.totalTokens, 0);
    const totalCost = activeCells.reduce((s, c) => s + c.estimatedCostUsd, 0);
    const tpsList = activeCells.filter((c) => c.tokensPerSecond > 0).map((c) => c.tokensPerSecond);
    const avgTps = tpsList.length > 0 ? tpsList.reduce((s, v) => s + v, 0) / tpsList.length : 0;

    return {
      total,
      passed,
      passRate: total > 0 ? (passed / total) * 100 : 0,
      avgLatency,
      p95Latency,
      totalTokens,
      totalCost,
      avgTps,
    };
  }, [activeCells]);

  const modelBreakdown = useMemo(() => {
    const groups = new Map<
      string,
      {
        label: string;
        modelId: string;
        cells: CellResult[];
      }
    >();
    for (const c of activeCells) {
      const key = `${c.providerId}`;
      const existing = groups.get(key) || {
        label: c.providerLabel,
        modelId: c.modelId,
        cells: [],
      };
      existing.cells.push(c);
      groups.set(key, existing);
    }

    return Array.from(groups.values()).map((g) => {
      const count = g.cells.length;
      const passed = g.cells.filter((c) => c.status === 'passed').length;
      const latencies = g.cells
        .filter((c) => c.latencyMs > 0)
        .map((c) => c.latencyMs)
        .sort((a, b) => a - b);
      const ttfts = g.cells.filter((c) => c.ttftMs !== null).map((c) => c.ttftMs as number);
      const avgLatency =
        latencies.length > 0 ? latencies.reduce((s, v) => s + v, 0) / latencies.length : 0;
      const p95Latency =
        latencies.length > 0
          ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))]
          : 0;
      const avgTtft = ttfts.length > 0 ? ttfts.reduce((s, v) => s + v, 0) / ttfts.length : 0;
      const promptTokens = g.cells.reduce((s, c) => s + c.promptTokens, 0);
      const completionTokens = g.cells.reduce((s, c) => s + c.completionTokens, 0);
      const thinkingTokens = g.cells.reduce((s, c) => s + c.thinkingTokens, 0);
      const totalTokens = g.cells.reduce((s, c) => s + c.totalTokens, 0);
      const totalCost = g.cells.reduce((s, c) => s + c.estimatedCostUsd, 0);
      const tpsArr = g.cells.filter((c) => c.tokensPerSecond > 0).map((c) => c.tokensPerSecond);
      const avgTps = tpsArr.length > 0 ? tpsArr.reduce((s, v) => s + v, 0) / tpsArr.length : 0;

      return {
        name: g.label,
        modelId: g.modelId,
        count,
        passRate: count > 0 ? Math.round((passed / count) * 100) : 0,
        avgLatency: Math.round(avgLatency),
        p95Latency: Math.round(p95Latency),
        avgTtft: Math.round(avgTtft),
        promptTokens,
        completionTokens,
        thinkingTokens,
        totalTokens,
        totalCost,
        avgTps,
      };
    });
  }, [activeCells]);

  const gridStroke = isDark ? '#27272A' : '#E4E4E7';
  const tickColor = isDark ? '#A1A1AA' : '#71717A';
  const tooltipStyle = {
    backgroundColor: isDark ? '#111113' : '#FFFFFF',
    borderColor: isDark ? '#27272A' : '#E4E4E7',
    color: isDark ? '#F4F4F5' : '#09090B',
    fontSize: '12px',
    borderRadius: '5px',
  };

  if (activeCells.length === 0) {
    return (
      <div className="p-12 max-w-xl mx-auto mt-12 text-center border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113]">
        <h2 className="font-display font-semibold text-base text-zinc-950 dark:text-zinc-100">
          No telemetry captured yet
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 max-w-md mx-auto">
          Run an evaluation matrix to measure live TTFT, p95 latency, token breakdown, throughput,
          and estimated cost across models.
        </p>
        <button
          type="button"
          onClick={onRunEval}
          className="mt-5 h-8 px-4 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
        >
          <Play className="w-3 h-3 fill-current" />
          <span>Run Evaluation Matrix</span>
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Scope Bar & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-base text-zinc-950 dark:text-zinc-100">
            Token Usage &amp; Latency Analytics
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
            Analyzing {kpis.total} evaluated cells across {modelBreakdown.length} providers
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="h-8 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs text-zinc-800 dark:text-zinc-200"
          >
            <option value="latest">Latest Run</option>
            <option value="all">All Recorded Runs ({runs.length})</option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.suiteName} · {new Date(r.createdAt).toLocaleTimeString()} ({Math.round(r.summary.passRate)}%)
              </option>
            ))}
          </select>

          {selectedRunObj && (
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `promptfoo-metrics-${selectedRunObj.id}.csv`,
                  exportRunToCsv(selectedRunObj),
                  'text/csv'
                )
              }
              className="h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Flat Hairline 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
        <div className="p-4">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Assertion Pass Rate</div>
          <div
            className={`mt-1.5 text-2xl font-display font-semibold tabular-nums ${
              kpis.passRate >= 80
                ? 'text-emerald-600 dark:text-emerald-400'
                : kpis.passRate >= 50
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {kpis.passRate.toFixed(1)}%
          </div>
          <div className="mt-2 h-[3px] w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full ${
                kpis.passRate >= 80
                  ? 'bg-emerald-500'
                  : kpis.passRate >= 50
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
              }`}
              style={{ width: `${Math.max(4, kpis.passRate)}%` }}
            />
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-1.5">
            {kpis.passed} / {kpis.total} passed
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Latency (Avg / p95)</div>
          <div className="mt-1.5 text-2xl font-display font-semibold tabular-nums text-zinc-950 dark:text-zinc-100">
            {Math.round(kpis.avgLatency)}ms
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-2">
            p95 {Math.round(kpis.p95Latency)}ms
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Total Tokens &amp; Speed</div>
          <div className="mt-1.5 text-2xl font-display font-semibold tabular-nums text-zinc-950 dark:text-zinc-100">
            {kpis.totalTokens.toLocaleString()}
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-2">
            avg {kpis.avgTps.toFixed(1)} tok/sec
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Estimated Total Cost</div>
          <div className="mt-1.5 text-2xl font-display font-semibold tabular-nums text-zinc-950 dark:text-zinc-100">
            ${kpis.totalCost.toFixed(5)}
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-2">
            ${kpis.total > 0 ? (kpis.totalCost / kpis.total).toFixed(6) : '0.000000'} / cell
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113]">
          <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100 mb-0.5">
            Latency Comparison by Provider (ms)
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
            Time to first token (TTFT), mean total latency, and p95 latency
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={modelBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="name" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="avgTtft" name="Avg TTFT (ms)" fill="#0EA5E9" radius={[2, 2, 0, 0]} />
                <Bar dataKey="avgLatency" name="Avg Total (ms)" fill="#52525B" radius={[2, 2, 0, 0]} />
                <Bar dataKey="p95Latency" name="p95 (ms)" fill="#F59E0B" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113]">
          <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100 mb-0.5">
            Token Usage Breakdown by Provider
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
            Prompt input tokens, completion output tokens, and thinking tokens
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={modelBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="name" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="promptTokens" stackId="tok" name="Prompt Tokens" fill="#52525B" />
                <Bar dataKey="completionTokens" stackId="tok" name="Completion Tokens" fill="#10B981" />
                <Bar dataKey="thinkingTokens" stackId="tok" name="Thinking Tokens" fill="#8B5CF6" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Model Scorecard Table */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100">
            Provider Telemetry Scorecard
          </h2>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="text-emerald-600 dark:text-emerald-400">≥80% Pass</span> ·{' '}
            <span className="text-amber-600 dark:text-amber-400">50–79% Mixed</span> ·{' '}
            <span className="text-rose-600 dark:text-rose-400">&lt;50% Failing</span>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-500 dark:text-zinc-400">
                <th className="py-2 px-4 font-medium">Provider / Model</th>
                <th className="py-2 px-4 font-medium text-right">Cells</th>
                <th className="py-2 px-4 font-medium text-right">Pass Rate</th>
                <th className="py-2 px-4 font-medium text-right">Avg TTFT</th>
                <th className="py-2 px-4 font-medium text-right">Avg Latency</th>
                <th className="py-2 px-4 font-medium text-right">p95 Latency</th>
                <th className="py-2 px-4 font-medium text-right">Throughput</th>
                <th className="py-2 px-4 font-medium text-right">Total Tokens</th>
                <th className="py-2 px-4 font-medium text-right">Est. Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70 font-mono tabular-nums">
              {modelBreakdown.map((row) => (
                <tr
                  key={row.modelId + row.name}
                  className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40 transition-colors"
                >
                  <td className="py-2.5 px-4 font-sans">
                    <div className="font-medium text-zinc-950 dark:text-zinc-100">{row.name}</div>
                    <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      {row.modelId}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right text-zinc-600 dark:text-zinc-300">
                    {row.count}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-semibold ${
                      row.passRate >= 80
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : row.passRate >= 50
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <div>{row.passRate}%</div>
                    <div className="mt-1 h-[3px] w-14 ml-auto rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full ${
                          row.passRate >= 80
                            ? 'bg-emerald-500'
                            : row.passRate >= 50
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.max(4, row.passRate)}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right text-zinc-700 dark:text-zinc-300">
                    {row.avgTtft}ms
                  </td>
                  <td className="py-2.5 px-4 text-right text-zinc-700 dark:text-zinc-300">
                    {row.avgLatency}ms
                  </td>
                  <td className="py-2.5 px-4 text-right text-zinc-700 dark:text-zinc-300">
                    {row.p95Latency}ms
                  </td>
                  <td className="py-2.5 px-4 text-right text-zinc-700 dark:text-zinc-300">
                    {row.avgTps.toFixed(1)} tok/s
                  </td>
                  <td className="py-2.5 px-4 text-right text-zinc-700 dark:text-zinc-300">
                    {row.totalTokens.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right text-zinc-700 dark:text-zinc-300">
                    ${row.totalCost.toFixed(5)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
