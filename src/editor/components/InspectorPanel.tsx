/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  AetherCardinalDir,
  AetherNodeType,
  AreaWikiDefinition,
  BiomeDefinition,
  DesignSpecStatus,
  EnemySpawnMap,
  MapDefinition,
  RegionDefinition,
  RoomDefinition,
  RoomSafetyTier,
  SetPathCorridorSpec,
  VolumetricStairPrefabId,
} from '../../cartridges/orion/types';
import { isEntityModified } from '../draftStore';
import { ENEMY_ROLE_CHARS } from '../palette';
import type { DraftOverlay, EditorSelection, WorldSnapshot } from '../types';
import { getRoomByKey } from '../worldSnapshot';

interface InspectorPanelProps {
  snapshot: WorldSnapshot;
  draft: DraftOverlay;
  selection: EditorSelection;
  onUpdateRoom: (roomKey: string, patch: Partial<RoomDefinition>) => void;
  onUpdateRoute: (
    roomCoord: string,
    dir: AetherCardinalDir,
    targetCoord: string | null,
    reciprocal: boolean
  ) => void;
  onUpdateMap: (mapId: string, patch: Partial<MapDefinition>) => void;
  onUpdateArea: (areaId: string, patch: Partial<AreaWikiDefinition>) => void;
  onUpdateRegion: (regionId: string, patch: Partial<RegionDefinition>) => void;
  onUpdateBiome: (biomeId: string, patch: Partial<BiomeDefinition>) => void;
  onUpdateCorridor: (mapId: string, cx: number, cy: number, spec: SetPathCorridorSpec) => void;
  onDeleteCorridor: (mapId: string, cx: number, cy: number) => void;
  onResetEntity: (kind: 'room' | 'map' | 'area' | 'region' | 'biome', key: string) => void;
  onOpenGrid: (roomKey: string) => void;
}

const DIRS: AetherCardinalDir[] = ['N', 'E', 'S', 'W'];

