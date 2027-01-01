/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FolderOpen,
  GitBranch,
  Globe,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_LIVE_BRANCH,
  DEFAULT_LIVE_REPO,
  downloadPatchJson,
  downloadPatchMarkdown,
  downloadSnapshotJson,
  fetchRoomsFromGitHubRepo,
  mergeDraftStates,
  parseLocalFiles,
  summarizeDraftState,
  type FetchProgress,
  type ImportPreviewResult,
} from './dataExchange';
import type { WorldDraftState } from './draftStore';

interface GameDataModalProps {
  drafts: WorldDraftState;
  onReplaceDrafts: (next: WorldDraftState) => void;
  onClearAllDrafts: () => void;
  onClose: () => void;
}

type DataTab = 'repo' | 'local' | 'export';

export function GameDataModal({
  drafts,
  onReplaceDrafts,
  onClearAllDrafts,
  onClose,
}: GameDataModalProps) {
  const [activeTab, setActiveTab] = useState<DataTab>('repo');
  const [repoSlug, setRepoSlug] = useState(DEFAULT_LIVE_REPO);
  const [branch, setBranch] = useState(DEFAULT_LIVE_BRANCH);
  const [fetching, setFetching] = useState(false);
  const [progress, setProgress] = useState<FetchProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const summary = useMemo(() => summarizeDraftState(drafts), [drafts]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmClear) {
          setConfirmClear(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmClear, onClose]);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 2600);
  };

  const handleFetchRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setPreview(null);
    setFetching(true);
    try {
      const result = await fetchRoomsFromGitHubRepo(repoSlug, branch, setProgress);
      setPreview(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch repository data.');
    } finally {
      setFetching(false);
    }
  };

  const handleLocalFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setPreview(null);
    try {
      const result = await parseLocalFiles(files);
      setPreview(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read selected file(s).');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyImport = (mode: 'merge' | 'replace') => {
    if (!preview) return;
    if (mode === 'merge') {
      onReplaceDrafts(mergeDraftStates(drafts, preview.drafts));
      showNotice(`Merged changes from ${preview.sourceLabel}.`);
    } else {
      onReplaceDrafts(preview.drafts);
      showNotice(`Loaded data from ${preview.sourceLabel}.`);
    }
    setPreview(null);
  };

  const handleDownloadSnapshot = () => {
    const file = downloadSnapshotJson(drafts, repoSlug.trim() || DEFAULT_LIVE_REPO);
    showNotice(`Downloaded ${file}`);
  };

  const handleDownloadPatchMd = () => {
    const file = downloadPatchMarkdown(drafts, repoSlug.trim() || DEFAULT_LIVE_REPO);
    showNotice(`Downloaded ${file}`);
  };

  const handleDownloadPatchJson = () => {
    const file = downloadPatchJson(drafts, repoSlug.trim() || DEFAULT_LIVE_REPO);
    showNotice(`Downloaded ${file}`);
  };

  const handleConfirmClear = () => {
    onClearAllDrafts();
    setConfirmClear(false);
    setPreview(null);
    showNotice('Cleared all local edits.');
  };

  const tabs: Array<{ id: DataTab; label: string; icon: typeof Globe }> = [
    { id: 'repo', label: 'Import Repo', icon: Globe },
    { id: 'local', label: 'Import Local', icon: FolderOpen },
    { id: 'export', label: 'Export', icon: Download },
  ];

  const repoHref = `https://github.com/${DEFAULT_LIVE_REPO}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[1px] p-0 sm:p-4"
      onClick={onClose}
    >
      <section
        className="flex flex-col w-full h-full sm:w-[760px] sm:max-w-[96vw] sm:max-h-[88dvh] bg-[#111923] sm:border border-[#1e293b] sm:rounded-xl text-[#e6edf3] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Game Data Manager"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-[#1e293b] bg-[#0d141d] shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-tight text-[#e6edf3]">Game Data</h2>
            <p className="mt-0.5 text-xs text-[#8b9bb0]">
              Import from the live repo or local files, and download exports manually (no GitHub push).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] -mr-1 flex items-center justify-center rounded-md text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1a2533] transition-colors shrink-0"
            aria-label="Close game data panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live local edits summary bar */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 border-b border-[#1e293b] bg-[#0b1117] text-[11px] text-[#8b9bb0] tabular-nums shrink-0">
          <span className="font-medium text-[#e6edf3]">{summary.totalEdits} local edits</span>
          <span>·</span>
          <span>{summary.rooms} rooms</span>
          <span>·</span>
          <span>{summary.customRooms} custom</span>
          <span>·</span>
          <span>{summary.removed} removed</span>
          <span>·</span>
          <span>{summary.routeTotals} routes</span>
          <span>·</span>
          <span>{summary.roomPositions} moved</span>
          <span>·</span>
          <span>{summary.attachedInstances} instances</span>
          <span>·</span>
          <span>{summary.glyphsModified + summary.glyphsRemoved} glyphs</span>
        </div>

        {/* Sub-tab bar */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-[#1e293b] bg-[#0d141d] shrink-0 overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setErrorMsg(null);
                  setPreview(null);
                  setConfirmClear(false);
                }}
                className={`min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-[#d99b26] text-[#0b1117]'
                    : 'text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1a2533]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {statusNotice && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-[#4ade80]/40 bg-[#173028]/60 text-xs text-[#86efac]">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusNotice}</span>
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-md border border-[#f87171]/50 bg-[#3d1519]/60 text-xs text-[#fca5a5]">
              {errorMsg}
            </div>
          )}

          {/* Tab 1: Import from Repo (read-only) */}
          {activeTab === 'repo' && (
            <div className="space-y-4">
              <form
                onSubmit={handleFetchRepo}
                className="rounded-lg border border-[#1e293b] bg-[#0b1117] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#e6edf3]">
                    Read-only fetch from GitHub
                  </div>
                  <a
                    href={repoHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[#38bdf8] hover:underline"
                  >
                    <span>Open repo</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-[11px] text-[#8b9bb0]">Repository</span>
                    <input
                      type="text"
                      value={repoSlug}
                      onChange={(e) => setRepoSlug(e.target.value)}
                      placeholder="owner/repo"
                      className="w-full h-9 px-3 rounded-md border border-[#1e293b] bg-[#111923] font-mono text-xs text-[#e6edf3] focus:outline-none focus:border-[#d99b26]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#8b9bb0]">Branch</span>
                    <div className="relative">
                      <GitBranch className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder="main"
                        className="w-full h-9 pl-8 pr-3 rounded-md border border-[#1e293b] bg-[#111923] font-mono text-xs text-[#e6edf3] focus:outline-none focus:border-[#d99b26]"
                      />
                    </div>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[#64748b]">
                    Scans <code className="font-mono text-[#8b9bb0]">src/cartridges/orion/database/world/*.ts</code> for updated room grids.
                  </span>
                  <button
                    type="submit"
                    disabled={fetching}
                    className="min-h-[36px] px-4 inline-flex items-center gap-1.5 rounded-md bg-[#d99b26] text-[#0b1117] text-xs font-semibold hover:bg-[#e5aa3b] disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    {fetching ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    <span>{fetching ? 'Fetching…' : 'Fetch Latest Data'}</span>
                  </button>
                </div>

                {progress && (fetching || progress.phase === 'done') && (
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#8b9bb0] tabular-nums">
                      <span>{progress.message}</span>
                      {progress.total > 0 && (
                        <span>
                          {Math.round((progress.loaded / Math.max(1, progress.total)) * 100)}%
                        </span>
                      )}
                    </div>
                    {progress.total > 0 && (
                      <div className="w-full h-1.5 rounded-full bg-[#1e293b] overflow-hidden">
                        <div
                          className="h-full bg-[#d99b26] transition-all duration-150"
                          style={{
                            width: `${Math.min(100, Math.round((progress.loaded / Math.max(1, progress.total)) * 100))}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </form>
            </div>
          )}

          {/* Tab 2: Import from Local */}
          {activeTab === 'local' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void handleLocalFiles(e.dataTransfer.files);
                }}
                className={`rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
                  dragOver
                    ? 'border-[#d99b26] bg-[#d99b26]/10'
                    : 'border-[#1e293b] bg-[#0b1117] hover:border-[#334155]'
                }`}
              >
                <Upload className="w-7 h-7 mx-auto text-[#d99b26] mb-2" />
                <div className="text-sm font-medium text-[#e6edf3]">
                  Drop local game data files here
                </div>
                <p className="mt-1 text-xs text-[#8b9bb0] max-w-md mx-auto">
                  Accepts an exported <code className="font-mono text-[#cbd5e1]">.json</code> snapshot,
                  or one or more <code className="font-mono text-[#cbd5e1]">.ts</code> world map files from your local{' '}
                  <code className="font-mono text-[#cbd5e1]">minuteman-v-2</code> checkout.
                </p>
                <div className="mt-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.ts"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleLocalFiles(e.target.files)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[36px] px-4 inline-flex items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#141e2b] text-xs font-medium text-[#e6edf3] hover:border-[#d99b26] hover:bg-[#1b2838] transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#d99b26]" />
                    <span>Choose Files…</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Import Preview Card (shared by Repo and Local tabs) */}
          {preview && (activeTab === 'repo' || activeTab === 'local') && (
            <div className="rounded-lg border border-[#d99b26]/50 bg-[#0b1117] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#f3cf82]">
                    Ready to import: {preview.sourceLabel}
                  </div>
                  {preview.kind === 'ts-rooms' ? (
                    <p className="mt-0.5 text-xs text-[#8b9bb0] tabular-nums">
                      Scanned {preview.filesScanned} file(s) · {preview.roomsParsed} rooms found ·{' '}
                      <span className="text-[#4ade80] font-medium">
                        {preview.roomsChanged} changed
                      </span>
                      , {preview.roomsUnchanged} unchanged
                      {preview.roomsUnrecognized ? `, ${preview.roomsUnrecognized} new/unmatched` : ''}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs text-[#8b9bb0] tabular-nums">
                      Snapshot with {preview.summary.totalEdits} edits ({preview.summary.rooms} rooms,{' '}
                      {preview.summary.customRooms} custom, {preview.summary.removed} removed,{' '}
                      {preview.summary.routeTotals} routes, {preview.summary.roomPositions} moved,{' '}
                      {preview.summary.attachedInstances} instances,{' '}
                      {preview.summary.glyphsModified + preview.summary.glyphsRemoved} glyphs)
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="p-1 text-[#8b9bb0] hover:text-[#e6edf3]"
                  aria-label="Dismiss preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {preview.changedKeys && preview.changedKeys.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded border border-[#1e293b] bg-[#111923] px-2.5 py-2 font-mono text-[11px] text-[#cbd5e1] flex flex-wrap gap-1.5">
                  {preview.changedKeys.slice(0, 60).map((key) => (
                    <span
                      key={key}
                      className="px-1.5 py-0.5 rounded bg-[#1a2533] border border-[#1e293b]"
                    >
                      {key}
                    </span>
                  ))}
                  {preview.changedKeys.length > 60 && (
                    <span className="text-[#64748b]">
                      +{preview.changedKeys.length - 60} more
                    </span>
                  )}
                </div>
              )}

              {preview.warnings && preview.warnings.length > 0 && (
                <div className="text-[11px] text-[#f59e0b]">
                  {preview.warnings.length} file warning(s): {preview.warnings[0]}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleApplyImport('replace')}
                  className="min-h-[34px] px-3 rounded-md border border-[#1e293b] bg-[#141e2b] text-xs font-medium text-[#cbd5e1] hover:text-[#e6edf3] hover:border-[#f87171]/60 transition-colors"
                >
                  Replace All Local Edits
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyImport('merge')}
                  disabled={preview.summary.totalEdits === 0}
                  className="min-h-[34px] px-4 rounded-md bg-[#d99b26] text-[#0b1117] text-xs font-semibold hover:bg-[#e5aa3b] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  Merge Into Current Edits
                </button>
              </div>
            </div>
          )}

          {/* Tab 3: Export (Download only) */}
          {activeTab === 'export' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleDownloadSnapshot}
                  className="p-4 rounded-lg border border-[#1e293b] bg-[#0b1117] hover:border-[#d99b26]/70 text-left transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#e6edf3]">
                      <FileJson className="w-4 h-4 text-[#d99b26]" />
                      Full Snapshot (.json)
                    </span>
                    <Download className="w-4 h-4 text-[#64748b] group-hover:text-[#d99b26]" />
                  </div>
                  <p className="mt-1.5 text-xs text-[#8b9bb0]">
                    Complete lossless backup of rooms, removals, routes, custom placements, attached instances, and custom glyphs for re-importing later.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPatchMd}
                  className="p-4 rounded-lg border border-[#1e293b] bg-[#0b1117] hover:border-[#d99b26]/70 text-left transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#e6edf3]">
                      <FileCode2 className="w-4 h-4 text-[#38bdf8]" />
                      Repo Patch (.md)
                    </span>
                    <Download className="w-4 h-4 text-[#64748b] group-hover:text-[#38bdf8]" />
                  </div>
                  <p className="mt-1.5 text-xs text-[#8b9bb0]">
                    Human-readable summary with ready-to-paste TypeScript <code className="font-mono text-[#cbd5e1]">grid: [...]</code> arrays for updating <code className="font-mono text-[#cbd5e1]">minuteman-v-2</code> manually.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPatchJson}
                  className="p-4 rounded-lg border border-[#1e293b] bg-[#0b1117] hover:border-[#d99b26]/70 text-left transition-colors group sm:col-span-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#e6edf3]">
                      <FileJson className="w-4 h-4 text-[#4ade80]" />
                      Changes Payload (.json)
                    </span>
                    <Download className="w-4 h-4 text-[#64748b] group-hover:text-[#4ade80]" />
                  </div>
                  <p className="mt-1.5 text-xs text-[#8b9bb0]">
                    Structured diff payload containing only your edits plus target repo metadata for scripts or manual review.
                  </p>
                </button>
              </div>

              {/* Clear local edits section */}
              <div className="rounded-lg border border-[#1e293b] bg-[#0b1117] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[#e6edf3]">Reset local workspace</div>
                  <div className="text-[11px] text-[#8b9bb0]">
                    Removes all saved edits in this browser and returns to the bundled baseline.
                  </div>
                </div>

                {!confirmClear ? (
                  <button
                    type="button"
                    disabled={summary.totalEdits === 0}
                    onClick={() => setConfirmClear(true)}
                    className="min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#141e2b] text-xs font-medium text-[#f87171] hover:bg-[#3d1519]/60 hover:border-[#f87171]/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Local Edits</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="min-h-[32px] px-2.5 rounded text-xs text-[#cbd5e1] hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmClear}
                      className="min-h-[32px] px-3 rounded-md bg-[#dc2626] text-white text-xs font-semibold hover:bg-[#ef4444]"
                    >
                      Confirm Clear
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
