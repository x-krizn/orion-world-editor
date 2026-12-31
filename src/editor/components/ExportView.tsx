/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, RotateCcw, Upload } from 'lucide-react';
import type { DiffEntry, DraftOverlay, EditorSelection, WorldSnapshot } from '../types';
import {
  exportFilenameForRoom,
  formatChangedPatchExport,
  formatCorridorChunksExport,
  formatDraftBackupJson,
  formatFullMapModuleExport,
  formatGenericEntityExport,
  formatRoomExport,
  triggerTextDownload,
} from '../tsExporter';
import { getRoomByKey } from '../worldSnapshot';
import type { NavActions, NavMeta } from './FloatingNavWidget';

type ExportScope = 'room' | 'map' | 'corridors' | 'changed' | 'json';

interface ExportViewProps {
  baseline: WorldSnapshot;
  snapshot: WorldSnapshot;
  draft: DraftOverlay;
  diffEntries: DiffEntry[];
  selection: EditorSelection;
  onImportDraft: (rawJson: string) => void;
  onResetAllDrafts: () => void;
  onCopySuccess: (label: string) => void;
  onJumpToDiff: (entry: DiffEntry) => void;
  onRegisterNav?: (meta: NavMeta, actions: NavActions) => void;
}

export function ExportView({
  baseline,
  snapshot,
  draft,
  diffEntries,
  selection,
  onImportDraft,
  onResetAllDrafts,
  onCopySuccess,
  onJumpToDiff,
  onRegisterNav,
}: ExportViewProps) {
  const [scope, setScope] = useState<ExportScope>(
    diffEntries.length > 0 ? 'changed' : 'room'
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const codeScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onRegisterNav) return;
    onRegisterNav(
      { label: 'Export' },
      {
        reset: () => {
          codeScrollRef.current?.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
        },
      }
    );
  }, [onRegisterNav]);

  const activeRoomKey = useMemo(() => {
    if (selection.kind === 'room') return selection.id;
    return '-3,0';
  }, [selection]);

  const activeMapId = useMemo(() => {
    if (selection.kind === 'map') return selection.id;
    if (selection.kind === 'room') {
      const rm = getRoomByKey(snapshot, selection.id);
      if (rm?.mapId) return rm.mapId;
    }
    if (selection.kind === 'corridor') {
      return selection.id.split('|')[0];
    }
    return 'map_bog_drop_zone';
  }, [selection, snapshot]);

  const corridorMapId = useMemo(() => {
    if (snapshot.maps[activeMapId]?.corridorChunks?.length) return activeMapId;
    const found = Object.values(snapshot.maps).find((m) => m.corridorChunks?.length);
    return found?.id ?? activeMapId;
  }, [snapshot.maps, activeMapId]);

  const { code, filename, mime } = useMemo(() => {
    if (scope === 'room') {
      if (selection.kind === 'area' && snapshot.areas[selection.id]) {
        return {
          code: formatGenericEntityExport(snapshot.areas[selection.id], 'AreaWikiDefinition', 'area'),
          filename: `${selection.id}.ts`,
          mime: 'text/typescript;charset=utf-8',
        };
      }
      if (selection.kind === 'region' && snapshot.regions[selection.id]) {
        return {
          code: formatGenericEntityExport(snapshot.regions[selection.id], 'RegionDefinition', 'region'),
          filename: `${selection.id}.ts`,
          mime: 'text/typescript;charset=utf-8',
        };
      }
      if (selection.kind === 'biome' && snapshot.biomes[selection.id]) {
        return {
          code: formatGenericEntityExport(snapshot.biomes[selection.id], 'BiomeDefinition', 'biome'),
          filename: `${selection.id}.ts`,
          mime: 'text/typescript;charset=utf-8',
        };
      }
      const rm = getRoomByKey(snapshot, activeRoomKey);
      return {
        code: rm ? formatRoomExport(rm, true) : '// No room selected.',
        filename: exportFilenameForRoom(snapshot, activeRoomKey),
        mime: 'text/typescript;charset=utf-8',
      };
    }

    if (scope === 'map') {
      return {
        code: formatFullMapModuleExport(snapshot, activeMapId),
        filename: `${activeMapId}.ts`,
        mime: 'text/typescript;charset=utf-8',
      };
    }

    if (scope === 'corridors') {
      const chunks = snapshot.maps[corridorMapId]?.corridorChunks ?? [];
      return {
        code: formatCorridorChunksExport(corridorMapId, chunks),
        filename: `${corridorMapId}_corridors.ts`,
        mime: 'text/typescript;charset=utf-8',
      };
    }

    if (scope === 'changed') {
      return {
        code: formatChangedPatchExport(baseline, draft),
        filename: 'orion_world_patch.ts',
        mime: 'text/typescript;charset=utf-8',
      };
    }

    return {
      code: formatDraftBackupJson(draft),
      filename: 'orion_world_draft.json',
      mime: 'application/json;charset=utf-8',
    };
  }, [scope, selection, snapshot, baseline, draft, activeRoomKey, activeMapId, corridorMapId]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      onCopySuccess(`Copied ${filename} to clipboard`);
    } catch {
      onCopySuccess('Select text and copy manually (clipboard blocked)');
    }
  };

  const handleDownload = () => {
    triggerTextDownload(filename, code, mime);
    onCopySuccess(`Downloaded ${filename}`);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportDraft(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-0 bg-[#0b1117]">
      {/* Left column: Diff & Backup Controls */}
      <aside className="w-full lg:w-[300px] max-h-[38vh] lg:max-h-none shrink-0 bg-[#111820] border-b lg:border-b-0 lg:border-r border-[#1e293b] flex flex-col min-h-0">
        <div className="p-4 border-b border-[#1e293b] space-y-2 shrink-0">
          <h2 className="text-sm font-semibold text-[#e6edf3]">Local Drafts & Backup</h2>
          <p className="text-[11px] text-[#8b99aa] tabular-nums">
            {diffEntries.length} changed {diffEntries.length === 1 ? 'entry' : 'entries'} saved in browser
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] text-[#e6edf3] rounded cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <button
              type="button"
              disabled={diffEntries.length === 0}
              onClick={onResetAllDrafts}
              className="flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs bg-[#16202c] hover:bg-[#2a1618] border border-[#2d3d52] text-[#f87171] disabled:opacity-40 rounded cursor-pointer"
              title="Reset all local drafts to repository baseline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-1">
          <div className="px-1.5 pb-1 text-[11px] font-semibold text-[#8b99aa]">
            Modified Entries
          </div>
          {diffEntries.length === 0 ? (
            <p className="px-1.5 py-4 text-xs text-[#64748b]">
              No local changes yet. You can still export any existing room, map, or corridor chunk on the right.
            </p>
          ) : (
            diffEntries.map((entry) => (
              <button
                key={`${entry.kind}:${entry.key}`}
                type="button"
                onClick={() => onJumpToDiff(entry)}
                className="w-full text-left px-2.5 py-2 rounded hover:bg-[#16202c] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono-tabular text-[#cbd5e1] capitalize">{entry.kind}</span>
                  <span
                    className={
                      entry.status === 'added'
                        ? 'text-[#4ade80]'
                        : entry.status === 'deleted'
                        ? 'text-[#f87171]'
                        : 'text-[#d99b26]'
                    }
                  >
                    {entry.status}
                  </span>
                </div>
                <div className="text-xs text-[#e6edf3] truncate mt-0.5">{entry.label}</div>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* Right column: Code Preview */}
      <div className="flex-1 flex flex-col min-w-[320px] min-h-0">
        <div className="px-5 py-3 border-b border-[#1e293b] bg-[#111820] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 bg-[#0b1117] border border-[#1e293b] p-0.5 rounded overflow-x-auto">
            {(
              [
                ['changed', 'Changed Patch'],
                ['room', 'Current Entry'],
                ['map', 'Full Map File'],
                ['corridors', 'Corridor Chunks'],
                ['json', 'JSON Backup'],
              ] as Array<[ExportScope, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setScope(id)}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  scope === id
                    ? 'bg-[#16202c] text-[#d99b26]'
                    : 'text-[#8b99aa] hover:text-[#e6edf3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono-tabular text-[#8b99aa] hidden sm:inline">
              {filename}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] text-[#e6edf3] rounded whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#d99b26] hover:bg-[#e6a932] text-[#0b1117] rounded whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
          </div>
        </div>

        <div ref={codeScrollRef} className="flex-1 min-h-0 overflow-auto overscroll-contain p-5 bg-[#0b1117]">
          <pre className="font-mono-tabular text-xs leading-5 text-[#cbd5e1] whitespace-pre select-text">
            {code}
          </pre>
        </div>
      </div>
    </div>
  );
}
