/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { FlipHorizontal2 } from 'lucide-react';
import type { RoomDefinition, VolumetricStairPrefabId } from '../../cartridges/orion/types';
import {
  getCellVisual,
  PALETTE_GROUP_LABELS,
  PALETTE_ORDER,
  type PaletteGroup,
} from '../palette';
import type { GridTool, WorldSnapshot } from '../types';
import { resolveEnemyAtRoomCell, resolveTileForRoom } from '../worldSnapshot';

interface PaletteDockProps {
  snapshot: WorldSnapshot;
  room: RoomDefinition | undefined;
  activeChar: string;
  activeTool: GridTool;
  selectedPrefabId: VolumetricStairPrefabId;
  prefabMirrorX: boolean;
  onSelectChar: (char: string) => void;
  onSelectPrefab: (id: VolumetricStairPrefabId) => void;
  onToggleMirror: () => void;
}

export function PaletteDock({
  snapshot,
  room,
  activeChar,
  activeTool,
  selectedPrefabId,
  prefabMirrorX,
  onSelectChar,
  onSelectPrefab,
  onToggleMirror,
}: PaletteDockProps) {
  const [group, setGroup] = useState<PaletteGroup>('terrain');
  const prefabEntries = Object.values(snapshot.stairPrefabs);

  const isPrefabMode = activeTool === 'prefab';

  const chars = PALETTE_ORDER[group];

  const handleHorizontalWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  return (
    <div className="bg-[#111820] border-t border-[#1e293b] px-4 py-2.5 flex flex-col gap-2 shrink-0">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 bg-[#0b1117] border border-[#1e293b] p-0.5 rounded">
          {(['terrain', 'walls', 'props', 'spawns'] as PaletteGroup[]).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !isPrefabMode && group === g
                  ? 'bg-[#16202c] text-[#e6edf3]'
                  : 'text-[#8b99aa] hover:text-[#e6edf3]'
              }`}
            >
              {PALETTE_GROUP_LABELS[g]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#8b99aa] min-w-0 truncate">
          {isPrefabMode ? (
            <>
              <span className="text-[#e6edf3] font-medium whitespace-nowrap">Stair Prefab Stamp</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onToggleMirror}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  prefabMirrorX
                    ? 'bg-[#1d2a3a] border-[#d99b26] text-[#e6edf3]'
                    : 'bg-[#16202c] border-[#2d3d52] text-[#cbd5e1] hover:text-[#e6edf3]'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                Mirror X: {prefabMirrorX ? 'On' : 'Off'}
              </button>
            </>
          ) : (
            (() => {
              const vis = getCellVisual(activeChar, resolveTileForRoom(snapshot, room, activeChar));
              const resolvedEnemy =
                room && group === 'spawns'
                  ? resolveEnemyAtRoomCell(snapshot, room, activeChar, 0)
                  : undefined;
              return (
                <>
                  <span className="font-mono-tabular text-[#e6edf3] font-semibold">
                    '{activeChar}'
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate text-[#cbd5e1]">{vis.label}</span>
                  {resolvedEnemy?.enemyType && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        {resolvedEnemy.enemyType} ({resolvedEnemy.source})
                      </span>
                    </>
                  )}
                </>
              );
            })()
          )}
        </div>
      </div>

      {isPrefabMode ? (
        <div onWheel={handleHorizontalWheel} className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {prefabEntries.map((spec) => {
            const active = spec.id === selectedPrefabId;
            return (
              <button
                key={spec.id}
                type="button"
                onClick={() => onSelectPrefab(spec.id)}
                className={`px-2.5 py-1.5 rounded border text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1d2a3a] border-[#d99b26] text-[#e6edf3]'
                    : 'bg-[#0b1117] border-[#1e293b] text-[#9aa9bc] hover:bg-[#16202c] hover:text-[#e6edf3]'
                }`}
                title={`${spec.label} · ${spec.connectionRole}`}
              >
                <span className="font-mono-tabular text-[11px] font-semibold">{spec.code}</span>
                <span className="ml-1.5 text-[10px] text-[#8b99aa]">
                  {spec.grid[0]?.length ?? 0}×{spec.grid.length}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div onWheel={handleHorizontalWheel} className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {chars.map((ch) => {
            const tileDef = resolveTileForRoom(snapshot, room, ch);
            const vis = getCellVisual(ch, tileDef);
            const isActive = activeChar === ch;
            const enemyInfo =
              room && group === 'spawns'
                ? resolveEnemyAtRoomCell(snapshot, room, ch, 0)
                : undefined;
            const hint =
              group === 'spawns' && enemyInfo?.enemyType
                ? enemyInfo.enemyType
                : vis.label;

            return (
              <button
                key={ch}
                type="button"
                onClick={() => onSelectChar(ch)}
                title={`'${ch}' — ${hint}`}
                className={`flex items-center gap-2 px-2 py-1.5 rounded border transition-colors shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#1d2a3a] border-[#d99b26]'
                    : 'bg-[#0b1117] border-[#1e293b] hover:bg-[#16202c]'
                }`}
              >
                <span
                  className="w-6 h-6 rounded flex items-center justify-center font-mono-tabular text-xs font-bold border"
                  style={{
                    backgroundColor: vis.bg,
                    color: vis.fg,
                    borderColor: vis.border ?? '#263344',
                  }}
                >
                  {ch}
                </span>
                <span className="text-[11px] text-[#cbd5e1] max-w-[110px] truncate whitespace-nowrap">
                  {group === 'spawns' && enemyInfo?.enemyType ? enemyInfo.enemyType : vis.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
