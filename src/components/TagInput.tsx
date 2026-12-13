import { useState } from 'react';
import { ArrowUpDown, Plus, Search, Tag, X } from 'lucide-react';

interface TagInputProps {
  tags: string[];
  onChange: (nextTags: string[]) => void;
  placeholder?: string;
  compact?: boolean;
}

export function TagInput({
  tags,
  onChange,
  placeholder = 'Add tag + Enter',
  compact = false,
}: TagInputProps) {
  const [draft, setDraft] = useState('');

  const addTag = (raw: string) => {
    const clean = raw
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-');
    if (!clean) return;
    if (!tags.includes(clean)) {
      onChange([...tags, clean]);
    }
    setDraft('');
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090B] ${
        compact ? 'px-2 py-1 min-h-[30px]' : 'px-2.5 py-1.5 min-h-[34px]'
      }`}
    >
      <Tag className="w-3 h-3 text-zinc-400 shrink-0" />
      {tags.map((t) => (
        <span
          key={t}
          className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 bg-zinc-200/70 dark:bg-zinc-800 rounded px-1.5 py-0.5"
        >
          <span>#{t}</span>
          <button
            type="button"
            onClick={() => onChange(tags.filter((x) => x !== t))}
            aria-label={`Remove tag ${t}`}
            className="text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </span>
      ))}
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            addTag(draft);
          } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
            onChange(tags.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (draft.trim()) addTag(draft);
        }}
        placeholder={tags.length === 0 ? placeholder : '+ tag'}
        className="flex-1 min-w-[84px] bg-transparent text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
      />
      {draft.trim() && (
        <button
          type="button"
          onClick={() => addTag(draft)}
          className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-0.5"
        >
          <Plus className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

/** Clean unboxed inline tag list for read-only metadata display (zero candy pills) */
export function InlineTags({ tags }: { tags?: string[] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
      {tags.map((t, i) => (
        <span key={t}>
          {i > 0 && ' · '}#{t}
        </span>
      ))}
    </span>
  );
}

export type RepoSortOption = 'updated' | 'name-asc' | 'name-desc' | 'usage' | 'tag';

interface TagFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  availableTags: string[];
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  sortBy: RepoSortOption;
  onSortChange: (sort: RepoSortOption) => void;
  rightSlot?: React.ReactNode;
}

export function TagFilterBar({
  search,
  onSearchChange,
  searchPlaceholder,
  availableTags,
  selectedTags,
  onToggleTag,
  onClearTags,
  sortBy,
  onSortChange,
  rightSlot,
}: TagFilterBarProps) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-8 pl-8 pr-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as RepoSortOption)}
              aria-label="Sort items"
              className="h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none"
            >
              <option value="updated">Sort: Recently Updated</option>
              <option value="name-asc">Sort: Name (A–Z)</option>
              <option value="name-desc">Sort: Name (Z–A)</option>
              <option value="usage">Sort: Most Used in Suites</option>
              <option value="tag">Sort: First Tag</option>
            </select>
          </div>
        </div>

        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>

      {availableTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 flex items-center gap-1">
            <Tag className="w-3 h-3" />
            Tags:
          </span>
          {availableTags.map((tag) => {
            const active = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onToggleTag(tag)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-medium'
                    : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 border border-zinc-200/80 dark:border-zinc-800'
                }`}
              >
                #{tag}
              </button>
            );
          })}
          {selectedTags.length > 0 && (
            <button
              type="button"
              onClick={onClearTags}
              className="ml-1 text-[11px] text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap"
            >
              Clear tags
            </button>
          )}
        </div>
      )}
    </div>
  );
}
