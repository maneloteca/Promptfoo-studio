import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Inbox,
  Layers,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { RepoFolder, RepoSection } from '../types/promptfoo';
import { getDescendantFolderIds } from '../lib/repository';

export type FolderSelection = 'all' | 'unfiled' | string;

interface FolderTreePaneProps {
  section: RepoSection;
  sectionLabel: string;
  folders: RepoFolder[];
  items: Array<{ folderId?: string | null }>;
  selectedFolder: FolderSelection;
  onSelectFolder: (selection: FolderSelection) => void;
  onCreateFolder: (section: RepoSection, name: string, parentId: string | null) => string;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
}

export function FolderTreePane({
  section,
  sectionLabel,
  folders,
  items,
  selectedFolder,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: FolderTreePaneProps) {
  const sectionFolders = useMemo(
    () => folders.filter((f) => f.section === section),
    [folders, section]
  );

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const f of sectionFolders) init[f.id] = true;
    return init;
  });

  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(undefined);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const unfiledCount = useMemo(
    () =>
      items.filter(
        (it) => !it.folderId || !sectionFolders.some((f) => f.id === it.folderId)
      ).length,
    [items, sectionFolders]
  );

  const countForFolder = (folderId: string) => {
    const ids = getDescendantFolderIds(sectionFolders, folderId);
    return items.filter((it) => it.folderId && ids.has(it.folderId)).length;
  };

  const commitCreate = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setCreatingParentId(undefined);
      return;
    }
    const createdId = onCreateFolder(section, trimmed, creatingParentId ?? null);
    if (creatingParentId) {
      setExpanded((prev) => ({ ...prev, [creatingParentId]: true }));
    }
    setCreatingParentId(undefined);
    setNewFolderName('');
    onSelectFolder(createdId);
  };

  const commitRename = () => {
    if (renamingId && renameValue.trim()) {
      onRenameFolder(renamingId, renameValue.trim());
    }
    setRenamingId(null);
    setRenameValue('');
  };

  const renderNodes = (parentId: string | null, depth: number) => {
    const children = sectionFolders
      .filter((f) => (f.parentId ?? null) === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));

    return children.map((folder) => {
      const hasChildren = sectionFolders.some((f) => f.parentId === folder.id);
      const isExpanded = expanded[folder.id] ?? true;
      const isSelected = selectedFolder === folder.id;
      const count = countForFolder(folder.id);

      return (
        <div key={folder.id}>
          {renamingId === folder.id ? (
            <div
              className="flex items-center gap-1 py-1 pr-1.5"
              style={{ paddingLeft: `${8 + depth * 14}px` }}
            >
              <input
                autoFocus
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                className="flex-1 min-w-0 h-6 px-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={commitRename}
                className="p-1 text-emerald-600 dark:text-emerald-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setRenamingId(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div
              className={`group flex items-center justify-between gap-1 pr-1.5 py-1.5 rounded-[5px] text-xs transition-colors ${
                isSelected
                  ? 'bg-zinc-200/80 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-50 font-medium'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
              style={{ paddingLeft: `${6 + depth * 14}px` }}
            >
              <div className="flex items-center gap-1 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((prev) => ({ ...prev, [folder.id]: !(prev[folder.id] ?? true) }))
                  }
                  className={`p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 ${
                    hasChildren ? '' : 'opacity-0 pointer-events-none'
                  }`}
                  aria-label="Toggle folder"
                >
                  {isExpanded ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectFolder(folder.id)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                >
                  {isSelected || (hasChildren && isExpanded) ? (
                    <FolderOpen className="w-3.5 h-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                  ) : (
                    <Folder className="w-3.5 h-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" />
                  )}
                  <span className="truncate">{folder.name}</span>
                </button>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  title="New subfolder"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCreatingParentId(folder.id);
                    setNewFolderName('');
                    setExpanded((prev) => ({ ...prev, [folder.id]: true }));
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-opacity"
                >
                  <FolderPlus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Rename folder"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenamingId(folder.id);
                    setRenameValue(folder.name);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-opacity"
                >
                  <Pencil className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Delete folder (items move to Unfiled)"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (selectedFolder === folder.id) onSelectFolder('all');
                    onDeleteFolder(folder.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums pl-1 min-w-[16px] text-right">
                  {count}
                </span>
              </div>
            </div>
          )}

          {creatingParentId === folder.id && (
            <div
              className="flex items-center gap-1 py-1 pr-1.5"
              style={{ paddingLeft: `${20 + depth * 14}px` }}
            >
              <input
                autoFocus
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitCreate();
                  if (e.key === 'Escape') setCreatingParentId(undefined);
                }}
                placeholder="Subfolder name..."
                className="flex-1 min-w-0 h-6 px-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={commitCreate}
                className="p-1 text-emerald-600 dark:text-emerald-400"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setCreatingParentId(undefined)}
                className="p-1 text-zinc-400"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {hasChildren && isExpanded && renderNodes(folder.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <aside className="w-[228px] shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 bg-[#FAFAFA]/70 dark:bg-[#111113]/70 flex flex-col">
      <div className="px-3 py-2.5 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
          {sectionLabel} Folders
        </span>
        <button
          type="button"
          onClick={() => {
            setCreatingParentId(null);
            setNewFolderName('');
          }}
          title="New Folder"
          className="h-6 px-1.5 rounded text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span>New</span>
        </button>
      </div>

      <div className="p-2 space-y-0.5 flex-1 overflow-y-auto">
        <button
          type="button"
          onClick={() => onSelectFolder('all')}
          className={`w-full flex items-center justify-between px-2 py-1.5 rounded-[5px] text-xs transition-colors ${
            selectedFolder === 'all'
              ? 'bg-zinc-200/80 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-50 font-medium'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45 hover:text-zinc-950 dark:hover:text-zinc-100'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Layers className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
            <span className="truncate">All {sectionLabel}</span>
          </span>
          <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
            {items.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectFolder('unfiled')}
          className={`w-full flex items-center justify-between px-2 py-1.5 rounded-[5px] text-xs transition-colors ${
            selectedFolder === 'unfiled'
              ? 'bg-zinc-200/80 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-50 font-medium'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45 hover:text-zinc-950 dark:hover:text-zinc-100'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Inbox className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
            <span className="truncate">Unfiled</span>
          </span>
          <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
            {unfiledCount}
          </span>
        </button>

        <div className="my-1.5 border-t border-zinc-200/80 dark:border-zinc-800/80" />

        {creatingParentId === null && (
          <div className="flex items-center gap-1 px-1.5 py-1">
            <input
              autoFocus
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitCreate();
                if (e.key === 'Escape') setCreatingParentId(undefined);
              }}
              placeholder="Folder name..."
              className="flex-1 min-w-0 h-7 px-2 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
            />
            <button
              type="button"
              onClick={commitCreate}
              className="p-1 text-emerald-600 dark:text-emerald-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCreatingParentId(undefined)}
              className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {renderNodes(null, 0)}

        {sectionFolders.length === 0 && creatingParentId === undefined && (
          <div className="px-2 py-3 text-[11px] text-zinc-400 dark:text-zinc-500">
            No folders yet. Click New to organize {sectionLabel.toLowerCase()}.
          </div>
        )}
      </div>
    </aside>
  );
}
