import { useMemo, useState } from 'react';
import {
  Download,
  GitCompare,
  Maximize2,
  Minimize2,
  Play,
  Trash2,
} from 'lucide-react';
import type { CellResult, EvalRun } from '../types/promptfoo';
import { downloadTextFile, exportRunToCsv } from '../lib/storage';
import { DiffViewer } from './DiffViewer';

interface HistoryDiffViewProps {
  runs: EvalRun[];
  onDeleteRun: (runId: string) => void;
  onRunEval: () => void;
}

export function HistoryDiffView({ runs, onDeleteRun, onRunEval }: HistoryDiffViewProps) {
  const [selectedRunId, setSelectedRunId] = useState<string>(runs[0]?.id || '');
  const [compareMode, setCompareMode] = useState<'within-run' | 'across-runs'>('within-run');
  const [runBId, setRunBId] = useState<string>(runs[1]?.id || runs[0]?.id || '');
  const [focusDiff, setFocusDiff] = useState(false);

  const runA = runs.find((r) => r.id === selectedRunId) || runs[0] || null;
  const runB = runs.find((r) => r.id === runBId) || runs[1] || runA;

  const cellsA = useMemo(() => (runA ? Object.values(runA.results) : []), [runA]);
  const cellsB = useMemo(() => (runB ? Object.values(runB.results) : []), [runB]);

  const [leftCellId, setLeftCellId] = useState<string>('');
  const [rightCellId, setRightCellId] = useState<string>('');

  const leftCell: CellResult | null = useMemo(() => {
    if (!runA || cellsA.length === 0) return null;
    return runA.results[leftCellId] || cellsA[0] || null;
  }, [runA, cellsA, leftCellId]);

  const rightCell: CellResult | null = useMemo(() => {
    if (compareMode === 'within-run') {
      if (!runA || cellsA.length === 0) return null;
      if (rightCellId && runA.results[rightCellId]) return runA.results[rightCellId];
      if (leftCell) {
        const peer = cellsA.find((c) => c.testId === leftCell.testId && c.id !== leftCell.id);
        if (peer) return peer;
      }
      return cellsA[1] || cellsA[0] || null;
    }
    if (!runB || cellsB.length === 0) return null;
    if (rightCellId && runB.results[rightCellId]) return runB.results[rightCellId];
    if (leftCell && runB.results[leftCell.id]) return runB.results[leftCell.id];
    return cellsB[0] || null;
  }, [compareMode, runA, runB, cellsA, cellsB, leftCell, rightCellId]);

  if (runs.length === 0) {
    return (
      <div className="p-12 max-w-xl mx-auto mt-12 text-center border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113]">
        <h2 className="font-display font-semibold text-base text-zinc-950 dark:text-zinc-100">
          No evaluation history recorded yet
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 max-w-md mx-auto">
          Completed evaluation and red-team runs are saved locally so you can audit regressions and
          diff outputs word by word.
        </p>
        <button
          type="button"
          onClick={onRunEval}
          className="mt-5 h-8 px-4 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
        >
          <Play className="w-3 h-3 fill-current" />
          <span>Run First Evaluation</span>
        </button>
      </div>
    );
  }

  const formatCellOption = (run: EvalRun, cell: CellResult) => {
    const t = run.tests.find((x) => x.id === cell.testId);
    const p = run.prompts.find((x) => x.id === cell.promptId);
    return `${t?.description || cell.testId} · ${p?.label || cell.promptId} · ${cell.providerLabel}`;
  };

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
      {!focusDiff && (
        <>
          <div>
            <h1 className="font-display font-semibold text-base text-zinc-950 dark:text-zinc-100">
              Run History &amp; Output Diff
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Audit past runs, export CSV telemetry, and compare model outputs word by word
            </p>
          </div>

          {/* Flat Hairline Run History Table */}
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-500 dark:text-zinc-400">
                    <th className="py-2 px-4 font-medium">Suite &amp; Run ID</th>
                    <th className="py-2 px-4 font-medium">Type</th>
                    <th className="py-2 px-4 font-medium">Timestamp</th>
                    <th className="py-2 px-4 font-medium text-right">Pass Rate</th>
                    <th className="py-2 px-4 font-medium text-right">Avg Latency</th>
                    <th className="py-2 px-4 font-medium text-right">Tokens</th>
                    <th className="py-2 px-4 font-medium text-right">Est. Cost</th>
                    <th className="py-2 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70">
                  {runs.map((run) => {
                    const isSelected = run.id === runA?.id;
                    return (
                      <tr
                        key={run.id}
                        onClick={() => {
                          setSelectedRunId(run.id);
                          setLeftCellId('');
                          setRightCellId('');
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-zinc-100/90 dark:bg-zinc-800/50'
                            : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-zinc-950 dark:text-zinc-100 flex items-center gap-2">
                            <span>{run.suiteName}</span>
                            {run.totalRuns && run.totalRuns > 1 && run.runIndex ? (
                              <span className="font-mono text-[11px] font-medium text-sky-600 dark:text-sky-400 tabular-nums">
                                Run {run.runIndex}/{run.totalRuns}
                              </span>
                            ) : null}
                          </div>
                          <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {run.id} · {run.providers.map((p) => p.label).join(', ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono">
                          <span
                            className={
                              run.type === 'redteam'
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : 'text-zinc-600 dark:text-zinc-300'
                            }
                          >
                            {run.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          {new Date(run.createdAt).toLocaleString()}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                            run.summary.passRate >= 80
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : run.summary.passRate >= 50
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {run.summary.passRate.toFixed(0)}% ({run.summary.passedCells}/
                          {run.summary.totalCells})
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                          {Math.round(run.summary.avgLatencyMs)}ms
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                          {run.summary.totalTokens.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                          ${run.summary.totalCostUsd.toFixed(5)}
                        </td>
                        <td
                          className="py-2.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Export CSV"
                              onClick={() =>
                                downloadTextFile(
                                  `promptfoo-${run.id}.csv`,
                                  exportRunToCsv(run),
                                  'text/csv'
                                )
                              }
                              className="p-1.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete run"
                              onClick={() => onDeleteRun(run.id)}
                              className="p-1.5 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Side-by-Side & Unified Diff Studio */}
      {runA && leftCell && rightCell && (
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-violet-500 dark:text-violet-400" />
              <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                Output Diff Studio
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center p-0.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-[#111113]">
                <button
                  type="button"
                  onClick={() => setCompareMode('within-run')}
                  className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                    compareMode === 'within-run'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Models in Run
                </button>
                <button
                  type="button"
                  onClick={() => setCompareMode('across-runs')}
                  className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                    compareMode === 'across-runs'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Across Runs
                </button>
              </div>

              <button
                type="button"
                onClick={() => setFocusDiff((v) => !v)}
                className="h-7 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {focusDiff ? (
                  <>
                    <Minimize2 className="w-3 h-3" />
                    <span>Show History</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3 h-3" />
                    <span>Focus Reader</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Selectors */}
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Baseline (Left)
              </label>
              <select
                value={leftCell.id}
                onChange={(e) => setLeftCellId(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#09090B] text-xs font-mono text-zinc-800 dark:text-zinc-200"
              >
                {cellsA.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatCellOption(runA, c)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Candidate (Right)
                </label>
                {compareMode === 'across-runs' && (
                  <select
                    value={runB?.id || ''}
                    onChange={(e) => {
                      setRunBId(e.target.value);
                      setRightCellId('');
                    }}
                    className="h-6 px-2 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#09090B] text-[11px] font-mono text-zinc-700 dark:text-zinc-300"
                  >
                    {runs.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.suiteName}
                        {r.totalRuns && r.totalRuns > 1 && r.runIndex
                          ? ` [Run ${r.runIndex}/${r.totalRuns}]`
                          : ''}{' '}
                        ({new Date(r.createdAt).toLocaleTimeString()})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <select
                value={rightCell.id}
                onChange={(e) => setRightCellId(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#09090B] text-xs font-mono text-zinc-800 dark:text-zinc-200"
              >
                {(compareMode === 'within-run' ? cellsA : cellsB).map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatCellOption(compareMode === 'within-run' ? runA : runB!, c)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Metrics Delta Strip (Green = Faster/Cheaper, Red = Slower/Costlier) */}
          <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] flex flex-wrap items-center gap-6 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            <span>
              Latency:{' '}
              <strong
                className={
                  rightCell.latencyMs <= leftCell.latencyMs
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {rightCell.latencyMs - leftCell.latencyMs >= 0 ? '+' : ''}
                {Math.round(rightCell.latencyMs - leftCell.latencyMs)}ms
              </strong>
            </span>
            <span>
              Tokens:{' '}
              <strong
                className={
                  rightCell.totalTokens <= leftCell.totalTokens
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {rightCell.totalTokens - leftCell.totalTokens >= 0 ? '+' : ''}
                {rightCell.totalTokens - leftCell.totalTokens} tok
              </strong>
            </span>
            <span>
              Cost:{' '}
              <strong
                className={
                  rightCell.estimatedCostUsd <= leftCell.estimatedCostUsd
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {rightCell.estimatedCostUsd - leftCell.estimatedCostUsd >= 0 ? '+' : ''}$
                {(rightCell.estimatedCostUsd - leftCell.estimatedCostUsd).toFixed(6)}
              </strong>
            </span>
          </div>

          {/* Reusable Word-Level Diff Studio */}
          <div className="p-4">
            <DiffViewer
              baselineLabel={leftCell.providerLabel}
              baselineText={leftCell.output || leftCell.error || ''}
              baselinePass={leftCell.pass}
              baselineMeta={`${Math.round(leftCell.latencyMs)}ms · ${leftCell.totalTokens} tok`}
              candidateLabel={rightCell.providerLabel}
              candidateText={rightCell.output || rightCell.error || ''}
              candidatePass={rightCell.pass}
              candidateMeta={`${Math.round(rightCell.latencyMs)}ms · ${rightCell.totalTokens} tok`}
              defaultLayout="split"
              maxHeightClass={focusDiff ? 'max-h-[62vh]' : 'max-h-[420px]'}
            />
          </div>
        </div>
      )}
    </div>
  );
}
