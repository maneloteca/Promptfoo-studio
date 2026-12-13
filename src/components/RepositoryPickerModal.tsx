import { useMemo, useState } from 'react';
import { Check, Folder, Search, Tag, X } from 'lucide-react';
import type {
  GlobalAssertionItem,
  PromptTemplate,
  ProviderConfig,
  RepoFolder,
  TestCase,
} from '../types/promptfoo';
import { collectAllTags, getDescendantFolderIds, getFolderPath } from '../lib/repository';
import { InlineTags } from './TagInput';

export type PickerKind = 'prompts' | 'tests' | 'models' | 'assertions';

interface RepositoryPickerModalProps {
  open: boolean;
  kind: PickerKind;
  folders: RepoFolder[];
  prompts: PromptTemplate[];
  testCases: TestCase[];
  providers: ProviderConfig[];
  globalAssertions: GlobalAssertionItem[];
  selectedIds: string[];
  onConfirm: (nextIds: string[]) => void;
  onClose: () => void;
}

const KIND_TITLES: Record<PickerKind, string> = {
  prompts: 'Select Prompts from Repository',
  tests: 'Select Test Cases from Repository',
  models: 'Select Models from Repository',
  assertions: 'Select Global Assertions from Repository',
};

export function RepositoryPickerModal({
  open,
  kind,
  folders,
  prompts,
  testCases,
  providers,
  globalAssertions,
  selectedIds,
  onConfirm,
  onClose,
}: RepositoryPickerModalProps) {
  const [draftIds, setDraftIds] = useState<string[]>(selectedIds);
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [search, setSearch] = useState('');

  // Keep draft synced when opened with fresh props
  const [lastOpenKey, setLastOpenKey] = useState('');
  const openKey = open ? `${kind}::${selectedIds.join(',')}` : '';
  if (open && openKey !== lastOpenKey) {
    setLastOpenKey(openKey);
    setDraftIds(selectedIds);
    setFolderFilter('all');
    setSelectedTags([]);
    setSearch('');
  }

  const sectionFolders = useMemo(
    () => folders.filter((f) => f.section === kind),
    [folders, kind]
  );

  const rawItems = useMemo(() => {
    if (kind === 'prompts') {
      return prompts.map((p) => ({
        id: p.id,
        title: p.label,
        subtitle: p.raw.slice(0, 120),
        folderId: p.folderId ?? null,
        tags: p.tags ?? [],
        disabled: false,
      }));
    }
    if (kind === 'tests') {
      return testCases.map((t) => ({
        id: t.id,
        title: t.description || t.id,
        subtitle: Object.entries(t.vars || {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(' · ')
          .slice(0, 140),
        folderId: t.folderId ?? null,
        tags: t.tags ?? [],
        disabled: false,
      }));
    }
    if (kind === 'models') {
      return providers
        .filter((p) => p.evalSupported !== false)
        .map((p) => ({
          id: p.id,
          title: p.label,
          subtitle: `${p.modelId}${p.description ? ` · ${p.description}` : ''}`,
          folderId: p.folderId ?? null,
          tags: p.tags ?? [],
          disabled: false,
        }));
    }
    return globalAssertions.map((g) => ({
      id: g.id,
      title: g.name,
      subtitle: `${g.assertion.type}${
        g.assertion.threshold !== undefined
          ? ` <= ${g.assertion.threshold}`
          : g.assertion.value
            ? `: ${g.assertion.value}`
            : ''
      }`,
      folderId: g.folderId ?? null,
      tags: g.tags ?? [],
      disabled: false,
    }));
  }, [kind, prompts, testCases, providers, globalAssertions]);

  const availableTags = useMemo(() => collectAllTags(rawItems), [rawItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const allowedFolders =
      folderFilter !== 'all' && folderFilter !== 'unfiled'
        ? getDescendantFolderIds(sectionFolders, folderFilter)
        : null;

    return rawItems.filter((item) => {
      if (folderFilter === 'unfiled' && item.folderId) return false;
      if (allowedFolders && (!item.folderId || !allowedFolders.has(item.folderId))) return false;
      if (selectedTags.length > 0) {
        const itemTags = item.tags.map((t) => t.toLowerCase());
        if (!selectedTags.every((t) => itemTags.includes(t))) return false;
      }
      if (q) {
        const hay = `${item.title} ${item.subtitle} ${item.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rawItems, folderFilter, sectionFolders, selectedTags, search]);

  if (!open) return null;

  const toggleId = (id: string) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-50">
              {KIND_TITLES[kind]}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Selected items stay live-linked to your Repository ·{' '}
              <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                {draftIds.length} selected
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Folder + Tags */}
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                autoFocus
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${kind}...`}
                className="w-full h-8 pl-8 pr-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs text-zinc-800 dark:text-zinc-200"
              >
                <option value="all">All Folders</option>
                <option value="unfiled">Unfiled</option>
                {sectionFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {getFolderPath(sectionFolders, f.id)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {availableTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <Tag className="w-3 h-3 text-zinc-400 mr-0.5" />
              {availableTags.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setSelectedTags((prev) =>
                        prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                      )
                    }
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selectable List */}
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
          {filteredItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No matching {kind} found in Repository.
            </div>
          ) : (
            filteredItems.map((item) => {
              const checked = draftIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleId(item.id)}
                  className={`w-full px-4 py-2.5 flex items-start gap-3 text-left transition-colors ${
                    checked
                      ? 'bg-zinc-100/85 dark:bg-zinc-800/55'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                  }`}
                >
                  <div
                    className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-zinc-900 border-zinc-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-950'
                        : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#09090B]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0">
                        {getFolderPath(sectionFolders, item.folderId)}
                      </span>
                    </div>
                    {item.subtitle && (
                      <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {item.subtitle}
                      </div>
                    )}
                    {item.tags.length > 0 && (
                      <div className="mt-1">
                        <InlineTags tags={item.tags} />
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-[#09090B] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              const visibleIds = filteredItems.map((i) => i.id);
              const allVisibleSelected = visibleIds.every((id) => draftIds.includes(id));
              if (allVisibleSelected) {
                setDraftIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
              } else {
                setDraftIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
              }
            }}
            className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 whitespace-nowrap"
          >
            Toggle all visible ({filteredItems.length})
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm(draftIds);
                onClose();
              }}
              className="h-8 px-3.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium whitespace-nowrap transition-colors"
            >
              Apply Selection ({draftIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