export function InspectorPanel({
  snapshot,
  draft,
  selection,
  onUpdateRoom,
  onUpdateRoute,
  onUpdateMap,
  onUpdateArea,
  onUpdateRegion,
  onUpdateBiome,
  onUpdateCorridor,
  onDeleteCorridor,
  onResetEntity,
  onOpenGrid,
}: InspectorPanelProps) {
  let content: React.ReactNode = null;
  let title = 'Inspector';
  let subtitle = '';
  let resetInfo: { kind: 'room' | 'map' | 'area' | 'region' | 'biome'; key: string } | null = null;

  if (selection.kind === 'room') {
    const room = getRoomByKey(snapshot, selection.id);
    if (room) {
      title = room.coord;
      subtitle = `${room.scope === 'global' ? 'Global' : 'Local'} Room`;
      if (isEntityModified(draft, 'room', selection.id)) {
        resetInfo = { kind: 'room', key: selection.id };
      }
      content = (
        <RoomInspector
          snapshot={snapshot}
          roomKey={selection.id}
          room={room}
          onUpdate={(patch) => onUpdateRoom(selection.id, patch)}
          onUpdateRoute={onUpdateRoute}
          onOpenGrid={onOpenGrid}
        />
      );
    }
  } else if (selection.kind === 'map') {
    const mapDef = snapshot.maps[selection.id];
    if (mapDef) {
      title = mapDef.id;
      subtitle = 'Map Definition';
      if (isEntityModified(draft, 'map', mapDef.id)) {
        resetInfo = { kind: 'map', key: mapDef.id };
      }
      content = (
        <MapInspector
          snapshot={snapshot}
          mapDef={mapDef}
          onUpdate={(patch) => onUpdateMap(mapDef.id, patch)}
        />
      );
    }
  } else if (selection.kind === 'area') {
    const area = snapshot.areas[selection.id];
    if (area) {
      title = area.id;
      subtitle = 'Area Definition';
      if (isEntityModified(draft, 'area', area.id)) {
        resetInfo = { kind: 'area', key: area.id };
      }
      content = (
        <AreaInspector
          snapshot={snapshot}
          area={area}
          onUpdate={(patch) => onUpdateArea(area.id, patch)}
        />
      );
    }
  } else if (selection.kind === 'region') {
    const region = snapshot.regions[selection.id];
    if (region) {
      title = region.id;
      subtitle = 'Region Definition';
      if (isEntityModified(draft, 'region', region.id)) {
        resetInfo = { kind: 'region', key: region.id };
      }
      content = (
        <RegionInspector
          snapshot={snapshot}
          region={region}
          onUpdate={(patch) => onUpdateRegion(region.id, patch)}
        />
      );
    }
  } else if (selection.kind === 'biome') {
    const biome = snapshot.biomes[selection.id];
    if (biome) {
      title = biome.id;
      subtitle = 'Biome Definition';
      if (isEntityModified(draft, 'biome', biome.id)) {
        resetInfo = { kind: 'biome', key: biome.id };
      }
      content = (
        <BiomeInspector
          snapshot={snapshot}
          biome={biome}
          onUpdate={(patch) => onUpdateBiome(biome.id, patch)}
        />
      );
    }
  } else if (selection.kind === 'corridor') {
    const [mapId, coords] = selection.id.split('|');
    const [cx, cy] = coords.split(',').map(Number);
    const mapDef = snapshot.maps[mapId];
    const spec = mapDef?.corridorChunks?.find((c) => c.cx === cx && c.cy === cy);
    if (mapDef && spec) {
      title = `(${cx}, ${cy})`;
      subtitle = `Corridor Chunk · ${mapId}`;
      content = (
        <CorridorInspector
          snapshot={snapshot}
          mapId={mapId}
          spec={spec}
          onUpdate={(next) => onUpdateCorridor(mapId, cx, cy, next)}
          onDelete={() => onDeleteCorridor(mapId, cx, cy)}
        />
      );
    }
  }

  return (
    <aside className="w-[320px] shrink-0 bg-[#111820] border-l border-[#1e293b] flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-[#1e293b] flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-[#e6edf3] font-mono-tabular truncate">
            {title}
          </h2>
          <p className="text-[11px] text-[#8b99aa] truncate">{subtitle || 'Select an entry'}</p>
        </div>
        {resetInfo && (
          <button
            type="button"
            onClick={() => onResetEntity(resetInfo!.kind, resetInfo!.key)}
            className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-[#16202c] hover:bg-[#2a1a17] border border-[#2d3d52] text-[#f59e0b] rounded whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Revert
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-4">
        {content ?? (
          <p className="text-xs text-[#8b99aa]">
            Select any room, map, area, region, biome, or corridor chunk to edit its metadata.
          </p>
        )}
      </div>
    </aside>
  );
}

// ─── Collapsible Section Helper ──────────────────────────────────────────────

function Section({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-[#1e293b] pb-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-1.5 text-[11px] font-semibold text-[#cbd5e1] hover:text-[#e6edf3] mb-2 cursor-pointer"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5 text-[#64748b]" /> : <ChevronRight className="w-3.5 h-3.5 text-[#64748b]" />}
        <span>{title}</span>
      </button>
      {open && <div className="space-y-2.5">{children}</div>}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[10px] font-medium text-[#8b99aa]">{label}</span>
      {children}
    </label>
  );
}

const inputCls =
  'w-full px-2 py-1.5 text-xs bg-[#0b1117] border border-[#1e293b] rounded text-[#e6edf3] focus:border-[#d99b26]';
const monoInputCls = `${inputCls} font-mono-tabular`;

// ─── Room Inspector ──────────────────────────────────────────────────────────

function RoomInspector({
  snapshot,
  roomKey,
  room,
  onUpdate,
  onUpdateRoute,
  onOpenGrid,
}: {
  snapshot: WorldSnapshot;
  roomKey: string;
  room: RoomDefinition;
  onUpdate: (patch: Partial<RoomDefinition>) => void;
  onUpdateRoute: (
    roomCoord: string,
    dir: AetherCardinalDir,
    targetCoord: string | null,
    reciprocal: boolean
  ) => void;
  onOpenGrid: (roomKey: string) => void;
}) {
  const biomeIds = Object.keys(snapshot.biomes).sort();
  const mapIds = Object.keys(snapshot.maps).sort();
  const areaIds = Object.keys(snapshot.areas).sort();
  const regionIds = Object.keys(snapshot.regions).sort();
  const localCoords = Object.keys(snapshot.localRooms).sort();
  const enemyIds = Object.keys(snapshot.enemiesByType).sort();
  const itemIds = Object.keys(snapshot.itemsById).sort();

  const lighting = room.lighting ?? {};
  const cache = room.cache;

  const [newItemId, setNewItemId] = useState(itemIds[0] ?? '');
  const [newItemCount, setNewItemCount] = useState(1);

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => onOpenGrid(roomKey)}
        className="w-full py-1.5 text-xs font-medium bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] text-[#e6edf3] rounded cursor-pointer transition-colors"
      >
        Open in Grid Editor
      </button>

      <Section title="Identity">
        <Field label="Title">
          <input
            type="text"
            value={room.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            className={inputCls}
          />
        </Field>
        <Field label="Banner Title">
          <input
            type="text"
            value={room.bannerTitle}
            onChange={(e) => onUpdate({ bannerTitle: e.target.value })}
            className={inputCls}
          />
        </Field>
        <Field label="Landmark Label">
          <input
            type="text"
            value={room.landmarkLabel ?? ''}
            onChange={(e) => onUpdate({ landmarkLabel: e.target.value || undefined })}
            className={inputCls}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="ID">
            <input
              type="text"
              value={room.id ?? ''}
              onChange={(e) => onUpdate({ id: e.target.value || undefined })}
              className={monoInputCls}
            />
          </Field>
          <Field label="Node Type">
            <select
              value={room.nodeType ?? 'key'}
              onChange={(e) => onUpdate({ nodeType: e.target.value as AetherNodeType })}
              className={inputCls}
            >
              {(['key', 'general', 'side', 'loop', 'end'] as AetherNodeType[]).map((nt) => (
                <option key={nt} value={nt}>
                  {nt}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Map">
            <select
              value={room.mapId ?? ''}
              onChange={(e) => onUpdate({ mapId: e.target.value || undefined })}
              className={monoInputCls}
            >
              <option value="">None</option>
              {mapIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Biome">
            <select
              value={room.biomeId ?? ''}
              onChange={(e) => onUpdate({ biomeId: e.target.value || undefined })}
              className={monoInputCls}
            >
              <option value="">Inherit</option>
              {biomeIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Area">
            <select
              value={room.areaId}
              onChange={(e) => onUpdate({ areaId: e.target.value })}
              className={monoInputCls}
            >
              {areaIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Region">
            <select
              value={room.regionId ?? ''}
              onChange={(e) => onUpdate({ regionId: e.target.value || undefined })}
              className={monoInputCls}
            >
              <option value="">Inherit</option>
              {regionIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={Boolean(room.isWalledComplex)}
            onChange={(e) => onUpdate({ isWalledComplex: e.target.checked || undefined })}
            className="accent-[#d99b26]"
          />
          Walled Mini-Dungeon Complex
        </label>
      </Section>

      <Section title="Lighting Profile" defaultOpen={false}>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Safety Tier">
            <select
              value={lighting.safetyTier ?? ''}
              onChange={(e) =>
                onUpdate({
                  lighting: {
                    ...lighting,
                    safetyTier: (e.target.value || undefined) as RoomSafetyTier | undefined,
                  },
                })
              }
              className={inputCls}
            >
              <option value="">Default</option>
              <option value="sanctuary">sanctuary</option>
              <option value="trail">trail</option>
              <option value="hazard">hazard</option>
              <option value="abyss">abyss</option>
            </select>
          </Field>
          <Field label="Vision Radius (px)">
            <input
              type="number"
              min={32}
              max={240}
              value={lighting.playerVisionRadiusPx ?? ''}
              placeholder="90"
              onChange={(e) =>
                onUpdate({
                  lighting: {
                    ...lighting,
                    playerVisionRadiusPx: e.target.value ? Number(e.target.value) : undefined,
                  },
                })
              }
              className={monoInputCls}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Ambient Darkness (0–0.85)">
            <input
              type="number"
              step={0.02}
              min={0}
              max={0.85}
              value={lighting.ambientDarkness ?? ''}
              placeholder="0.45"
              onChange={(e) =>
                onUpdate({
                  lighting: {
                    ...lighting,
                    ambientDarkness: e.target.value === '' ? undefined : Number(e.target.value),
                  },
                })
              }
              className={monoInputCls}
            />
          </Field>
          <Field label="Corner Shadow (0–0.95)">
            <input
              type="number"
              step={0.02}
              min={0}
              max={0.95}
              value={lighting.cornerShadowIntensity ?? ''}
              placeholder="0.65"
              onChange={(e) =>
                onUpdate({
                  lighting: {
                    ...lighting,
                    cornerShadowIntensity: e.target.value === '' ? undefined : Number(e.target.value),
                  },
                })
              }
              className={monoInputCls}
            />
          </Field>
        </div>
        <Field label="Ambient Tint (Hex)">
          <input
            type="text"
            value={lighting.ambientTintColor ?? ''}
            placeholder="#38bdf8"
            onChange={(e) =>
              onUpdate({
                lighting: {
                  ...lighting,
                  ambientTintColor: e.target.value || undefined,
                },
              })
            }
            className={monoInputCls}
          />
        </Field>
      </Section>

      <Section title="Cardinal Routes" defaultOpen={room.scope !== 'global'}>
        <div className="space-y-1.5">
          {DIRS.map((dir) => {
            const desc = room.routes?.[dir];
            return (
              <div key={dir} className="flex items-center gap-1.5">
                <span className="w-5 text-[11px] font-mono-tabular font-semibold text-[#d99b26]">
                  {dir}
                </span>
                <select
                  value={desc?.targetKeyCoord ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateRoute(room.coord, dir, val || null, false);
                  }}
                  className={`${monoInputCls} flex-1`}
                >
                  <option value="">None</option>
                  {localCoords
                    .filter((c) => c !== room.coord)
                    .map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                </select>
                {desc && (
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={desc.routeTotal}
                    title="routeTotal general nodes"
                    onChange={(e) => {
                      const nextRoutes = { ...(room.routes ?? {}) };
                      nextRoutes[dir] = { ...desc, routeTotal: Number(e.target.value) || 0 };
                      onUpdate({ routes: nextRoutes });
                    }}
                    className="w-11 px-1 py-1 text-[11px] text-center font-mono-tabular bg-[#0b1117] border border-[#1e293b] rounded text-[#e6edf3]"
                  />
                )}
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Chunk Placement" defaultOpen={Boolean(room.chunkPlacement)}>
        {room.chunkPlacement ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Field label="startCx">
                <input
                  type="number"
                  value={room.chunkPlacement.startCx}
                  onChange={(e) =>
                    onUpdate({
                      chunkPlacement: {
                        ...room.chunkPlacement!,
                        startCx: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className={monoInputCls}
                />
              </Field>
              <Field label="startCy">
                <input
                  type="number"
                  value={room.chunkPlacement.startCy}
                  onChange={(e) =>
                    onUpdate({
                      chunkPlacement: {
                        ...room.chunkPlacement!,
                        startCy: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className={monoInputCls}
                />
              </Field>
              <Field label="chunksW">
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={room.chunkPlacement.chunksW}
                  onChange={(e) =>
                    onUpdate({
                      chunkPlacement: {
                        ...room.chunkPlacement!,
                        chunksW: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className={monoInputCls}
                />
              </Field>
              <Field label="chunksH">
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={room.chunkPlacement.chunksH}
                  onChange={(e) =>
                    onUpdate({
                      chunkPlacement: {
                        ...room.chunkPlacement!,
                        chunksH: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className={monoInputCls}
                />
              </Field>
            </div>
            <button
              type="button"
              onClick={() => onUpdate({ chunkPlacement: undefined })}
              className="text-[11px] text-[#f87171] hover:underline cursor-pointer"
            >
              Remove chunk placement
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() =>
              onUpdate({
                chunkPlacement: {
                  rx: 0,
                  ry: 0,
                  startCx: 20,
                  startCy: 20,
                  chunksW: 2,
                  chunksH: 2,
                },
              })
            }
            className="flex items-center gap-1 text-xs text-[#d99b26] hover:underline cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Chunk Placement
          </button>
        )}
      </Section>

      <Section title="Enemy Spawn Overrides" defaultOpen={Boolean(room.enemySpawnTypes)}>
        <EnemyOverrideEditor
          enemySpawnTypes={room.enemySpawnTypes}
          enemyIds={enemyIds}
          onChange={(next) => onUpdate({ enemySpawnTypes: next })}
        />
      </Section>

      <Section title="Supply Cache" defaultOpen={Boolean(cache)}>
        {cache ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Scrap">
                <input
                  type="number"
                  min={0}
                  value={cache.scrap}
                  onChange={(e) => onUpdate({ cache: { ...cache, scrap: Math.max(0, Number(e.target.value) || 0) } })}
                  className={monoInputCls}
                />
              </Field>
              <label className="flex items-end pb-1.5 gap-1.5 text-[11px] text-[#cbd5e1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cache.suppressBonusDrops)}
                  onChange={(e) =>
                    onUpdate({ cache: { ...cache, suppressBonusDrops: e.target.checked || undefined } })
                  }
                  className="accent-[#d99b26]"
                />
                No bonus drops
              </label>
            </div>
            <Field label="Toast Message">
              <input
                type="text"
                value={cache.toast}
                onChange={(e) => onUpdate({ cache: { ...cache, toast: e.target.value } })}
                className={inputCls}
              />
            </Field>
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-[#8b99aa]">Items</span>
              {cache.items.map((it, idx) => (
                <div key={`${it.itemId}-${idx}`} className="flex items-center gap-1.5 text-xs">
                  <span className="flex-1 font-mono-tabular text-[#cbd5e1] truncate">
                    {it.itemId}
                  </span>
                  <span className="font-mono-tabular text-[#8b99aa]">×{it.count}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        cache: {
                          ...cache,
                          items: cache.items.filter((_, i) => i !== idx),
                        },
                      })
                    }
                    className="p-0.5 text-[#8b99aa] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-1 pt-1">
                <select
                  value={newItemId}
                  onChange={(e) => setNewItemId(e.target.value)}
                  className={`${monoInputCls} flex-1`}
                >
                  {itemIds.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={newItemCount}
                  onChange={(e) => setNewItemCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-12 px-1 py-1.5 text-xs text-center font-mono-tabular bg-[#0b1117] border border-[#1e293b] rounded text-[#e6edf3]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newItemId) return;
                    onUpdate({
                      cache: {
                        ...cache,
                        items: [...cache.items, { itemId: newItemId, count: newItemCount }],
                      },
                    });
                  }}
                  className="p-1.5 rounded bg-[#16202c] border border-[#2d3d52] text-[#d99b26] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdate({ cache: undefined })}
              className="text-[11px] text-[#f87171] hover:underline cursor-pointer"
            >
              Remove cache definition
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() =>
              onUpdate({
                cache: { scrap: 20, items: [], toast: `LOOTED ${room.title.toUpperCase()}` },
              })
            }
            className="flex items-center gap-1 text-xs text-[#d99b26] hover:underline cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Cache Definition
          </button>
        )}
      </Section>

      {room.miniDungeonSpec && (
        <Section title="Mini-Dungeon Contract" defaultOpen={false}>
          <Field label="Boss Clear Flag">
            <input
              type="text"
              value={room.miniDungeonSpec.bossClearFlag}
              onChange={(e) =>
                onUpdate({
                  miniDungeonSpec: { ...room.miniDungeonSpec!, bossClearFlag: e.target.value },
                })
              }
              className={monoInputCls}
            />
          </Field>
          <Field label="Guardian Name">
            <input
              type="text"
              value={room.miniDungeonSpec.guardianName ?? ''}
              onChange={(e) =>
                onUpdate({
                  miniDungeonSpec: { ...room.miniDungeonSpec!, guardianName: e.target.value || undefined },
                })
              }
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#cbd5e1]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={room.miniDungeonSpec.oneWayEntry}
                onChange={(e) =>
                  onUpdate({
                    miniDungeonSpec: { ...room.miniDungeonSpec!, oneWayEntry: e.target.checked },
                  })
                }
                className="accent-[#d99b26]"
              />
              One-way entry
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={room.miniDungeonSpec.bossGatedExit}
                onChange={(e) =>
                  onUpdate({
                    miniDungeonSpec: { ...room.miniDungeonSpec!, bossGatedExit: e.target.checked },
                  })
                }
                className="accent-[#d99b26]"
              />
              Boss-gated exit
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={room.miniDungeonSpec.resetOnLeaveBeforeBoss}
                onChange={(e) =>
                  onUpdate({
                    miniDungeonSpec: { ...room.miniDungeonSpec!, resetOnLeaveBeforeBoss: e.target.checked },
                  })
                }
                className="accent-[#d99b26]"
              />
              Reset on leave
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={room.miniDungeonSpec.preserveLootedCaches}
                onChange={(e) =>
                  onUpdate({
                    miniDungeonSpec: { ...room.miniDungeonSpec!, preserveLootedCaches: e.target.checked },
                  })
                }
                className="accent-[#d99b26]"
              />
              Keep looted
            </label>
          </div>
        </Section>
      )}
    </div>
  );
}

// ─── Shared Enemy Spawn Override Editor ──────────────────────────────────────

function EnemyOverrideEditor({
  enemySpawnTypes,
  enemyIds,
  onChange,
}: {
  enemySpawnTypes: EnemySpawnMap | undefined;
  enemyIds: string[];
  onChange: (next: EnemySpawnMap | undefined) => void;
}) {
  const [roleChar, setRoleChar] = useState<string>('E');
  const [enemyId, setEnemyId] = useState<string>(enemyIds[0] ?? 'bog_crawler');

  const entries = Object.entries(enemySpawnTypes ?? {});

  const updateEntry = (ch: string, val: string | string[]) => {
    onChange({ ...(enemySpawnTypes ?? {}), [ch]: val });
  };

  const removeEntry = (ch: string) => {
    const copy = { ...(enemySpawnTypes ?? {}) };
    delete copy[ch];
    onChange(Object.keys(copy).length > 0 ? copy : undefined);
  };

  return (
    <div className="space-y-2">
      {entries.map(([ch, val]) => {
        const displayVal = Array.isArray(val) ? val.join(', ') : val;
        return (
          <div key={ch} className="flex items-center gap-1.5">
            <span className="w-5 text-center font-mono-tabular text-xs font-bold text-[#fb7185]">
              {ch}
            </span>
            <input
              type="text"
              value={displayVal}
              title="Single enemy ID or comma-separated ordered list"
              onChange={(e) => {
                const parts = e.target.value
                  .split(',')
                  .map((p) => p.trim())
                  .filter(Boolean);
                if (parts.length <= 1) updateEntry(ch, parts[0] ?? '');
                else updateEntry(ch, parts);
              }}
              className={`${monoInputCls} flex-1`}
            />
            <button
              type="button"
              onClick={() => removeEntry(ch)}
              className="p-1 text-[#8b99aa] hover:text-[#f87171] cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        );
      })}

      <div className="flex items-center gap-1 pt-1">
        <select
          value={roleChar}
          onChange={(e) => setRoleChar(e.target.value)}
          className="w-12 px-1 py-1.5 text-xs font-mono-tabular bg-[#0b1117] border border-[#1e293b] rounded text-[#e6edf3]"
        >
          {ENEMY_ROLE_CHARS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={enemyId}
          onChange={(e) => setEnemyId(e.target.value)}
          className={`${monoInputCls} flex-1`}
        >
          {enemyIds.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => updateEntry(roleChar, enemyId)}
          className="p-1.5 rounded bg-[#16202c] border border-[#2d3d52] text-[#d99b26] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-[10px] text-[#64748b]">
        Use comma-separated IDs for reading-order array overrides.
      </p>
    </div>
  );
}

// ─── Map / Area / Region / Biome / Corridor Inspectors ───────────────────────

function MapInspector({
  snapshot,
  mapDef,
  onUpdate,
}: {
  snapshot: WorldSnapshot;
  mapDef: MapDefinition;
  onUpdate: (patch: Partial<MapDefinition>) => void;
}) {
  return (
    <div className="space-y-4">
      <Section title="Map Metadata">
        <Field label="Name">
          <input type="text" value={mapDef.name} onChange={(e) => onUpdate({ name: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Title">
          <input type="text" value={mapDef.title} onChange={(e) => onUpdate({ title: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Description">
          <textarea
            rows={3}
            value={mapDef.description}
            onChange={(e) => onUpdate({ description: e.target.value })}
            className={`${inputCls} resize-y`}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Spec Status">
            <select
              value={mapDef.specStatus ?? 'LOCKED'}
              onChange={(e) => onUpdate({ specStatus: e.target.value as DesignSpecStatus })}
              className={inputCls}
            >
              <option value="LOCKED">LOCKED</option>
              <option value="UNDEFINED">UNDEFINED</option>
            </select>
          </Field>
          <Field label="Biome">
            <select
              value={mapDef.biomeId}
              onChange={(e) => onUpdate({ biomeId: e.target.value })}
              className={monoInputCls}
            >
              {Object.keys(snapshot.biomes).sort().map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Doc Reference">
          <input
            type="text"
            value={mapDef.docRef ?? ''}
            onChange={(e) => onUpdate({ docRef: e.target.value || undefined })}
            className={monoInputCls}
          />
        </Field>
      </Section>

      <Section title="Enemy Spawn Overrides" defaultOpen={false}>
        <EnemyOverrideEditor
          enemySpawnTypes={mapDef.enemySpawnTypes}
          enemyIds={Object.keys(snapshot.enemiesByType).sort()}
          onChange={(next) => onUpdate({ enemySpawnTypes: next })}
        />
      </Section>

      <Section title="Membership" defaultOpen={false}>
        <p className="text-[11px] text-[#8b99aa] tabular-nums">
          {mapDef.localRoomCoords.length} local rooms · {mapDef.globalRoomSlots.length} global slots · {mapDef.corridorChunks?.length ?? 0} corridor chunks
        </p>
      </Section>
    </div>
  );
}

function AreaInspector({
  snapshot,
  area,
  onUpdate,
}: {
  snapshot: WorldSnapshot;
  area: AreaWikiDefinition;
  onUpdate: (patch: Partial<AreaWikiDefinition>) => void;
}) {
  return (
    <div className="space-y-4">
      <Section title="Area Metadata">
        <Field label="Name">
          <input type="text" value={area.name} onChange={(e) => onUpdate({ name: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Recommended Levels">
          <input type="text" value={area.recommendedLevels} onChange={(e) => onUpdate({ recommendedLevels: e.target.value })} className={monoInputCls} />
        </Field>
        <Field label="Description">
          <textarea rows={3} value={area.description} onChange={(e) => onUpdate({ description: e.target.value })} className={`${inputCls} resize-y`} />
        </Field>
        <Field label="Lore">
          <textarea rows={3} value={area.lore} onChange={(e) => onUpdate({ lore: e.target.value })} className={`${inputCls} resize-y`} />
        </Field>
      </Section>
      <Section title="Enemy Spawn Overrides" defaultOpen={false}>
        <EnemyOverrideEditor
          enemySpawnTypes={area.enemySpawnTypes}
          enemyIds={Object.keys(snapshot.enemiesByType).sort()}
          onChange={(next) => onUpdate({ enemySpawnTypes: next })}
        />
      </Section>
    </div>
  );
}

function RegionInspector({
  snapshot,
  region,
  onUpdate,
}: {
  snapshot: WorldSnapshot;
  region: RegionDefinition;
  onUpdate: (patch: Partial<RegionDefinition>) => void;
}) {
  return (
    <div className="space-y-4">
      <Section title="Region Metadata">
        <Field label="Name">
          <input type="text" value={region.name} onChange={(e) => onUpdate({ name: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Culture">
          <input type="text" value={region.culture} onChange={(e) => onUpdate({ culture: e.target.value })} className={inputCls} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Desync Status">
            <select
              value={region.desyncStatus}
              onChange={(e) =>
                onUpdate({ desyncStatus: e.target.value as RegionDefinition['desyncStatus'] })
              }
              className={inputCls}
            >
              <option value="Synchronized">Synchronized</option>
              <option value="Drifting">Drifting</option>
              <option value="Severe Desync">Severe Desync</option>
            </select>
          </Field>
          <Field label="Default Biome">
            <select
              value={region.defaultBiomeId}
              onChange={(e) => onUpdate({ defaultBiomeId: e.target.value })}
              className={monoInputCls}
            >
              {Object.keys(snapshot.biomes).sort().map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Description">
          <textarea rows={3} value={region.description} onChange={(e) => onUpdate({ description: e.target.value })} className={`${inputCls} resize-y`} />
        </Field>
      </Section>
    </div>
  );
}

function BiomeInspector({
  snapshot,
  biome,
  onUpdate,
}: {
  snapshot: WorldSnapshot;
  biome: BiomeDefinition;
  onUpdate: (patch: Partial<BiomeDefinition>) => void;
}) {
  return (
    <div className="space-y-4">
      <Section title="Biome Metadata">
        <Field label="Name">
          <input type="text" value={biome.name} onChange={(e) => onUpdate({ name: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Description">
          <textarea rows={3} value={biome.description} onChange={(e) => onUpdate({ description: e.target.value })} className={`${inputCls} resize-y`} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Mud Slow Mult">
            <input
              type="number"
              step={0.05}
              value={biome.tileRules.mudSlowMultiplier}
              onChange={(e) =>
                onUpdate({
                  tileRules: { ...biome.tileRules, mudSlowMultiplier: Number(e.target.value) || 0.7 },
                })
              }
              className={monoInputCls}
            />
          </Field>
          <Field label="Corrosive DPS">
            <input
              type="number"
              value={biome.tileRules.corrosiveDamagePerSec}
              onChange={(e) =>
                onUpdate({
                  tileRules: { ...biome.tileRules, corrosiveDamagePerSec: Number(e.target.value) || 0 },
                })
              }
              className={monoInputCls}
            />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer">
          <input
            type="checkbox"
            checked={biome.tileRules.corrosiveWater}
            onChange={(e) =>
              onUpdate({ tileRules: { ...biome.tileRules, corrosiveWater: e.target.checked } })
            }
            className="accent-[#d99b26]"
          />
          Corrosive water active
        </label>
      </Section>

      <Section title="Enemy Spawn Defaults" defaultOpen={false}>
        <EnemyOverrideEditor
          enemySpawnTypes={biome.enemySpawnTypes}
          enemyIds={Object.keys(snapshot.enemiesByType).sort()}
          onChange={(next) => onUpdate({ enemySpawnTypes: next })}
        />
      </Section>
    </div>
  );
}

function CorridorInspector({
  snapshot,
  mapId,
  spec,
  onUpdate,
  onDelete,
}: {
  snapshot: WorldSnapshot;
  mapId: string;
  spec: SetPathCorridorSpec;
  onUpdate: (next: SetPathCorridorSpec) => void;
  onDelete: () => void;
}) {
  const prefabIds = Object.keys(snapshot.stairPrefabs) as VolumetricStairPrefabId[];
  const toggleWall = (dir: AetherCardinalDir) => {
    const cur = new Set(spec.walledSides ?? []);
    if (cur.has(dir)) cur.delete(dir);
    else cur.add(dir);
    const list = Array.from(cur);
    onUpdate({ ...spec, walledSides: list.length > 0 ? list : undefined });
  };

  return (
    <div className="space-y-4">
      <Section title="Corridor Chunk">
        <p className="text-[11px] text-[#8b99aa] font-mono-tabular">
          Map: {mapId} · ({spec.cx}, {spec.cy})
        </p>
        <Field label="Title">
          <input
            type="text"
            value={spec.title}
            onChange={(e) => onUpdate({ ...spec, title: e.target.value })}
            className={inputCls}
          />
        </Field>
        <Field label="Orientation">
          <select
            value={spec.orientation}
            onChange={(e) =>
              onUpdate({ ...spec, orientation: e.target.value as SetPathCorridorSpec['orientation'] })
            }
            className={monoInputCls}
          >
            <option value="H">H</option>
            <option value="V">V</option>
            <option value="CROSS">CROSS</option>
          </select>
        </Field>
        <div className="space-y-1">
          <span className="text-[10px] font-medium text-[#8b99aa]">Walled Sides</span>
          <div className="grid grid-cols-4 gap-1">
            {DIRS.map((d) => {
              const active = Boolean(spec.walledSides?.includes(d));
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleWall(d)}
                  className={`py-1 text-xs font-mono-tabular rounded border cursor-pointer ${
                    active
                      ? 'bg-[#1d2a3a] border-[#d99b26] text-[#e6edf3]'
                      : 'bg-[#0b1117] border-[#1e293b] text-[#8b99aa]'
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(spec.isCorrosiveChannel)}
            onChange={(e) =>
              onUpdate({ ...spec, isCorrosiveChannel: e.target.checked || undefined })
            }
            className="accent-[#d99b26]"
          />
          Corrosive water channel
        </label>
        <Field label="Volumetric Stair Prefab">
          <select
            value={spec.stairPrefab ?? ''}
            onChange={(e) =>
              onUpdate({
                ...spec,
                stairPrefab: (e.target.value || undefined) as VolumetricStairPrefabId | undefined,
              })
            }
            className={monoInputCls}
          >
            <option value="">None</option>
            {prefabIds.map((pid) => (
              <option key={pid} value={pid}>
                {snapshot.stairPrefabs[pid].code} · {pid}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          onClick={onDelete}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs bg-[#2a1618] border border-[#5c262b] text-[#f87171] rounded cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Remove Corridor Chunk
        </button>
      </Section>
    </div>
  );
}
