import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  Share2,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import type { EvalRun, EvaluationSuite, ProviderConfig } from '../types/promptfoo';
import { downloadTextFile } from '../lib/storage';
import {
  buildCliCommand,
  suiteToYaml,
  validatePromptfooYaml,
  yamlToSuite,
} from '../lib/yaml';

interface ConfigYamlViewProps {
  suite: EvaluationSuite;
  providers: ProviderConfig[];
  latestRun: EvalRun | null;
  onApplyYaml: (suite: EvaluationSuite, newProviders: ProviderConfig[]) => void;
  onNotify: (msg: string) => void;
}

export function ConfigYamlView({
  suite,
  providers,
  latestRun,
  onApplyYaml,
  onNotify,
}: ConfigYamlViewProps) {
  const generatedYaml = useMemo(() => suiteToYaml(suite, providers), [suite, providers]);
  const [draftYaml, setDraftYaml] = useState(generatedYaml);
  const [isDirty, setIsDirty] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isDirty) {
      setDraftYaml(generatedYaml);
    }
  }, [generatedYaml, isDirty]);

  const validation = useMemo(() => validatePromptfooYaml(draftYaml), [draftYaml]);

  const handleApply = () => {
    const res = yamlToSuite(draftYaml, suite, providers);
    if (!res.suite) {
      onNotify('Fix YAML validation errors before applying.');
      return;
    }
    onApplyYaml(res.suite, res.newProviders);
    setIsDirty(false);
    onNotify('Applied promptfooconfig.yaml changes to active suite.');
  };

  const handleReset = () => {
    setDraftYaml(generatedYaml);
    setIsDirty(false);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDraftYaml(text);
    setIsDirty(true);
    const res = yamlToSuite(text, suite, providers);
    if (res.suite) {
      onApplyYaml(res.suite, res.newProviders);
      setIsDirty(false);
      onNotify(`Imported ${file.name} and synced workspace.`);
    } else {
      onNotify(`Loaded ${file.name} with validation issues — review diagnostics.`);
    }
    e.target.value = '';
  };

  const handleShareSnapshot = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      configYaml: draftYaml,
      suite,
      latestRun,
    };
    downloadTextFile(
      `promptfoo-share-${suite.id}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json'
    );
    onNotify('Exported shareable Promptfoo evaluation snapshot JSON.');
  };

  const cliCommands: Array<{ label: string; cmd: string }> = [
    { label: 'Run Evaluation', cmd: buildCliCommand('eval') },
    { label: 'Run Without Cache', cmd: buildCliCommand('eval', { noCache: true }) },
    { label: 'Validate YAML Config', cmd: buildCliCommand('validate') },
    { label: 'Run Red Team Scan', cmd: buildCliCommand('redteam') },
    { label: 'Launch Local Web UI', cmd: buildCliCommand('view') },
    { label: 'Clear Response Cache', cmd: buildCliCommand('cache-clear') },
    { label: 'Initialize New Project', cmd: buildCliCommand('init') },
  ];

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1500);
    } catch {}
  };

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Header & File Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-base text-zinc-950 dark:text-zinc-100">
            promptfooconfig.yaml Studio &amp; Validator
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Two-way synchronized Promptfoo YAML configuration with live schema validation and CLI parity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".yaml,.yml"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import</span>
          </button>

          <button
            type="button"
            onClick={() =>
              downloadTextFile('promptfooconfig.yaml', draftYaml, 'text/yaml')
            }
            className="h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>

          <button
            type="button"
            onClick={handleShareSnapshot}
            className="h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share JSON</span>
          </button>

          {isDirty && (
            <button
              type="button"
              onClick={handleReset}
              className="h-8 px-3 rounded-[5px] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Revert</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleApply}
            disabled={!validation.valid || !isDirty}
            className="h-8 px-3.5 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap transition-colors"
          >
            Apply YAML
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live YAML Editor */}
        <div
          className={`lg:col-span-8 border rounded-md bg-white dark:bg-[#111113] overflow-hidden ${
            !validation.valid
              ? 'border-rose-500/45'
              : isDirty
                ? 'border-amber-500/45'
                : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] flex items-center justify-between text-xs">
            <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
              promptfooconfig.yaml
            </span>
            <span className="flex items-center gap-2 tabular-nums">
              <span className="text-zinc-500 dark:text-zinc-400">
                {draftYaml.split('\n').length} lines
              </span>
              <span className="text-zinc-300 dark:text-zinc-700">·</span>
              <span
                className={
                  !validation.valid
                    ? 'font-medium text-rose-600 dark:text-rose-400'
                    : isDirty
                      ? 'font-medium text-amber-600 dark:text-amber-400'
                      : 'font-medium text-emerald-600 dark:text-emerald-400'
                }
              >
                {!validation.valid
                  ? 'Invalid YAML'
                  : isDirty
                    ? 'Unsaved edits'
                    : 'Synced'}
              </span>
            </span>
          </div>
          <textarea
            value={draftYaml}
            onChange={(e) => {
              setDraftYaml(e.target.value);
              setIsDirty(true);
            }}
            spellCheck={false}
            rows={26}
            className="w-full p-4 bg-white dark:bg-[#09090B] text-xs font-mono text-zinc-800 dark:text-zinc-200 leading-relaxed focus:outline-none resize-y"
          />
        </div>

        {/* Right Column: Live Schema Validator + CLI Reference */}
        <div className="lg:col-span-4 space-y-6">
          <div
            className={`border rounded-md p-4 space-y-3 bg-white dark:bg-[#111113] ${
              validation.valid
                ? 'border-emerald-500/35'
                : 'border-rose-500/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                Config Validation
              </h2>
              {validation.valid ? (
                <span className="flex items-center gap-1.5 text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  VALID
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-xs font-mono font-semibold text-rose-600 dark:text-rose-400">
                  <XCircle className="w-3.5 h-3.5" />
                  ERRORS
                </span>
              )}
            </div>

            {validation.issues.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                All prompts, providers, assertions, and red-team sections pass Promptfoo schema
                validation.
              </p>
            ) : (
              <div className="space-y-2">
                {validation.issues.map((issue, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-[4px] border flex items-start gap-2 text-xs ${
                      issue.level === 'error'
                        ? 'border-rose-500/35 bg-rose-500/[0.06]'
                        : 'border-amber-500/35 bg-amber-500/[0.06]'
                    }`}
                  >
                    {issue.level === 'error' ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div
                        className={`font-mono text-[11px] font-semibold ${
                          issue.level === 'error'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {issue.path}
                      </div>
                      <p className="text-zinc-600 dark:text-zinc-300 mt-0.5">{issue.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-zinc-200 dark:border-zinc-800 rounded-md bg-white dark:bg-[#111113] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-zinc-400" />
              <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                CLI Commands
              </h2>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {cliCommands.map((item) => (
                <div key={item.cmd} className="py-2 first:pt-1 last:pb-0">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">
                      {item.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCommand(item.cmd)}
                      className={`flex items-center gap-1 transition-colors ${
                        copiedCmd === item.cmd
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : 'text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {copiedCmd === item.cmd ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedCmd === item.cmd ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                    <span className="text-emerald-600 dark:text-emerald-400">$</span> {item.cmd}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
