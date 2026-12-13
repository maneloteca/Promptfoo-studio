import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GitCompare,
  Maximize2,
  Minimize2,
  RefreshCw,
  Scale,
  Stethoscope,
  X,
  XCircle,
} from 'lucide-react';
import type { CellResult, PromptTemplate } from '../types/promptfoo';
import { DiffViewer, SingleOutputReader } from './DiffViewer';

interface CellInspectorDrawerProps {
  cell: CellResult | null;
  siblingCells?: CellResult[];
  prompt?: PromptTemplate;
  testDescription?: string;
  onClose: () => void;
  onRerunCell: (cell: CellResult) => void;
  onApplyImprovedPrompt: (promptId: string, raw: string, systemInstruction?: string) => void;
}

export function CellInspectorDrawer({
  cell,
  siblingCells = [],
  prompt,
  testDescription,
  onClose,
  onRerunCell,
  onApplyImprovedPrompt,
}: CellInspectorDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const [compareCellId, setCompareCellId] = useState<string>('');
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagnosis, setDiagnosis] = useState<{
    rootCause: string;
    recommendations: string[];
    improvedPromptRaw: string;
    improvedSystemInstruction: string;
  } | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);

  const [rubricInput, setRubricInput] = useState('');
  const [gradingRubric, setGradingRubric] = useState(false);
  const [adhocGrade, setAdhocGrade] = useState<{
    pass: boolean;
    score: number;
    reason: string;
  } | null>(null);

  // Reset per-cell transient states when switching cells
  useEffect(() => {
    setCompareCellId('');
    setDiagnosis(null);
    setDiagError(null);
    setAdhocGrade(null);
  }, [cell?.id]);

  // Keyboard shortcuts inside inspector: F to expand/collapse reader, Esc to close
  useEffect(() => {
    if (!cell) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (!inInput && e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setExpanded((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cell, onClose]);

  const comparablePeers = useMemo(() => {
    if (!cell) return [];
    return siblingCells.filter((c) => c.id !== cell.id && (c.output || c.error));
  }, [cell, siblingCells]);

  const compareCell = useMemo(
    () => comparablePeers.find((c) => c.id === compareCellId) || null,
    [comparablePeers, compareCellId]
  );

  if (!cell) return null;

  const handleDiagnose = async () => {
    setDiagnosing(true);
    setDiagError(null);
    setDiagnosis(null);
    try {
      const res = await fetch('/api/copilot/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cell,
          promptRaw: prompt?.raw || cell.renderedPrompt,
          systemInstruction: prompt?.systemInstruction || cell.systemInstruction,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to diagnose cell');
      setDiagnosis(data);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Diagnosis error');
    } finally {
      setDiagnosing(false);
    }
  };

  const handleAdhocRubric = async () => {
    if (!rubricInput.trim() || !cell.output) return;
    setGradingRubric(true);
    setAdhocGrade(null);
    try {
      const res = await fetch('/api/eval/grade-rubric', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'llm-rubric',
          rubric: rubricInput.trim(),
          renderedPrompt: cell.renderedPrompt,
          output: cell.output,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rubric grading failed');
      setAdhocGrade(data);
    } catch (err) {
      setAdhocGrade({
        pass: false,
        score: 0,
        reason: err instanceof Error ? err.message : 'Grading failed',
      });
    } finally {
      setGradingRubric(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-40 flex bg-black/55 backdrop-blur-[2px] ${
        expanded ? 'items-center justify-center p-4' : 'justify-end'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white dark:bg-[#111113] border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden transition-all ${
          expanded
            ? 'w-full max-w-[1320px] h-[calc(100vh-2rem)] rounded-lg border shadow-2xl'
            : 'w-full max-w-2xl h-full border-l'
        }`}
      >
        {/* Clean Monochrome Header with Sharp Semantic Status */}
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4 bg-zinc-50/70 dark:bg-[#09090B]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              {cell.status === 'passed' && (
                <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  PASS {Math.round(cell.score * 100)}%
                </span>
              )}
              {cell.status === 'failed' && (
                <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                  <XCircle className="w-3.5 h-3.5" />
                  FAIL {Math.round(cell.score * 100)}%
                </span>
              )}
              {cell.status === 'error' && (
                <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" />
                  ERROR
                </span>
              )}
              {(cell.status === 'streaming' || cell.status === 'queued') && (
                <span className="text-xs font-mono font-semibold text-sky-600 dark:text-sky-400 uppercase shrink-0">
                  {cell.status}
                </span>
              )}
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                ·
              </span>
              <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100 truncate">
                {cell.providerLabel}
              </h2>
            </div>

            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-2">
              {testDescription && (
                <>
                  <span className="font-sans text-zinc-700 dark:text-zinc-300 truncate max-w-[260px]">
                    {testDescription}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{cell.modelId}</span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(cell.latencyMs)}ms</span>
              <span aria-hidden="true">·</span>
              <span>{cell.totalTokens} tok</span>
              <span aria-hidden="true">·</span>
              <span>${cell.estimatedCostUsd.toFixed(5)}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {comparablePeers.length > 0 && (
              <div className="flex items-center gap-1.5 mr-1">
                <GitCompare className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <select
                  value={compareCellId}
                  onChange={(e) => {
                    setCompareCellId(e.target.value);
                    if (e.target.value && !expanded) setExpanded(true);
                  }}
                  aria-label="Compare with another model output"
                  className="h-7 px-2 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111113] text-xs text-zinc-700 dark:text-zinc-200 max-w-[180px]"
                >
                  <option value="">Compare with...</option>
                  {comparablePeers.map((peer) => (
                    <option key={peer.id} value={peer.id}>
                      {peer.providerLabel} ({peer.pass ? 'PASS' : 'FAIL'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => onRerunCell(cell)}
              className="h-7 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111113] hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-400 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Re-run</span>
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Exit full-screen reader (F)' : 'Expand full-screen reader (F)'}
              className="h-7 w-7 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111113] hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              className="h-7 w-7 rounded-[5px] flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Flat Hairline Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800 text-xs">
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Latency / TTFT</div>
              <div className="mt-1 font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                {Math.round(cell.latencyMs)}ms{' '}
                <span className="text-zinc-400 font-normal">
                  / {cell.ttftMs !== null ? `${Math.round(cell.ttftMs)}ms` : '—'}
                </span>
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Tokens (In / Out)</div>
              <div className="mt-1 font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                {cell.promptTokens} / {cell.completionTokens}
                {cell.thinkingTokens > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 font-normal">
                    {' '}
                    (+{cell.thinkingTokens} think)
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Throughput</div>
              <div className="mt-1 font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                {cell.tokensPerSecond > 0 ? `${cell.tokensPerSecond.toFixed(1)} tok/s` : '—'}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Estimated Cost</div>
              <div className="mt-1 font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                ${cell.estimatedCostUsd.toFixed(5)}
              </div>
            </div>
          </div>

          {/* Primary Output OR Side-by-Side / Word Diff when Comparing */}
          {compareCell ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  Output Diff: {cell.providerLabel} vs {compareCell.providerLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setCompareCellId('')}
                  className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  Exit Compare
                </button>
              </div>
              <DiffViewer
                baselineLabel={cell.providerLabel}
                baselineText={cell.output || cell.error || ''}
                baselinePass={cell.pass}
                baselineMeta={`${Math.round(cell.latencyMs)}ms · ${cell.totalTokens} tok`}
                candidateLabel={compareCell.providerLabel}
                candidateText={compareCell.output || compareCell.error || ''}
                candidatePass={compareCell.pass}
                candidateMeta={`${Math.round(compareCell.latencyMs)}ms · ${compareCell.totalTokens} tok`}
                defaultLayout={expanded ? 'split' : 'inline'}
                maxHeightClass={expanded ? 'max-h-[52vh]' : 'max-h-80'}
              />
            </div>
          ) : (
            <SingleOutputReader
              output={cell.output}
              error={cell.error}
              status={cell.status}
              maxHeightClass={expanded ? 'max-h-[52vh]' : 'max-h-80'}
            />
          )}

          {/* Two-column lower section when expanded, stacked when drawer */}
          <div className={expanded ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start' : 'space-y-6'}>
            {/* Assertion Breakdown */}
            <div>
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
                Assertion Results ({cell.assertionResults.length})
              </h3>
              {cell.assertionResults.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No assertions configured for this test case.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-md overflow-hidden">
                  {cell.assertionResults.map((ar, idx) => (
                    <div
                      key={`${ar.assertionId}-${idx}`}
                      className={`p-3 flex items-start gap-2.5 ${
                        ar.pass
                          ? 'bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06]'
                          : 'bg-rose-500/[0.05] dark:bg-rose-500/[0.08]'
                      }`}
                    >
                      {ar.pass ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            <span
                              className={
                                ar.pass
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : 'text-rose-600 dark:text-rose-400 font-semibold'
                              }
                            >
                              {ar.pass ? 'PASS' : 'FAIL'}
                            </span>
                            {' · '}
                            {ar.type}
                            {ar.expected ? ` · ${ar.expected}` : ''}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                            {ar.score.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">{ar.reason}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Rendered Prompt Sent */}
              <div className="mt-5">
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
                  Rendered Prompt Sent
                </h3>
                {cell.systemInstruction && (
                  <div className="mb-2">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">
                      System Instruction
                    </div>
                    <pre className="p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] text-xs font-mono text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                      {cell.systemInstruction}
                    </pre>
                  </div>
                )}
                <pre className="p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] text-xs font-mono text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {cell.renderedPrompt}
                </pre>
              </div>
            </div>

            {/* Diagnostic & Ad-hoc Rubric Column */}
            <div className="space-y-5">
              {/* Root-Cause Diagnosis */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-md p-4 bg-zinc-50/40 dark:bg-[#09090B]/60 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Root-Cause Diagnosis &amp; Prompt Optimizer
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Explain failures and propose a tighter prompt rewrite.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDiagnose}
                    disabled={diagnosing}
                    className="h-7 px-3 rounded-[5px] bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 disabled:opacity-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>{diagnosing ? 'Analyzing...' : 'Diagnose'}</span>
                  </button>
                </div>

                {diagError && (
                  <div className="text-xs text-rose-600 dark:text-rose-400">{diagError}</div>
                )}

                {diagnosis && (
                  <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                    <div>
                      <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                        Root Cause
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1 leading-relaxed">
                        {diagnosis.rootCause}
                      </p>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                        Recommendations
                      </div>
                      <ul className="mt-1 space-y-1 text-xs text-zinc-600 dark:text-zinc-300 list-disc pl-4">
                        {diagnosis.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                        Suggested Prompt Rewrite
                      </div>
                      <pre className="p-2.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs font-mono text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap">
                        {diagnosis.improvedSystemInstruction
                          ? `[System]\n${diagnosis.improvedSystemInstruction}\n\n[Prompt]\n${diagnosis.improvedPromptRaw}`
                          : diagnosis.improvedPromptRaw}
                      </pre>
                    </div>

                    {prompt && (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyImprovedPrompt(
                            prompt.id,
                            diagnosis.improvedPromptRaw,
                            diagnosis.improvedSystemInstruction
                          );
                          onClose();
                        }}
                        className="h-7 px-3 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
                      >
                        Apply Rewrite to "{prompt.label}"
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Ad-Hoc LLM-as-a-Judge Grader */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-md p-4 bg-zinc-50/40 dark:bg-[#09090B]/60 space-y-2.5">
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Ad-Hoc LLM Judge Check
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={rubricInput}
                    onChange={(e) => setRubricInput(e.target.value)}
                    placeholder="e.g., Response is polite and under 30 words"
                    className="flex-1 h-8 px-2.5 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAdhocRubric}
                    disabled={gradingRubric || !rubricInput.trim() || !cell.output}
                    className="h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111113] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Scale className="w-3.5 h-3.5" />
                    <span>{gradingRubric ? 'Grading...' : 'Grade'}</span>
                  </button>
                </div>
                {adhocGrade && (
                  <div
                    className={`p-3 rounded-md border text-xs flex items-start gap-2 ${
                      adhocGrade.pass
                        ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                        : 'border-rose-500/35 bg-rose-500/[0.06]'
                    }`}
                  >
                    {adhocGrade.pass ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span
                        className={`font-semibold font-mono ${
                          adhocGrade.pass
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {adhocGrade.pass ? 'PASS' : 'FAIL'} · {adhocGrade.score.toFixed(2)}
                      </span>
                      <p className="text-zinc-600 dark:text-zinc-300 mt-0.5">{adhocGrade.reason}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
