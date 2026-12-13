import { useMemo, useState } from 'react';
import { diffWords } from 'diff';
import { Check, CheckCircle2, Copy, XCircle } from 'lucide-react';

export function tryFormatOutput(text: string): { formatted: string; isJson: boolean } {
  const trimmed = text.trim();
  if (!trimmed) return { formatted: text, isJson: false };
  // Strip markdown code fence if the model wrapped JSON
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  if (
    (candidate.startsWith('{') && candidate.endsWith('}')) ||
    (candidate.startsWith('[') && candidate.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(candidate);
      return { formatted: JSON.stringify(parsed, null, 2), isJson: true };
    } catch {
      return { formatted: text, isJson: false };
    }
  }
  return { formatted: text, isJson: false };
}

interface SingleOutputReaderProps {
  output: string;
  error?: string;
  status?: 'passed' | 'failed' | 'error' | 'queued' | 'streaming';
  maxHeightClass?: string;
}

export function SingleOutputReader({
  output,
  error,
  status,
  maxHeightClass = 'max-h-[420px]',
}: SingleOutputReaderProps) {
  const [formatMode, setFormatMode] = useState<'formatted' | 'raw'>('formatted');
  const [copied, setCopied] = useState(false);

  const parsed = useMemo(() => tryFormatOutput(output || ''), [output]);
  const displayValue =
    formatMode === 'formatted' && parsed.isJson ? parsed.formatted : output || '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(error || displayValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const borderTone =
    status === 'passed'
      ? 'border-emerald-500/30 dark:border-emerald-500/25'
      : status === 'failed'
        ? 'border-rose-500/30 dark:border-rose-500/25'
        : status === 'error'
          ? 'border-amber-500/35 dark:border-amber-500/30'
          : 'border-zinc-200 dark:border-zinc-800';

  return (
    <div className={`border rounded-md overflow-hidden bg-zinc-50/60 dark:bg-[#09090B] ${borderTone}`}>
      <div className="px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#111113] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
          <span className="font-medium text-zinc-700 dark:text-zinc-300">
            {error ? 'Execution Error' : parsed.isJson ? 'JSON Output' : 'Model Output'}
          </span>
          {!error && output && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{output.length} chars</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {parsed.isJson && !error && (
            <div className="flex items-center rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-900 p-0.5">
              <button
                type="button"
                onClick={() => setFormatMode('formatted')}
                className={`px-2 py-0.5 rounded-[3px] text-[10px] font-medium transition-colors whitespace-nowrap ${
                  formatMode === 'formatted'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Pretty
              </button>
              <button
                type="button"
                onClick={() => setFormatMode('raw')}
                className={`px-2 py-0.5 rounded-[3px] text-[10px] font-medium transition-colors whitespace-nowrap ${
                  formatMode === 'raw'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Raw
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-500" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {error ? (
        <pre
          className={`p-3.5 text-xs font-mono text-amber-800 dark:text-amber-300 bg-amber-50/40 dark:bg-amber-950/15 whitespace-pre-wrap break-words overflow-y-auto ${maxHeightClass}`}
        >
          {error}
        </pre>
      ) : (
        <pre
          className={`p-3.5 text-[13px] font-mono leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words overflow-y-auto ${maxHeightClass}`}
        >
          {displayValue || '(Empty output)'}
        </pre>
      )}
    </div>
  );
}

interface DiffViewerProps {
  baselineLabel: string;
  baselineText: string;
  baselinePass?: boolean;
  baselineMeta?: string;
  candidateLabel: string;
  candidateText: string;
  candidatePass?: boolean;
  candidateMeta?: string;
  defaultLayout?: 'inline' | 'split';
  maxHeightClass?: string;
}

export function DiffViewer({
  baselineLabel,
  baselineText,
  baselinePass,
  baselineMeta,
  candidateLabel,
  candidateText,
  candidatePass,
  candidateMeta,
  defaultLayout = 'split',
  maxHeightClass = 'max-h-[420px]',
}: DiffViewerProps) {
  const [layout, setLayout] = useState<'inline' | 'split'>(defaultLayout);
  const [prettyJson, setPrettyJson] = useState(true);

  const normalizedLeft = useMemo(() => {
    const res = tryFormatOutput(baselineText || '');
    return prettyJson && res.isJson ? res.formatted : baselineText || '';
  }, [baselineText, prettyJson]);

  const normalizedRight = useMemo(() => {
    const res = tryFormatOutput(candidateText || '');
    return prettyJson && res.isJson ? res.formatted : candidateText || '';
  }, [candidateText, prettyJson]);

  const parts = useMemo(
    () => diffWords(normalizedLeft, normalizedRight),
    [normalizedLeft, normalizedRight]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const p of parts) {
      const count = p.value.trim() ? p.value.trim().split(/\s+/).length : 0;
      if (p.added) added += count;
      else if (p.removed) removed += count;
    }
    return { added, removed, identical: added === 0 && removed === 0 };
  }, [parts]);

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-md overflow-hidden bg-white dark:bg-[#111113]">
      {/* Diff Controls Header */}
      <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-[#111113] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          {stats.identical ? (
            <span className="text-zinc-500 dark:text-zinc-400">Identical output</span>
          ) : (
            <>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                +{stats.added} words
              </span>
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                ·
              </span>
              <span className="text-rose-600 dark:text-rose-400 font-medium">
                -{stats.removed} words
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPrettyJson((v) => !v)}
            className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
              prettyJson
                ? 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Pretty JSON
          </button>

          <div className="flex items-center p-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-[#09090B]">
            <button
              type="button"
              onClick={() => setLayout('split')}
              className={`px-2.5 py-0.5 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                layout === 'split'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Side-by-Side
            </button>
            <button
              type="button"
              onClick={() => setLayout('inline')}
              className={`px-2.5 py-0.5 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                layout === 'inline'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Unified Diff
            </button>
          </div>
        </div>
      </div>

      {layout === 'split' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800">
          {/* Left / Baseline */}
          <div className="min-w-0 flex flex-col">
            <div className="px-3.5 py-2 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-2 text-xs bg-zinc-50/40 dark:bg-[#09090B]/60">
              <div className="flex items-center gap-1.5 min-w-0">
                {baselinePass !== undefined &&
                  (baselinePass ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  ))}
                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                  {baselineLabel}
                </span>
                <span className="text-[10px] font-mono text-zinc-400 shrink-0">Baseline</span>
              </div>
              {baselineMeta && (
                <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  {baselineMeta}
                </span>
              )}
            </div>
            <div
              className={`p-3.5 text-xs font-mono leading-relaxed whitespace-pre-wrap break-words overflow-y-auto bg-white dark:bg-[#09090B] ${maxHeightClass}`}
            >
              {parts.map((part, idx) =>
                part.added ? null : (
                  <span
                    key={idx}
                    className={
                      part.removed
                        ? 'bg-rose-500/18 text-rose-800 dark:text-rose-200 rounded-[2px]'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }
                  >
                    {part.value}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Right / Candidate */}
          <div className="min-w-0 flex flex-col">
            <div className="px-3.5 py-2 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-2 text-xs bg-zinc-50/40 dark:bg-[#09090B]/60">
              <div className="flex items-center gap-1.5 min-w-0">
                {candidatePass !== undefined &&
                  (candidatePass ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  ))}
                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                  {candidateLabel}
                </span>
                <span className="text-[10px] font-mono text-zinc-400 shrink-0">Candidate</span>
              </div>
              {candidateMeta && (
                <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  {candidateMeta}
                </span>
              )}
            </div>
            <div
              className={`p-3.5 text-xs font-mono leading-relaxed whitespace-pre-wrap break-words overflow-y-auto bg-white dark:bg-[#09090B] ${maxHeightClass}`}
            >
              {parts.map((part, idx) =>
                part.removed ? null : (
                  <span
                    key={idx}
                    className={
                      part.added
                        ? 'bg-emerald-500/18 text-emerald-800 dark:text-emerald-200 rounded-[2px]'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }
                  >
                    {part.value}
                  </span>
                )
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`p-4 text-xs font-mono leading-relaxed whitespace-pre-wrap break-words overflow-y-auto bg-white dark:bg-[#09090B] ${maxHeightClass}`}
        >
          {parts.map((part, idx) => (
            <span
              key={idx}
              className={
                part.added
                  ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 rounded-[2px]'
                  : part.removed
                    ? 'bg-rose-500/20 text-rose-800 dark:text-rose-200 line-through rounded-[2px]'
                    : 'text-zinc-700 dark:text-zinc-300'
              }
            >
              {part.value}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
