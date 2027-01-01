/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ALL_DUNGEON_MAP_SPECS,
  CHUNK_COLS,
  CHUNK_ROWS,
  EXPANSE_CHUNKS_X,
  EXPANSE_CHUNKS_Y,
  EXPANSE_TOTAL_COLS,
  EXPANSE_TOTAL_ROWS,
  SET_PATH_CORRIDOR_BY_CHUNK,
  UNIFIED_BOG_ROOM_PLACEMENTS,
  type UnifiedBogRoomPlacement,
} from '../cartridges/orion/constants';
import {
  resizeAsciiGridPreservingStairs,
  VOLUMETRIC_STAIR_PREFAB_CATALOG,
} from '../cartridges/orion/database/world/global/volumetricStairPrefabs';
import type { AetherCardinalDir, RoomDefinition } from '../cartridges/orion/types';
import {
  routeOverrideKey,
  type AttachedInstanceRecord,
  type CardinalSide,
  type WorldDraftState,
} from './draftStore';

export type WorldLayerId = 'overworld' | 'dungeons' | 'procedural';

export interface PlacedRoomRect {
  key: string;
  coord: string;
  title: string;
  regionLabel: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Inner authored room offset within padded chunk block, if any */
  rawX: number;
  rawY: number;
  rawW: number;
  rawH: number;
  /** Baseline logical `(x, y)` before any drag override (used to compute reset/delta) */
  baseX?: number;
  baseY?: number;
  isModified: boolean;
  isCorridor?: boolean;
  isGenerated?: boolean;
  isCustom?: boolean;
  isMoved?: boolean;
  isInstance?: boolean;
  instanceId?: string;
  parentKey?: string;
  triggerChar?: string;
  editable: boolean;
  removable: boolean;
  layer: WorldLayerId;
}

export interface LayerSectionLabel {
  text: string;
  x: number;
  y: number;
}

export interface LayerLink {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  label: string;
  color?: string;
}

export interface ComposedWorldLayer {
  id: WorldLayerId;
  width: number;
  height: number;
  /** Shift added to logical coordinates to keep all rendered cells >= 0. */
  originX: number;
  originY: number;
  /** Packed ASCII byte grid (charCodeAt) of length width * height. 0 = void/empty. */
  cells: Uint8Array;
  rooms: PlacedRoomRect[];
  labels: LayerSectionLabel[];
  links: LayerLink[];
  focusRect: { x: number; y: number; w: number; h: number };
}

export interface TemplateCatalogEntry {
  key: string;
  title: string;
  category: 'Global Templates' | 'Bog Chunks' | 'Stair Prefabs' | 'Authored Rooms';
  subtitle: string;
  grid: string[];
}

export interface InstanceCatalogEntry {
  key: string;
  title: string;
  kind: 'instance' | 'dungeon' | 'room';
  category: 'Isolated Instances' | 'Dungeon Entrances' | 'Global Templates' | 'Authored Rooms';
  subtitle: string;
  grid: string[];
}

export interface BaselineWorldData {
  roomsByCoord: Record<string, RoomDefinition>;
  globalRoomsByKey: Record<string, RoomDefinition>;
}

const WALLED_BOG_ROOM_COORDS = new Set<string>([
  '-2,1',
  '-1,2',
  '1,0',
  '0,2',
  '1,2',
  '2,-2',
  '2,2',
]);

const BASE_LANDMARK_CHUNKS: Record<string, { title: string; grid10x9: string[] }> = {
  '4,6': {
    title: 'Drowned Reliquary Shrine',
    grid10x9: [
      '###....###',
      '#,P~~~~P,#',
      '#,~~::~~,#',
      '#,~::!:~,#',
      '...:C::...',
      '#,~~::~~,#',
      '#,~~~~~~,#',
      '#,P....P,#',
      '###....###',
    ],
  },
  '8,42': {
    title: 'Sunken Brood Mire Nest',
    grid10x9: [
      '###~~~~###',
      '#,P~~~~P,#',
      '#,~~~~~~,#',
      '#,~::::~,#',
      '~~::V!::~~',
      '#,~::::~,#',
      '#,~~~~~~,#',
      '#,P.C..P,#',
      '###~~~~###',
    ],
  },
  '57,10': {
    title: 'Overgrown Munitions Depot',
    grid10x9: [
      '###;;;;###',
      '###;;;;###',
      '##;;::;;##',
      '#,;:::;;,#',
      ';;;:V:;;;;',
      '#,;;:C:;,#',
      '##;;::;;##',
      '###;;;;###',
      '###;;;;###',
    ],
  },
};

const BASE_BOG_WILD_TEMPLATES: Array<{ key: string; title: string; grid: string[] }> = [
  {
    key: 'bog_wild:0',
    title: 'Downed Timber Crossing',
    grid: [
      '###....###',
      '#,P....P,#',
      '#,##..##,#',
      '#,......,#',
      '..........',
      '#,..~~..,#',
      '#,##~~##,#',
      '#,......,#',
      '###....###',
    ],
  },
  {
    key: 'bog_wild:1',
    title: 'Mire Pool Causeway',
    grid: [
      '###....###',
      '#,~~..~~,#',
      '#,~~::~~,#',
      '#,..::..,#',
      '....::....',
      '#,..::..,#',
      '#,~~::~~,#',
      '#,~~..~~,#',
      '###....###',
    ],
  },
  {
    key: 'bog_wild:2',
    title: 'Sunken Pillar Grove',
    grid: [
      '###::::###',
      '#,P::::P,#',
      '#,..::..,#',
      '#,P.::.P,#',
      '::::..::::',
      '#,P.::.P,#',
      '#,..::..,#',
      '#,P::::P,#',
      '###::::###',
    ],
  },
  {
    key: 'bog_wild:3',
    title: 'Peat Bog Hollow',
    grid: [
      '###;;;;###',
      '#,;;;;;;,#',
      '#,;.##.;,#',
      '#,;;..;;,#',
      ';;;;..;;;;',
      '#,;;..;;,#',
      '#,;.~~.;,#',
      '#,;;;;;;,#',
      '###;;;;###',
    ],
  },
  {
    key: 'bog_wild:4',
    title: 'Corrosive Creek Bridge',
    grid: [
      '###....###',
      '#,~~~~~~,#',
      '#,~~::~~,#',
      '#,..::..,#',
      '::::..::::',
      '#,..::..,#',
      '#,~~::~~,#',
      '#,~~~~~~,#',
      '###....###',
    ],
  },
  {
    key: 'bog_wild:5',
    title: 'Overgrown Flagstone Trail',
    grid: [
      '###....###',
      '#,P.::.P,#',
      '#,..::..,#',
      '#,##::##,#',
      '..........',
      '#,##::##,#',
      '#,..::..,#',
      '#,P.::.P,#',
      '###....###',
    ],
  },
];

const BASE_DEEP_FOG_DUNGEON_KEY = 'bog_deep_fog';
const BASE_DEEP_FOG_DUNGEON_GRID: string[] = [
  '##########',
  '#,P~~~~P,#',
  '#,~::::~,#',
  '#,::::::,#',
  '::::.:V::#',
  '#,::::::,#',
  '#,~::::~,#',
  '#,P~~~~P,#',
  '##########',
];

function isRoomDefinition(val: unknown): val is RoomDefinition {
  return (
    typeof val === 'object' &&
    val !== null &&
    'coord' in val &&
    'grid' in val &&
    'areaId' in val &&
    Array.isArray((val as RoomDefinition).grid)
  );
}

let cachedBaseline: BaselineWorldData | null = null;

/** Auto-discovers all authored local rooms AND global procedural room templates in `overworld/`. */
export function getBaselineWorldData(): BaselineWorldData {
  if (cachedBaseline) return cachedBaseline;

  const modules = import.meta.glob<Record<string, unknown>>(
    '../cartridges/orion/database/world/overworld/**/*.ts',
    { eager: true }
  );

  const roomsByCoord: Record<string, RoomDefinition> = {};
  const globalRoomsByKey: Record<string, RoomDefinition> = {};

  for (const mod of Object.values(modules)) {
    for (const exportedValue of Object.values(mod)) {
      if (!isRoomDefinition(exportedValue)) continue;
      if (exportedValue.scope === 'global') {
        const key = exportedValue.coord || `global:${exportedValue.id}`;
        globalRoomsByKey[key] = exportedValue;
      } else {
        roomsByCoord[exportedValue.coord] = exportedValue;
      }
    }
  }

  cachedBaseline = { roomsByCoord, globalRoomsByKey };
  return cachedBaseline;
}

/** Returns baseline (unedited) ASCII grid for any authored, global, bog-chunk, landmark, or stair prefab key. */
export function getBaselineGridForKey(key: string): string[] {
  const { roomsByCoord, globalRoomsByKey } = getBaselineWorldData();
  if (roomsByCoord[key]) return roomsByCoord[key].grid;
  if (globalRoomsByKey[key]) return globalRoomsByKey[key].grid;

  const bogWild = BASE_BOG_WILD_TEMPLATES.find((t) => t.key === key);
  if (bogWild) return bogWild.grid;

  if (key === BASE_DEEP_FOG_DUNGEON_KEY) return BASE_DEEP_FOG_DUNGEON_GRID;

  if (key.startsWith('landmark:')) {
    const ck = key.slice('landmark:'.length);
    if (BASE_LANDMARK_CHUNKS[ck]) return BASE_LANDMARK_CHUNKS[ck].grid10x9;
  }

  if (key.startsWith('stair:')) {
    const id = key.slice('stair:'.length) as keyof typeof VOLUMETRIC_STAIR_PREFAB_CATALOG;
    if (VOLUMETRIC_STAIR_PREFAB_CATALOG[id]) return VOLUMETRIC_STAIR_PREFAB_CATALOG[id].grid;
  }

  return ['.'];
}

export function getEffectiveGridForKey(key: string, drafts: WorldDraftState): string[] {
  return drafts.rooms[key] ?? drafts.customRooms[key]?.grid ?? getBaselineGridForKey(key);
}

export function getRoomTitleForKey(key: string, drafts?: WorldDraftState): string {
  if (drafts?.customRooms[key]) return drafts.customRooms[key].title;
  const { roomsByCoord, globalRoomsByKey } = getBaselineWorldData();
  if (roomsByCoord[key]) return roomsByCoord[key].title;
  if (globalRoomsByKey[key]) return globalRoomsByKey[key].title;

  const bogWild = BASE_BOG_WILD_TEMPLATES.find((t) => t.key === key);
  if (bogWild) return bogWild.title;

  if (key === BASE_DEEP_FOG_DUNGEON_KEY) return 'Deep-Fog Pocket Dungeon';

  if (key.startsWith('landmark:')) {
    const ck = key.slice('landmark:'.length);
    if (BASE_LANDMARK_CHUNKS[ck]) return BASE_LANDMARK_CHUNKS[ck].title;
  }

  if (key.startsWith('stair:')) {
    const id = key.slice('stair:'.length) as keyof typeof VOLUMETRIC_STAIR_PREFAB_CATALOG;
    const spec = VOLUMETRIC_STAIR_PREFAB_CATALOG[id];
    if (spec) return `${spec.code} · ${spec.label}`;
  }

  return key;
}

/** Catalog of attachable isolated instances, dungeon entrances, global templates, and authored rooms. */
export function getInstanceCatalog(drafts: WorldDraftState): InstanceCatalogEntry[] {
  const { roomsByCoord, globalRoomsByKey } = getBaselineWorldData();
  const out: InstanceCatalogEntry[] = [];
  const used = new Set<string>();

  // 1. Isolated instances (e.g., bedivere_instance or rooms without routes/chunkPlacement)
  for (const room of Object.values(roomsByCoord)) {
    const isIsolated =
      room.coord.includes('instance') ||
      Boolean(room.id?.includes('instance')) ||
      (!room.routes && !UNIFIED_BOG_ROOM_PLACEMENTS.some((p) => p.roomCoord === room.coord));
    if (!isIsolated) continue;
    const g = drafts.rooms[room.coord] ?? room.grid;
    used.add(room.coord);
    out.push({
      key: room.coord,
      title: room.title,
      kind: 'instance',
      category: 'Isolated Instances',
      subtitle: `${room.coord} · ${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  // 2. Dungeon entrances from ALL_DUNGEON_MAP_SPECS
  for (const spec of Object.values(ALL_DUNGEON_MAP_SPECS)) {
    const firstRoom = spec.floors.find((f) => f.rooms.length > 0)?.rooms[0];
    if (!firstRoom) continue;
    const def = roomsByCoord[firstRoom.coord];
    const g = drafts.rooms[firstRoom.coord] ?? def?.grid ?? ['.'];
    out.push({
      key: firstRoom.coord,
      title: `${spec.name} (${def?.title ?? firstRoom.coord})`,
      kind: 'dungeon',
      category: 'Dungeon Entrances',
      subtitle: `${firstRoom.coord} · ${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  // 3. Global templates
  for (const [key, room] of Object.entries(globalRoomsByKey)) {
    const g = drafts.rooms[key] ?? room.grid;
    out.push({
      key,
      title: room.title,
      kind: 'room',
      category: 'Global Templates',
      subtitle: `${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  // 4. All other authored rooms
  const rest = Object.values(roomsByCoord)
    .filter((r) => !used.has(r.coord))
    .sort((a, b) => a.title.localeCompare(b.title));
  for (const room of rest) {
    const g = drafts.rooms[room.coord] ?? room.grid;
    out.push({
      key: room.coord,
      title: room.title,
      kind: 'room',
      category: 'Authored Rooms',
      subtitle: `${room.coord} · ${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  return out;
}

function defaultSideAnchor(
  parent: { x: number; y: number; w: number; h: number },
  childW: number,
  childH: number,
  side: CardinalSide,
  gap: number,
  stackIndex: number
): { x: number; y: number } {
  const stagger = stackIndex * 4;
  if (side === 'N') return { x: parent.x + Math.floor((parent.w - childW) / 2) + stagger, y: parent.y - childH - gap };
  if (side === 'S') return { x: parent.x + Math.floor((parent.w - childW) / 2) + stagger, y: parent.y + parent.h + gap };
  if (side === 'W') return { x: parent.x - childW - gap, y: parent.y + Math.floor((parent.h - childH) / 2) + stagger };
  return { x: parent.x + parent.w + gap, y: parent.y + Math.floor((parent.h - childH) / 2) + stagger };
}

function sideCenter(
  rect: { x: number; y: number; w: number; h: number },
  side: CardinalSide
): { x: number; y: number } {
  if (side === 'N') return { x: rect.x + rect.w / 2, y: rect.y };
  if (side === 'S') return { x: rect.x + rect.w / 2, y: rect.y + rect.h };
  if (side === 'W') return { x: rect.x, y: rect.y + rect.h / 2 };
  return { x: rect.x + rect.w, y: rect.y + rect.h / 2 };
}

function oppositeSide(side: CardinalSide): CardinalSide {
  if (side === 'N') return 'S';
  if (side === 'S') return 'N';
  if (side === 'W') return 'E';
  return 'W';
}

/** Complete catalog of templates available in the Replace Room picker. */
export function getTemplateCatalog(drafts: WorldDraftState): TemplateCatalogEntry[] {
  const { roomsByCoord, globalRoomsByKey } = getBaselineWorldData();
  const out: TemplateCatalogEntry[] = [];

  for (const [key, room] of Object.entries(globalRoomsByKey)) {
    const g = drafts.rooms[key] ?? room.grid;
    out.push({
      key,
      title: room.title,
      category: 'Global Templates',
      subtitle: `${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  for (const wild of BASE_BOG_WILD_TEMPLATES) {
    const g = drafts.rooms[wild.key] ?? wild.grid;
    out.push({
      key: wild.key,
      title: wild.title,
      category: 'Bog Chunks',
      subtitle: `${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }
  const deepG = drafts.rooms[BASE_DEEP_FOG_DUNGEON_KEY] ?? BASE_DEEP_FOG_DUNGEON_GRID;
  out.push({
    key: BASE_DEEP_FOG_DUNGEON_KEY,
    title: 'Deep-Fog Pocket Dungeon',
    category: 'Bog Chunks',
    subtitle: `${deepG[0]?.length ?? 0}×${deepG.length}`,
    grid: deepG,
  });
  for (const [ck, lm] of Object.entries(BASE_LANDMARK_CHUNKS)) {
    const k = `landmark:${ck}`;
    const g = drafts.rooms[k] ?? lm.grid10x9;
    out.push({
      key: k,
      title: lm.title,
      category: 'Bog Chunks',
      subtitle: `chunk ${ck} · ${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  for (const spec of Object.values(VOLUMETRIC_STAIR_PREFAB_CATALOG)) {
    const k = `stair:${spec.id}`;
    const g = drafts.rooms[k] ?? spec.grid;
    out.push({
      key: k,
      title: `${spec.code} · ${spec.label}`,
      category: 'Stair Prefabs',
      subtitle: `${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  const authoredSorted = Object.values(roomsByCoord).sort((a, b) => a.title.localeCompare(b.title));
  for (const room of authoredSorted) {
    const g = drafts.rooms[room.coord] ?? room.grid;
    out.push({
      key: room.coord,
      title: room.title,
      category: 'Authored Rooms',
      subtitle: `${room.coord} · ${g[0]?.length ?? 0}×${g.length}`,
      grid: g,
    });
  }

  return out;
}

export function getEffectiveRouteTotal(
  coord: string,
  dir: AetherCardinalDir,
  drafts: WorldDraftState
): number {
  const k = routeOverrideKey(coord, dir);
  if (typeof drafts.routeTotals[k] === 'number') return drafts.routeTotals[k];
  const { roomsByCoord } = getBaselineWorldData();
  return roomsByCoord[coord]?.routes?.[dir]?.routeTotal ?? 0;
}

function isDoorwayOpeningTile(ch: string | undefined): boolean {
  return ch === '.' || ch === ',' || ch === ':' || ch === ';' || ch === 'G' || ch === 'M' || ch === '/';
}

function hashChunk(cx: number, cy: number): number {
  let h = (cx * 374761393 + cy * 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function getChunkDistanceFromSetPath(cx: number, cy: number): number {
  let minD = 999;
  for (const p of UNIFIED_BOG_ROOM_PLACEMENTS) {
    const dx = cx < p.startCx ? p.startCx - cx : cx >= p.startCx + p.chunksW ? cx - (p.startCx + p.chunksW - 1) : 0;
    const dy = cy < p.startCy ? p.startCy - cy : cy >= p.startCy + p.chunksH ? cy - (p.startCy + p.chunksH - 1) : 0;
    const d = Math.max(dx, dy);
    if (d < minD) minD = d;
    if (minD === 0) return 0;
  }
  for (const c of Object.values(SET_PATH_CORRIDOR_BY_CHUNK)) {
    const d = Math.max(Math.abs(cx - c.cx), Math.abs(cy - c.cy));
    if (d < minD) minD = d;
    if (minD === 0) return 0;
  }
  return minD;
}

function swapFloor(grid: string[], floorChar: string): string[] {
  if (floorChar === '.') return [...grid];
  return grid.map((row) => row.replace(/\./g, floorChar));
}

function mirrorGridX(grid: string[]): string[] {
  return grid.map((row) => row.split('').reverse().join(''));
}

function buildStairChunkWithOverride(
  prefabId: string,
  floorChar: string,
  mirrorX: boolean | undefined,
  openTerraceSide: 'E' | 'W' | 'BOTH',
  drafts: WorldDraftState
): string[] {
  const baseGrid = getEffectiveGridForKey(`stair:${prefabId}`, drafts);
  let body = swapFloor(baseGrid, floorChar);
  if (mirrorX) body = mirrorGridX(body);
  const body10x7 = resizeAsciiGridPreservingStairs(body, 10, 7, floorChar);
  const leftEdge = openTerraceSide === 'W' || openTerraceSide === 'BOTH' ? floorChar : ',';
  const rightEdge = openTerraceSide === 'E' || openTerraceSide === 'BOTH' ? floorChar : ',';
  const terraceRow = `${leftEdge}${floorChar.repeat(8)}${rightEdge}`;
  return [terraceRow, ...body10x7, terraceRow];
}

function stampAuthoredBogRoomBlock(
  placement: UnifiedBogRoomPlacement,
  roomDef: RoomDefinition | undefined,
  rawGrid: string[]
): {
  grid: string[];
  offsetCol: number;
  offsetRow: number;
  rawCols: number;
  rawRows: number;
} {
  const blockCols = placement.chunksW * CHUNK_COLS;
  const blockRows = placement.chunksH * CHUNK_ROWS;
  const rawRows = Math.max(1, rawGrid.length);
  const rawCols = Math.max(1, ...rawGrid.map((r) => (r ? r.length : 0)));

  const offsetCol =
    placement.roomCoord === '3,0'
      ? 3
      : Math.max(0, Math.floor((blockCols - rawCols) / 2));

  const offsetRow =
    placement.roomCoord === '0,0'
      ? 1
      : placement.roomCoord === '3,2' ||
          placement.roomCoord === '3,0' ||
          placement.roomCoord === 'bog_raid_camp'
        ? 0
        : placement.roomCoord === 'bog_orc_mc1' ||
            placement.roomCoord === 'bog_orc_mc2' ||
            placement.roomCoord === 'bog_orc_mc3'
          ? 2
          : Math.max(0, Math.floor((blockRows - rawRows) / 2));

  const isWalledComplexRoom = Boolean(
    roomDef?.isWalledComplex || WALLED_BOG_ROOM_COORDS.has(placement.roomCoord)
  );
  const defaultPadChar = isWalledComplexRoom ? '#' : ',';
  const block: string[][] = Array.from({ length: blockRows }, () =>
    Array.from({ length: blockCols }, () => defaultPadChar)
  );

  for (let r = 0; r < rawRows && offsetRow + r < blockRows; r++) {
    const line = rawGrid[r] || '';
    for (let c = 0; c < rawCols && offsetCol + c < blockCols; c++) {
      const ch = line[c];
      block[offsetRow + r][offsetCol + c] = !ch || ch === ' ' ? defaultPadChar : ch;
    }
  }

  const hasExplicitRoutes = Boolean(roomDef?.routes);
  let hasNorthDoor = hasExplicitRoutes ? Boolean(roomDef?.routes?.N) : false;
  let hasSouthDoor = hasExplicitRoutes ? Boolean(roomDef?.routes?.S) : false;
  let hasWestDoor = hasExplicitRoutes ? Boolean(roomDef?.routes?.W) : false;
  let hasEastDoor = hasExplicitRoutes ? Boolean(roomDef?.routes?.E) : false;

  if (!hasExplicitRoutes || !isWalledComplexRoom) {
    for (let c = offsetCol + 1; c <= offsetCol + rawCols - 2 && c < blockCols; c++) {
      if (isDoorwayOpeningTile(block[offsetRow]?.[c])) hasNorthDoor = true;
      if (isDoorwayOpeningTile(block[offsetRow + rawRows - 1]?.[c])) hasSouthDoor = true;
    }
    for (let r = offsetRow + 1; r <= offsetRow + rawRows - 2 && r < blockRows; r++) {
      if (isDoorwayOpeningTile(block[r]?.[offsetCol])) hasWestDoor = true;
      if (isDoorwayOpeningTile(block[r]?.[offsetCol + rawCols - 1])) hasEastDoor = true;
    }
  } else if (isWalledComplexRoom && placement.roomCoord !== '2,2') {
    if (!hasNorthDoor) for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) block[offsetRow][c] = '#';
    if (!hasSouthDoor) {
      const southRow = Math.min(blockRows - 1, offsetRow + rawRows - 1);
      for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) block[southRow][c] = '#';
    }
    if (!hasWestDoor) for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) block[r][offsetCol] = '#';
    if (!hasEastDoor) {
      const eastCol = Math.min(blockCols - 1, offsetCol + rawCols - 1);
      for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) block[r][eastCol] = '#';
    }
  }

  if (placement.roomCoord === '-3,0') {
    const projectBorder = (ch: string | undefined, isNorthHalf: boolean, isSouthWall: boolean): string => {
      if (ch === '~' || ch === '.' || ch === ':' || ch === ',' || ch === '#') return ch;
      if (ch === 'P') return isNorthHalf ? '~' : isSouthWall ? '#' : ',';
      return isNorthHalf ? '~' : ',';
    };
    for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) {
      const padCh = projectBorder(block[offsetRow]?.[c], true, false);
      for (let r = 0; r < offsetRow; r++) block[r][c] = padCh;
    }
    for (let r = 0; r < offsetRow; r++) {
      for (let c = 0; c < offsetCol; c++) block[r][c] = '~';
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = '~';
    }
    for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) {
      const localRow = r - offsetRow;
      const padCh = projectBorder(block[r]?.[offsetCol], localRow < 10, localRow >= 20);
      for (let c = 0; c < offsetCol; c++) block[r][c] = padCh;
    }
    const eastEdgeCol = Math.min(blockCols - 1, offsetCol + rawCols - 1);
    for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) {
      const localRow = r - offsetRow;
      const edgeCh = block[r]?.[eastEdgeCol];
      const padCh = edgeCh === 'P' ? 'P' : projectBorder(edgeCh, localRow < 10, localRow >= 18);
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = padCh;
    }
    const southEdgeRow = Math.min(blockRows - 1, offsetRow + rawRows - 1);
    for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) {
      const padCh = projectBorder(block[southEdgeRow]?.[c], false, true);
      for (let r = offsetRow + rawRows; r < blockRows; r++) block[r][c] = padCh;
    }
    for (let r = offsetRow + rawRows; r < blockRows; r++) {
      for (let c = 0; c < offsetCol; c++) block[r][c] = '#';
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = '#';
    }
  } else if (placement.roomCoord === '1,-1' || placement.roomCoord === '0,0') {
    const isCampsite = placement.roomCoord === '0,0';
    const projectSeq = (ch: string | undefined, sealWater = false): string => {
      if (ch === 'P' || ch === '#' || ch === ',' || ch === '.' || ch === ':' || ch === ';') return ch;
      if (ch === '~') return sealWater ? 'P' : '~';
      return isCampsite ? 'P' : '#';
    };
    for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) {
      const padCh = projectSeq(block[offsetRow]?.[c], isCampsite);
      for (let r = 0; r < offsetRow; r++) block[r][c] = padCh;
    }
    const nw = projectSeq(block[offsetRow]?.[offsetCol], isCampsite);
    const ne = projectSeq(block[offsetRow]?.[Math.min(blockCols - 1, offsetCol + rawCols - 1)], isCampsite);
    for (let r = 0; r < offsetRow; r++) {
      for (let c = 0; c < offsetCol; c++) block[r][c] = nw;
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = ne;
    }
    const southEdgeRow = Math.min(blockRows - 1, offsetRow + rawRows - 1);
    for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) {
      const padCh = projectSeq(block[southEdgeRow]?.[c], isCampsite);
      for (let r = offsetRow + rawRows; r < blockRows; r++) block[r][c] = padCh;
    }
    const sw = projectSeq(block[southEdgeRow]?.[offsetCol], isCampsite);
    const se = projectSeq(block[southEdgeRow]?.[Math.min(blockCols - 1, offsetCol + rawCols - 1)], isCampsite);
    for (let r = offsetRow + rawRows; r < blockRows; r++) {
      for (let c = 0; c < offsetCol; c++) block[r][c] = sw;
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = se;
    }
    for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) {
      const padCh = projectSeq(block[r]?.[offsetCol], false);
      for (let c = 0; c < offsetCol; c++) block[r][c] = padCh;
    }
    const eastEdgeCol = Math.min(blockCols - 1, offsetCol + rawCols - 1);
    for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) {
      const padCh = projectSeq(block[r]?.[eastEdgeCol], isCampsite);
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = padCh;
    }
  } else if (
    placement.roomCoord === '3,2' ||
    placement.roomCoord === '3,0' ||
    placement.roomCoord === 'bog_raid_camp'
  ) {
    const projectPath = (ch: string | undefined): string =>
      ch === 'P' || ch === '#' || ch === ',' || ch === '.' || ch === ':' || ch === ';' || ch === '~' ? ch : '#';
    for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) {
      const padCh = projectPath(block[offsetRow]?.[c]);
      for (let r = 0; r < offsetRow; r++) block[r][c] = padCh;
    }
    const nw = projectPath(block[offsetRow]?.[offsetCol]);
    const ne = projectPath(block[offsetRow]?.[Math.min(blockCols - 1, offsetCol + rawCols - 1)]);
    for (let r = 0; r < offsetRow; r++) {
      for (let c = 0; c < offsetCol; c++) block[r][c] = nw;
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = ne;
    }
    const southEdgeRow = Math.min(blockRows - 1, offsetRow + rawRows - 1);
    for (let c = offsetCol; c < offsetCol + rawCols && c < blockCols; c++) {
      const padCh = projectPath(block[southEdgeRow]?.[c]);
      for (let r = offsetRow + rawRows; r < blockRows; r++) block[r][c] = padCh;
    }
    const sw = projectPath(block[southEdgeRow]?.[offsetCol]);
    const se = projectPath(block[southEdgeRow]?.[Math.min(blockCols - 1, offsetCol + rawCols - 1)]);
    for (let r = offsetRow + rawRows; r < blockRows; r++) {
      for (let c = 0; c < offsetCol; c++) block[r][c] = sw;
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = se;
    }
    for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) {
      const padCh = projectPath(block[r]?.[offsetCol]);
      for (let c = 0; c < offsetCol; c++) block[r][c] = padCh;
    }
    const eastEdgeCol = Math.min(blockCols - 1, offsetCol + rawCols - 1);
    for (let r = offsetRow; r < offsetRow + rawRows && r < blockRows; r++) {
      const padCh = projectPath(block[r]?.[eastEdgeCol]);
      for (let c = offsetCol + rawCols; c < blockCols; c++) block[r][c] = padCh;
    }
  } else {
    const midCol = Math.floor(blockCols / 2);
    const midRow = Math.floor(blockRows / 2);
    const seamFloor = isWalledComplexRoom ? ';' : ':';
    if (hasNorthDoor) for (let r = 0; r < offsetRow; r++) { block[r][midCol - 1] = seamFloor; block[r][midCol] = seamFloor; }
    if (hasSouthDoor) for (let r = offsetRow + rawRows; r < blockRows; r++) { block[r][midCol - 1] = seamFloor; block[r][midCol] = seamFloor; }
    if (hasWestDoor) for (let c = 0; c < offsetCol; c++) { block[midRow - 1][c] = seamFloor; block[midRow][c] = seamFloor; }
    if (hasEastDoor) for (let c = offsetCol + rawCols; c < blockCols; c++) { block[midRow - 1][c] = seamFloor; block[midRow][c] = seamFloor; }
  }

  return {
    grid: block.map((row) => row.join('')),
    offsetCol,
    offsetRow,
    rawCols,
    rawRows,
  };
}

function buildCorridorChunk(cx: number, cy: number, drafts: WorldDraftState): string[] | null {
  const corridor = SET_PATH_CORRIDOR_BY_CHUNK[`${cx},${cy}`];
  if (!corridor) return null;

  let grid10x9: string[];
  if (corridor.stairPrefab) {
    const isWestHalf = corridor.walledSides?.includes('W') || corridor.title.endsWith('(West)');
    const isEastHalf = corridor.walledSides?.includes('E') || corridor.title.endsWith('(East)');
    const openTerraceSide: 'E' | 'W' | 'BOTH' =
      isWestHalf && !isEastHalf ? 'E' : isEastHalf && !isWestHalf ? 'W' : 'BOTH';
    const floorChar = corridor.stairFloorChar ?? (corridor.walledSides?.length ? ';' : '.');
    grid10x9 = buildStairChunkWithOverride(
      corridor.stairPrefab,
      floorChar,
      corridor.stairMirrorX,
      openTerraceSide,
      drafts
    );
  } else if (corridor.isCorrosiveChannel) {
    grid10x9 =
      corridor.orientation === 'H'
        ? [',,,~~~~,,,', ',,P~~~~P,,', ',,~~~~~~,,', '~~~~~~~~~~', '~~.~~~~.~~', '~~~~~~~~~~', ',,~~~~~~,,', ',,P~~~~P,,', ',,,~~~~,,,']
        : [',,,~~~~,,,', ',,P~~~~P,,', ',,~~.~~~,,', ',,~~~~~~,,', '~~~~.~~~~~', ',,~~~~~~,,', ',,~~~.~~,,', ',,P~~~~P,,', ',,,~~~~,,,'];
  } else {
    grid10x9 =
      corridor.orientation === 'H'
        ? [',,,::::,,,', ',,P::::P,,', ',,~~::~~,,', '::::::::::', '::::::::::', '::::::::::', ',,~~::~~,,', ',,P::::P,,', ',,,::::,,,']
        : [',,,::::,,,', ',,P::::P,,', ',,~~::~~,,', ',..::::..,', '::::::::::', ',..::::..,', ',,~~::~~,,', ',,P::::P,,', ',,,::::,,,'];
  }

  if (corridor.stairPrefab && corridor.stairHiddenLoot) {
    const lootCandidates: Array<[number, number]> = [
      [2, 2], [7, 2], [3, 2], [6, 2], [2, 3], [7, 3],
      [1, 2], [8, 2], [1, 0], [8, 0], [1, 8], [8, 8],
    ];
    for (const [lx, ly] of lootCandidates) {
      const ch = grid10x9[ly]?.[lx];
      if (ch === '.' || ch === ';' || ch === ':') {
        const rowChars = grid10x9[ly].split('');
        rowChars[lx] = corridor.stairHiddenLoot;
        grid10x9[ly] = rowChars.join('');
        break;
      }
    }
  }

  return finalizeChunk(grid10x9, cx, cy, false, corridor.walledSides);
}

function finalizeChunk(
  rawGrid10x9: string[],
  cx: number,
  cy: number,
  hasDeepDungeon: boolean,
  walledSides?: Array<'N' | 'S' | 'E' | 'W'>
): string[] {
  const matrix = Array.from({ length: CHUNK_ROWS }, (_, r) => {
    const row = String(rawGrid10x9[r] ?? '');
    return row
      .padEnd(CHUNK_COLS, '#')
      .slice(0, CHUNK_COLS)
      .split('')
      .map((ch) => (!ch || ch === ' ' ? '#' : ch));
  });

  if (hasDeepDungeon) {
    for (let c = 0; c < CHUNK_COLS; c++) { matrix[0][c] = '#'; matrix[CHUNK_ROWS - 1][c] = '#'; }
    for (let r = 0; r < CHUNK_ROWS; r++) {
      matrix[r][CHUNK_COLS - 1] = '#';
      matrix[r][0] = r === 4 && cx > 0 ? ':' : '#';
    }
  } else {
    if (cy > 0) {
      matrix[0][4] = matrix[0][4] === '#' ? '.' : matrix[0][4];
      matrix[0][5] = matrix[0][5] === '#' ? '.' : matrix[0][5];
    }
    if (cy < EXPANSE_CHUNKS_Y - 1) {
      matrix[CHUNK_ROWS - 1][4] = matrix[CHUNK_ROWS - 1][4] === '#' ? '.' : matrix[CHUNK_ROWS - 1][4];
      matrix[CHUNK_ROWS - 1][5] = matrix[CHUNK_ROWS - 1][5] === '#' ? '.' : matrix[CHUNK_ROWS - 1][5];
    }
    if (cx > 0) matrix[4][0] = matrix[4][0] === '#' ? '.' : matrix[4][0];
    if (cx < EXPANSE_CHUNKS_X - 1) matrix[4][CHUNK_COLS - 1] = matrix[4][CHUNK_COLS - 1] === '#' ? '.' : matrix[4][CHUNK_COLS - 1];
    if (walledSides?.length) {
      if (walledSides.includes('N')) for (let c = 0; c < CHUNK_COLS; c++) matrix[0][c] = '#';
      if (walledSides.includes('S')) for (let c = 0; c < CHUNK_COLS; c++) matrix[CHUNK_ROWS - 1][c] = '#';
      if (walledSides.includes('W')) for (let r = 0; r < CHUNK_ROWS; r++) matrix[r][0] = '#';
      if (walledSides.includes('E')) for (let r = 0; r < CHUNK_ROWS; r++) matrix[r][CHUNK_COLS - 1] = '#';
    }
  }

  if (cy === 0 && !hasDeepDungeon) for (let c = 0; c < CHUNK_COLS; c++) matrix[0][c] = c >= 3 && c <= 6 ? '.' : ',';
  if (cy === EXPANSE_CHUNKS_Y - 1 && !hasDeepDungeon) for (let c = 0; c < CHUNK_COLS; c++) matrix[CHUNK_ROWS - 1][c] = c >= 3 && c <= 6 ? '.' : ',';
  if (cx === 0 && !hasDeepDungeon) for (let r = 0; r < CHUNK_ROWS; r++) matrix[r][0] = r >= 3 && r <= 5 ? '.' : ',';
  if (cx === EXPANSE_CHUNKS_X - 1 && !hasDeepDungeon) for (let r = 0; r < CHUNK_ROWS; r++) matrix[r][CHUNK_COLS - 1] = r >= 3 && r <= 5 ? '.' : ',';

  return matrix.map((r) => r.join(''));
}

function writeGrid(
  cells: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  grid: string[]
): void {
  for (let r = 0; r < grid.length; r++) {
    const y = y0 + r;
    if (y < 0 || y >= height) continue;
    const row = grid[r] || '';
    const base = y * width;
    for (let c = 0; c < row.length; c++) {
      const x = x0 + c;
      if (x < 0 || x >= width) continue;
      cells[base + x] = row.charCodeAt(c);
    }
  }
}

function carveHCorridor(
  cells: Uint8Array,
  width: number,
  height: number,
  xStart: number,
  xEnd: number,
  yMid: number,
  floorChar = ':'
): void {
  const from = Math.min(xStart, xEnd);
  const to = Math.max(xStart, xEnd);
  const f = floorChar.charCodeAt(0);
  const w = '#'.charCodeAt(0);
  for (let x = from; x <= to; x++) {
    if (x < 0 || x >= width) continue;
    if (yMid - 2 >= 0 && cells[(yMid - 2) * width + x] === 0) cells[(yMid - 2) * width + x] = w;
    if (yMid - 1 >= 0) cells[(yMid - 1) * width + x] = f;
    if (yMid >= 0 && yMid < height) cells[yMid * width + x] = f;
    if (yMid + 1 < height && cells[(yMid + 1) * width + x] === 0) cells[(yMid + 1) * width + x] = w;
  }
}

function carveVCorridor(
  cells: Uint8Array,
  width: number,
  height: number,
  xMid: number,
  yStart: number,
  yEnd: number,
  floorChar = ':'
): void {
  const from = Math.min(yStart, yEnd);
  const to = Math.max(yStart, yEnd);
  const f = floorChar.charCodeAt(0);
  const w = '#'.charCodeAt(0);
  for (let y = from; y <= to; y++) {
    if (y < 0 || y >= height) continue;
    if (xMid - 2 >= 0 && cells[y * width + (xMid - 2)] === 0) cells[y * width + (xMid - 2)] = w;
    if (xMid - 1 >= 0) cells[y * width + (xMid - 1)] = f;
    if (xMid >= 0 && xMid < width) cells[y * width + xMid] = f;
    if (xMid + 1 < width && cells[y * width + (xMid + 1)] === 0) cells[y * width + (xMid + 1)] = w;
  }
}

function gridDims(grid: string[]): { w: number; h: number } {
  const h = Math.max(1, grid.length);
  const w = Math.max(1, ...grid.map((r) => r.length));
  return { w, h };
}

function pickRouteTemplateKeys(fromCoord: string, toCoord: string): string[] {
  const { globalRoomsByKey } = getBaselineWorldData();
  const keys = Object.keys(globalRoomsByKey);
  const has = (k: string) => keys.includes(k);
  const isDrift = fromCoord === '7,0' || toCoord === '7,0';
  if (isDrift && has('global:aether_conduit_hall')) return ['global:aether_conduit_hall'];
  const isRuins =
    fromCoord.startsWith('4,') || fromCoord.startsWith('5,') || fromCoord.startsWith('6,') ||
    fromCoord.startsWith('8,') || fromCoord.startsWith('9,') || fromCoord.startsWith('10,');
  if (isRuins) {
    const out = ['global:pillar_sanctuary', 'global:ruined_arcade'].filter(has);
    if (out.length) return out;
  }
  const bog = ['global:marsh_crossing', 'global:sinkhole_bridge'].filter(has);
  return bog.length ? bog : keys;
}

/**
 * Composes the continuous stitched Overworld:
 * - Full 620×450 Sunken Bog Expanse chunk grid (honoring wilds, landmark & stair prefab overrides)
 * - Eastern adjoining hubs with dynamic `routeTotal` spacing that visibly stitches matching procedural template rooms!
 */
export function composeOverworldLayer(drafts: WorldDraftState): ComposedWorldLayer {
  const { roomsByCoord } = getBaselineWorldData();

  const easternCoords = [
    '5,0', '4,2', '4,0',
    '6,-1', '6,0', '6,1',
    '8,-1', '8,0', '8,1', '8,2',
    '9,-1', '9,0', '10,0', '7,0',
  ];

  const dimOf = (coord: string) => {
    const g = drafts.rooms[coord] ?? roomsByCoord[coord]?.grid ?? ['.'];
    return gridDims(g);
  };

  // Horizontal & vertical gap dynamically expands by `routeTotal` * template room width/height
  const baseGap = 4;
  const tplStepW = 16 + 2; // Global templates are 16 wide + 2-tile doorway seam
  const tplStepH = 12 + 2; // Global templates are 11-12 tall + 2-tile doorway seam

  const hGapFor = (from: string, to: string, dir: AetherCardinalDir): number => {
    const count = getEffectiveRouteTotal(from, dir, drafts);
    return count > 0 ? count * tplStepW + 2 : baseGap;
    void to;
  };
  const vGapFor = (from: string, dir: AetherCardinalDir): number => {
    const count = getEffectiveRouteTotal(from, dir, drafts);
    return count > 0 ? count * tplStepH + 2 : baseGap;
  };

  const eastStartX = EXPANSE_TOTAL_COLS + 6;
  const anchorY = 31 * CHUNK_ROWS;

  const pos: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const setPos = (coord: string, x: number, y: number) => {
    const { w, h } = dimOf(coord);
    pos[coord] = { x, y, w, h };
  };

  const d40 = dimOf('4,0');
  const d50 = dimOf('5,0');
  const d42 = dimOf('4,2');
  const d60 = dimOf('6,0');
  const d6n1 = dimOf('6,-1');
  const d61 = dimOf('6,1');
  const d80 = dimOf('8,0');
  const d8n1 = dimOf('8,-1');
  const d81 = dimOf('8,1');
  const d82 = dimOf('8,2');
  const d90 = dimOf('9,0');
  const d9n1 = dimOf('9,-1');

  const gap54 = Math.max(hGapFor('4,0', '5,0', 'W'), hGapFor('4,0', '4,2', 'W'));
  const westColW = Math.max(d50.w, d42.w);
  const btX = eastStartX + westColW + gap54;
  setPos('4,0', btX, anchorY);
  setPos('5,0', btX - gap54 - d50.w, anchorY);
  setPos('4,2', btX - gap54 - d42.w, anchorY + d50.h + Math.max(baseGap, vGapFor('5,0', 'S')));

  const gap46 = hGapFor('4,0', '6,0', 'E');
  const w6X = btX + d40.w + gap46;
  const col6W = Math.max(d60.w, d6n1.w, d61.w);
  setPos('6,0', w6X + Math.floor((col6W - d60.w) / 2), anchorY + Math.floor((d40.h - d60.h) / 2));
  setPos('6,-1', w6X + Math.floor((col6W - d6n1.w) / 2), pos['6,0'].y - d6n1.h - vGapFor('6,0', 'N'));
  setPos('6,1', w6X + Math.floor((col6W - d61.w) / 2), pos['6,0'].y + d60.h + vGapFor('6,0', 'S'));

  const gap68 = Math.max(hGapFor('6,0', '8,0', 'E'), hGapFor('6,-1', '8,-1', 'E'), hGapFor('6,1', '8,1', 'E'));
  const w8X = w6X + col6W + gap68;
  const col8W = Math.max(d80.w, d8n1.w, d81.w, d82.w);
  setPos('8,0', w8X + Math.floor((col8W - d80.w) / 2), pos['6,0'].y + Math.floor((d60.h - d80.h) / 2));
  setPos('8,-1', w8X + Math.floor((col8W - d8n1.w) / 2), pos['8,0'].y - d8n1.h - vGapFor('8,0', 'N'));
  setPos('8,1', w8X + Math.floor((col8W - d81.w) / 2), pos['8,0'].y + d80.h + vGapFor('8,0', 'S'));
  setPos('8,2', w8X + Math.floor((col8W - d82.w) / 2), pos['8,1'].y + d81.h + vGapFor('8,1', 'S'));

  const gap89 = Math.max(hGapFor('8,0', '9,0', 'E'), hGapFor('8,-1', '9,-1', 'E'));
  const w9X = w8X + col8W + gap89;
  const col9W = Math.max(d90.w, d9n1.w);
  setPos('9,0', w9X + Math.floor((col9W - d90.w) / 2), pos['8,0'].y + Math.floor((d80.h - d90.h) / 2));
  setPos('9,-1', w9X + Math.floor((col9W - d9n1.w) / 2), pos['9,0'].y - d9n1.h - vGapFor('9,0', 'N'));

  const gap910 = hGapFor('9,0', '10,0', 'E');
  setPos('10,0', w9X + col9W + gap910, pos['9,0'].y + Math.floor((d90.h - dimOf('10,0').h) / 2));

  setPos('7,0', w6X + Math.floor((col6W - dimOf('7,0').w) / 2), pos['6,1'].y + d61.h + baseGap * 3);

  // Compute dynamic bounds across eastern hubs, dragged room overrides, custom rooms & attached instances
  const bogBasePos: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const placement of UNIFIED_BOG_ROOM_PLACEMENTS) {
    bogBasePos[placement.roomCoord] = {
      x: placement.startCx * CHUNK_COLS,
      y: placement.startCy * CHUNK_ROWS,
      w: placement.chunksW * CHUNK_COLS,
      h: placement.chunksH * CHUNK_ROWS,
    };
  }

  const resolvedHubPos: Record<string, { x: number; y: number; w: number; h: number; baseX: number; baseY: number; isMoved: boolean }> = {};
  for (const coord of easternCoords) {
    const p = pos[coord];
    if (!p) continue;
    const ov = drafts.roomPositions[coord];
    resolvedHubPos[coord] = {
      x: ov ? ov.x : p.x,
      y: ov ? ov.y : p.y,
      w: p.w,
      h: p.h,
      baseX: p.x,
      baseY: p.y,
      isMoved: Boolean(ov),
    };
  }

  const overworldCustomRooms = Object.values(drafts.customRooms).filter(
    (c) => c.layer === 'overworld' && !drafts.removed[c.key]
  );

  // Resolve attached instances for visible Overworld parent rooms
  interface ResolvedInst {
    inst: AttachedInstanceRecord;
    parentKey: string;
    x: number;
    y: number;
    w: number;
    h: number;
    grid: string[];
    parentRect: { x: number; y: number; w: number; h: number };
  }
  const resolvedInstances: ResolvedInst[] = [];
  const getLogicalParentRect = (pk: string): { x: number; y: number; w: number; h: number } | null => {
    if (drafts.removed[pk]) return null;
    if (resolvedHubPos[pk]) return resolvedHubPos[pk];
    const bog = bogBasePos[pk];
    if (bog) {
      const ov = drafts.roomPositions[pk];
      return { x: ov ? ov.x : bog.x, y: ov ? ov.y : bog.y, w: bog.w, h: bog.h };
    }
    const cust = drafts.customRooms[pk];
    if (cust && cust.layer === 'overworld') {
      const g = drafts.rooms[cust.key] ?? cust.grid;
      const d = gridDims(g);
      const ov = drafts.roomPositions[cust.key];
      return { x: ov ? ov.x : cust.x, y: ov ? ov.y : cust.y, w: d.w, h: d.h };
    }
    return null;
  };

  for (const [pk, list] of Object.entries(drafts.attachedInstances)) {
    const parentRect = getLogicalParentRect(pk);
    if (!parentRect) continue;
    const perSideCount: Record<CardinalSide, number> = { N: 0, E: 0, S: 0, W: 0 };
    for (const inst of list) {
      const grid = getEffectiveGridForKey(inst.targetKey, drafts);
      const { w, h } = gridDims(grid);
      const idx = perSideCount[inst.side]++;
      const anchor = defaultSideAnchor(parentRect, w, h, inst.side, 6, idx);
      resolvedInstances.push({
        inst,
        parentKey: pk,
        x: anchor.x + (inst.offsetX ?? 0),
        y: anchor.y + (inst.offsetY ?? 0),
        w,
        h,
        grid,
        parentRect,
      });
    }
  }

  let totalW = EXPANSE_TOTAL_COLS;
  let totalH = EXPANSE_TOTAL_ROWS;
  let minX = 0;
  let minY = 0;
  const expandBounds = (x: number, y: number, w: number, h: number) => {
    minX = Math.min(minX, x - 8);
    minY = Math.min(minY, y - 8);
    totalW = Math.max(totalW, x + w + 8);
    totalH = Math.max(totalH, y + h + 8);
  };

  for (const coord of easternCoords) {
    const p = resolvedHubPos[coord];
    if (p) expandBounds(p.x, p.y, p.w, p.h);
  }
  for (const placement of UNIFIED_BOG_ROOM_PLACEMENTS) {
    const ov = drafts.roomPositions[placement.roomCoord];
    if (ov) expandBounds(ov.x, ov.y, placement.chunksW * CHUNK_COLS, placement.chunksH * CHUNK_ROWS);
  }
  for (const cust of overworldCustomRooms) {
    const d = gridDims(drafts.rooms[cust.key] ?? cust.grid);
    const ov = drafts.roomPositions[cust.key];
    expandBounds(ov ? ov.x : cust.x, ov ? ov.y : cust.y, d.w, d.h);
  }
  for (const ri of resolvedInstances) {
    expandBounds(ri.x, ri.y, ri.w, ri.h);
  }

  const xShift = minX < 0 ? -minX : 0;
  const yShift = minY < 0 ? -minY : 0;
  totalW += xShift;
  totalH += yShift;
  for (const p of Object.values(resolvedHubPos)) {
    p.x += xShift;
    p.y += yShift;
  }

  const cells = new Uint8Array(totalW * totalH);
  const rooms: PlacedRoomRect[] = [];
  const labels: LayerSectionLabel[] = [];
  const links: LayerLink[] = [];

  const bogChunkOccupied = new Set<string>();
  for (const placement of UNIFIED_BOG_ROOM_PLACEMENTS) {
    for (let dy = 0; dy < placement.chunksH; dy++) {
      for (let dx = 0; dx < placement.chunksW; dx++) {
        bogChunkOccupied.add(`${placement.startCx + dx},${placement.startCy + dy}`);
      }
    }
  }

  // 1. Fill Bog non-room chunks (honoring edited Procedural templates!)
  for (let cy = 0; cy < EXPANSE_CHUNKS_Y; cy++) {
    for (let cx = 0; cx < EXPANSE_CHUNKS_X; cx++) {
      const ck = `${cx},${cy}`;
      if (bogChunkOccupied.has(ck)) continue;

      const corridorGrid = buildCorridorChunk(cx, cy, drafts);
      if (corridorGrid) {
        writeGrid(cells, totalW, totalH, cx * CHUNK_COLS + xShift, cy * CHUNK_ROWS + yShift, corridorGrid);
        continue;
      }

      const landmark = BASE_LANDMARK_CHUNKS[ck];
      if (landmark) {
        const lKey = `landmark:${ck}`;
        if (drafts.removed[lKey]) continue;
        const rawLm = drafts.rooms[lKey] ?? landmark.grid10x9;
        const finalized = finalizeChunk(rawLm, cx, cy, false);
        const baseX = cx * CHUNK_COLS;
        const baseY = cy * CHUNK_ROWS;
        const ov = drafts.roomPositions[lKey];
        const lx = (ov ? ov.x : baseX) + xShift;
        const ly = (ov ? ov.y : baseY) + yShift;
        writeGrid(cells, totalW, totalH, lx, ly, finalized);
        rooms.push({
          key: lKey,
          coord: `chunk ${ck}`,
          title: landmark.title,
          regionLabel: 'M00 The Bog · Landmark',
          x: lx,
          y: ly,
          w: CHUNK_COLS,
          h: CHUNK_ROWS,
          rawX: lx,
          rawY: ly,
          rawW: CHUNK_COLS,
          rawH: CHUNK_ROWS,
          baseX,
          baseY,
          isModified: Boolean(drafts.rooms[lKey]),
          isMoved: Boolean(ov),
          isCorridor: true,
          editable: true,
          removable: true,
          layer: 'overworld',
        });
        continue;
      }

      const h = hashChunk(cx, cy);
      const dist = getChunkDistanceFromSetPath(cx, cy);
      const isDeepDungeon = dist >= 8 && h % 29 === 0;
      const tpl = BASE_BOG_WILD_TEMPLATES[h % BASE_BOG_WILD_TEMPLATES.length];
      const raw = isDeepDungeon
        ? drafts.rooms[BASE_DEEP_FOG_DUNGEON_KEY] ?? BASE_DEEP_FOG_DUNGEON_GRID
        : drafts.rooms[tpl.key] ?? tpl.grid;
      const finalized = finalizeChunk(raw, cx, cy, isDeepDungeon);
      writeGrid(cells, totalW, totalH, cx * CHUNK_COLS + xShift, cy * CHUNK_ROWS + yShift, finalized);
    }
  }

  // 2. Stamp authored Unified Bog rooms (skipping soft-removed rooms; honoring dragged positions)
  for (const placement of UNIFIED_BOG_ROOM_PLACEMENTS) {
    if (drafts.removed[placement.roomCoord]) continue;
    const roomDef = roomsByCoord[placement.roomCoord];
    const isModified = Boolean(drafts.rooms[placement.roomCoord]);
    const rawGrid = drafts.rooms[placement.roomCoord] ?? roomDef?.grid ?? ['#'];
    const stamped = stampAuthoredBogRoomBlock(placement, roomDef, rawGrid);

    const baseX = placement.startCx * CHUNK_COLS;
    const baseY = placement.startCy * CHUNK_ROWS;
    const ov = drafts.roomPositions[placement.roomCoord];
    const bx = (ov ? ov.x : baseX) + xShift;
    const by = (ov ? ov.y : baseY) + yShift;
    const bw = placement.chunksW * CHUNK_COLS;
    const bh = placement.chunksH * CHUNK_ROWS;
    writeGrid(cells, totalW, totalH, bx, by, stamped.grid);

    rooms.push({
      key: placement.roomCoord,
      coord: placement.roomCoord,
      title: roomDef?.title || placement.title,
      regionLabel: 'M00 The Bog',
      x: bx,
      y: by,
      w: bw,
      h: bh,
      rawX: bx + stamped.offsetCol,
      rawY: by + stamped.offsetRow,
      rawW: stamped.rawCols,
      rawH: stamped.rawRows,
      baseX,
      baseY,
      isModified,
      isMoved: Boolean(ov),
      editable: Boolean(roomDef),
      removable: true,
      layer: 'overworld',
    });
  }

  // 3. Stamp eastern adjoining hubs (skipping soft-removed rooms)
  const regionLabelFor = (coord: string): string => {
    if (coord === '4,0' || coord === '4,2' || coord === '5,0') return 'Border Town';
    if (coord === '7,0') return 'Tyrranus Frontier';
    return 'Camelot Heartland';
  };

  for (const coord of easternCoords) {
    if (drafts.removed[coord]) continue;
    const p = resolvedHubPos[coord];
    const roomDef = roomsByCoord[coord];
    if (!p || !roomDef) continue;
    const rawGrid = drafts.rooms[coord] ?? roomDef.grid;
    writeGrid(cells, totalW, totalH, p.x, p.y, rawGrid);
    rooms.push({
      key: coord,
      coord,
      title: roomDef.title,
      regionLabel: regionLabelFor(coord),
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      rawX: p.x,
      rawY: p.y,
      rawW: p.w,
      rawH: p.h,
      baseX: p.baseX,
      baseY: p.baseY,
      isModified: Boolean(drafts.rooms[coord]),
      isMoved: p.isMoved,
      editable: true,
      removable: true,
      layer: 'overworld',
    });
  }

  // 4. Stamp user-added custom rooms on Overworld
  for (const cust of overworldCustomRooms) {
    const grid = drafts.rooms[cust.key] ?? cust.grid;
    const { w, h } = gridDims(grid);
    const ov = drafts.roomPositions[cust.key];
    const cx = (ov ? ov.x : cust.x) + xShift;
    const cy = (ov ? ov.y : cust.y) + yShift;
    writeGrid(cells, totalW, totalH, cx, cy, grid);
    rooms.push({
      key: cust.key,
      coord: 'custom',
      title: cust.title,
      regionLabel: cust.regionLabel,
      x: cx,
      y: cy,
      w,
      h,
      rawX: cx,
      rawY: cy,
      rawW: w,
      rawH: h,
      baseX: cust.x,
      baseY: cust.y,
      isModified: Boolean(drafts.rooms[cust.key]),
      isCustom: true,
      isMoved: Boolean(ov),
      editable: true,
      removable: true,
      layer: 'overworld',
    });
  }

  // 5. Stamp attached instances and build dashed connector links
  for (const ri of resolvedInstances) {
    const rx = ri.x + xShift;
    const ry = ri.y + yShift;
    writeGrid(cells, totalW, totalH, rx, ry, ri.grid);
    rooms.push({
      key: ri.inst.targetKey,
      coord: `inst:${ri.inst.id}`,
      title: ri.inst.title,
      regionLabel: `Attached Instance (${ri.inst.triggerChar})`,
      x: rx,
      y: ry,
      w: ri.w,
      h: ri.h,
      rawX: rx,
      rawY: ry,
      rawW: ri.w,
      rawH: ri.h,
      isModified: Boolean(drafts.rooms[ri.inst.targetKey]),
      isInstance: true,
      instanceId: ri.inst.id,
      parentKey: ri.parentKey,
      triggerChar: ri.inst.triggerChar,
      editable: true,
      removable: false,
      layer: 'overworld',
    });
    const fromPt = sideCenter(
      { x: ri.parentRect.x + xShift, y: ri.parentRect.y + yShift, w: ri.parentRect.w, h: ri.parentRect.h },
      ri.inst.side
    );
    const toPt = sideCenter({ x: rx, y: ry, w: ri.w, h: ri.h }, oppositeSide(ri.inst.side));
    links.push({
      id: ri.inst.id,
      fromX: fromPt.x,
      fromY: fromPt.y,
      toX: toPt.x,
      toY: toPt.y,
      label: `${ri.inst.triggerChar} ${ri.inst.title}`,
      color: '#a78bfa',
    });
  }

  // Helper: stitch `routeTotal` matching procedural template rooms between two adjacent hubs
  const stitchHLink = (fromCoord: string, toCoord: string, dir: AetherCardinalDir, xA: number, xB: number, yMid: number) => {
    const count = getEffectiveRouteTotal(fromCoord, dir, drafts);
    const leftX = Math.min(xA, xB);
    const rightX = Math.max(xA, xB);
    carveHCorridor(cells, totalW, totalH, leftX, rightX, yMid);
    if (count <= 0) return;

    const tplKeys = pickRouteTemplateKeys(fromCoord, toCoord);
    const span = rightX - leftX + 1;
    const step = span / count;
    for (let i = 0; i < count; i++) {
      const tk = tplKeys[i % tplKeys.length];
      const grid = getEffectiveGridForKey(tk, drafts);
      const { w, h } = gridDims(grid);
      const cx = Math.round(leftX + step * (i + 0.5) - w / 2);
      const cy = Math.round(yMid - h / 2);
      writeGrid(cells, totalW, totalH, cx, cy, grid);
      rooms.push({
        key: tk,
        coord: `${fromCoord}→${toCoord} #${i + 1}`,
        title: `${getRoomTitleForKey(tk)} (Generated)`,
        regionLabel: 'Procedural Route',
        x: cx,
        y: cy,
        w,
        h,
        rawX: cx,
        rawY: cy,
        rawW: w,
        rawH: h,
        isModified: Boolean(drafts.rooms[tk]),
        isGenerated: true,
        editable: true,
        removable: false,
        layer: 'overworld',
      });
    }
  };

  const stitchVLink = (fromCoord: string, toCoord: string, dir: AetherCardinalDir, xMid: number, yA: number, yB: number) => {
    const count = getEffectiveRouteTotal(fromCoord, dir, drafts);
    const topY = Math.min(yA, yB);
    const botY = Math.max(yA, yB);
    carveVCorridor(cells, totalW, totalH, xMid, topY, botY);
    if (count <= 0) return;

    const tplKeys = pickRouteTemplateKeys(fromCoord, toCoord);
    const span = botY - topY + 1;
    const step = span / count;
    for (let i = 0; i < count; i++) {
      const tk = tplKeys[i % tplKeys.length];
      const grid = getEffectiveGridForKey(tk, drafts);
      const { w, h } = gridDims(grid);
      const cx = Math.round(xMid - w / 2);
      const cy = Math.round(topY + step * (i + 0.5) - h / 2);
      writeGrid(cells, totalW, totalH, cx, cy, grid);
      rooms.push({
        key: tk,
        coord: `${fromCoord}→${toCoord} #${i + 1}`,
        title: `${getRoomTitleForKey(tk)} (Generated)`,
        regionLabel: 'Procedural Route',
        x: cx,
        y: cy,
        w,
        h,
        rawX: cx,
        rawY: cy,
        rawW: w,
        rawH: h,
        isModified: Boolean(drafts.rooms[tk]),
        isGenerated: true,
        editable: true,
        removable: false,
        layer: 'overworld',
      });
    }
  };

  const gateApproach = rooms.find((r) => r.key === '3,0');
  if (gateApproach && resolvedHubPos['4,0']) {
    carveHCorridor(cells, totalW, totalH, gateApproach.x + gateApproach.w - 1, resolvedHubPos['4,0'].x, resolvedHubPos['4,0'].y + Math.floor(resolvedHubPos['4,0'].h / 2));
  }
  if (resolvedHubPos['5,0'] && resolvedHubPos['4,0']) stitchHLink('4,0', '5,0', 'W', resolvedHubPos['5,0'].x + resolvedHubPos['5,0'].w, resolvedHubPos['4,0'].x - 1, resolvedHubPos['5,0'].y + Math.floor(resolvedHubPos['5,0'].h / 2));
  if (resolvedHubPos['4,2'] && resolvedHubPos['4,0']) carveHCorridor(cells, totalW, totalH, resolvedHubPos['4,2'].x + resolvedHubPos['4,2'].w, resolvedHubPos['4,0'].x - 1, resolvedHubPos['4,2'].y + Math.floor(resolvedHubPos['4,2'].h / 2));
  if (resolvedHubPos['4,0'] && resolvedHubPos['6,0']) stitchHLink('4,0', '6,0', 'E', resolvedHubPos['4,0'].x + resolvedHubPos['4,0'].w, resolvedHubPos['6,0'].x - 1, resolvedHubPos['6,0'].y + Math.floor(resolvedHubPos['6,0'].h / 2));
  if (resolvedHubPos['6,-1'] && resolvedHubPos['6,0']) stitchVLink('6,0', '6,-1', 'N', resolvedHubPos['6,0'].x + Math.floor(resolvedHubPos['6,0'].w / 2), resolvedHubPos['6,-1'].y + resolvedHubPos['6,-1'].h, resolvedHubPos['6,0'].y - 1);
  if (resolvedHubPos['6,0'] && resolvedHubPos['6,1']) stitchVLink('6,0', '6,1', 'S', resolvedHubPos['6,0'].x + Math.floor(resolvedHubPos['6,0'].w / 2), resolvedHubPos['6,0'].y + resolvedHubPos['6,0'].h, resolvedHubPos['6,1'].y - 1);
  if (resolvedHubPos['6,0'] && resolvedHubPos['8,0']) stitchHLink('6,0', '8,0', 'E', resolvedHubPos['6,0'].x + resolvedHubPos['6,0'].w, resolvedHubPos['8,0'].x - 1, resolvedHubPos['6,0'].y + Math.floor(resolvedHubPos['6,0'].h / 2));
  if (resolvedHubPos['6,-1'] && resolvedHubPos['8,-1']) stitchHLink('6,-1', '8,-1', 'E', resolvedHubPos['6,-1'].x + resolvedHubPos['6,-1'].w, resolvedHubPos['8,-1'].x - 1, resolvedHubPos['6,-1'].y + Math.floor(resolvedHubPos['6,-1'].h / 2));
  if (resolvedHubPos['6,1'] && resolvedHubPos['8,1']) stitchHLink('6,1', '8,1', 'E', resolvedHubPos['6,1'].x + resolvedHubPos['6,1'].w, resolvedHubPos['8,1'].x - 1, resolvedHubPos['6,1'].y + Math.floor(resolvedHubPos['6,1'].h / 2));
  if (resolvedHubPos['8,-1'] && resolvedHubPos['8,0']) stitchVLink('8,0', '8,-1', 'N', resolvedHubPos['8,0'].x + Math.floor(resolvedHubPos['8,0'].w / 2), resolvedHubPos['8,-1'].y + resolvedHubPos['8,-1'].h, resolvedHubPos['8,0'].y - 1);
  if (resolvedHubPos['8,0'] && resolvedHubPos['8,1']) stitchVLink('8,0', '8,1', 'S', resolvedHubPos['8,0'].x + Math.floor(resolvedHubPos['8,0'].w / 2), resolvedHubPos['8,0'].y + resolvedHubPos['8,0'].h, resolvedHubPos['8,1'].y - 1);
  if (resolvedHubPos['8,1'] && resolvedHubPos['8,2']) stitchVLink('8,1', '8,2', 'S', resolvedHubPos['8,1'].x + Math.floor(resolvedHubPos['8,1'].w / 2), resolvedHubPos['8,1'].y + resolvedHubPos['8,1'].h, resolvedHubPos['8,2'].y - 1);
  if (resolvedHubPos['8,0'] && resolvedHubPos['9,0']) stitchHLink('8,0', '9,0', 'E', resolvedHubPos['8,0'].x + resolvedHubPos['8,0'].w, resolvedHubPos['9,0'].x - 1, resolvedHubPos['8,0'].y + Math.floor(resolvedHubPos['8,0'].h / 2));
  if (resolvedHubPos['8,-1'] && resolvedHubPos['9,-1']) stitchHLink('8,-1', '9,-1', 'E', resolvedHubPos['8,-1'].x + resolvedHubPos['8,-1'].w, resolvedHubPos['9,-1'].x - 1, resolvedHubPos['8,-1'].y + Math.floor(resolvedHubPos['8,-1'].h / 2));
  if (resolvedHubPos['9,-1'] && resolvedHubPos['9,0']) stitchVLink('9,0', '9,-1', 'N', resolvedHubPos['9,0'].x + Math.floor(resolvedHubPos['9,0'].w / 2), resolvedHubPos['9,-1'].y + resolvedHubPos['9,-1'].h, resolvedHubPos['9,0'].y - 1);
  if (resolvedHubPos['9,0'] && resolvedHubPos['10,0']) stitchHLink('9,0', '10,0', 'E', resolvedHubPos['9,0'].x + resolvedHubPos['9,0'].w, resolvedHubPos['10,0'].x - 1, resolvedHubPos['9,0'].y + Math.floor(resolvedHubPos['9,0'].h / 2));

  labels.push(
    { text: 'M00 The Bog (Unified Expanse)', x: 240 + xShift, y: 12 + yShift },
    { text: 'Border Town', x: btX + xShift, y: pos['4,0'].y + yShift - 4 },
    { text: 'Waygate Sanctum', x: w6X + xShift, y: pos['6,-1'].y + yShift - 4 },
    { text: 'Camelot Heartland', x: w8X + xShift, y: pos['8,-1'].y + yShift - 4 },
    { text: 'Tyrranus Waygate', x: pos['7,0'].x + xShift, y: pos['7,0'].y + yShift - 3 }
  );

  return {
    id: 'overworld',
    width: totalW,
    height: totalH,
    originX: xShift,
    originY: yShift,
    cells,
    rooms,
    labels,
    links,
    focusRect: { x: 18 * CHUNK_COLS + xShift, y: 14 * CHUNK_ROWS + yShift, w: 26 * CHUNK_COLS, h: 24 * CHUNK_ROWS },
  };
}

/**
 * Composes the multi-floor Dungeons layer from `ALL_DUNGEON_MAP_SPECS`.
 */
export function composeDungeonsLayer(drafts: WorldDraftState): ComposedWorldLayer {
  const { roomsByCoord } = getBaselineWorldData();
  const marginX = 6;
  const marginY = 8;
  const cellGapX = 4;
  const cellGapY = 4;
  const floorGapX = 12;
  const dungeonGapY = 14;

  type TempPlacement = {
    coord: string;
    dungeonTitle: string;
    floorLabel: string;
    x: number;
    y: number;
    w: number;
    h: number;
    grid: string[];
    isModified: boolean;
  };

  const placements: TempPlacement[] = [];
  const labels: LayerSectionLabel[] = [];
  const byCoordPos: Record<string, { x: number; y: number; w: number; h: number }> = {};

  let cursorY = marginY;
  let maxW = 60;

  for (const spec of Object.values(ALL_DUNGEON_MAP_SPECS)) {
    labels.push({ text: spec.name, x: marginX, y: cursorY - 4 });

    let cursorX = marginX;
    let bandMaxH = 0;

    for (const floor of spec.floors) {
      if (floor.rooms.length === 0) continue;
      const floorRooms = floor.rooms.map((c) => {
        const roomDef = roomsByCoord[c.coord];
        const grid = drafts.rooms[c.coord] ?? roomDef?.grid ?? ['#'];
        const { w, h } = gridDims(grid);
        return { cell: c, roomDef, grid, w, h };
      });

      const minCol = Math.min(...floorRooms.map((r) => r.cell.floorCol));
      const maxCol = Math.max(...floorRooms.map((r) => r.cell.floorCol));
      const minRow = Math.min(...floorRooms.map((r) => r.cell.floorRow));
      const maxRow = Math.max(...floorRooms.map((r) => r.cell.floorRow));

      const colWidths: Record<number, number> = {};
      const rowHeights: Record<number, number> = {};
      for (const fr of floorRooms) {
        colWidths[fr.cell.floorCol] = Math.max(colWidths[fr.cell.floorCol] ?? 0, fr.w);
        rowHeights[fr.cell.floorRow] = Math.max(rowHeights[fr.cell.floorRow] ?? 0, fr.h);
      }

      const colX: Record<number, number> = {};
      let fx = cursorX;
      for (let c = minCol; c <= maxCol; c++) {
        colX[c] = fx;
        fx += (colWidths[c] ?? 16) + cellGapX;
      }

      const rowY: Record<number, number> = {};
      let fy = cursorY + 2;
      for (let r = minRow; r <= maxRow; r++) {
        rowY[r] = fy;
        fy += (rowHeights[r] ?? 12) + cellGapY;
      }

      labels.push({ text: floor.title, x: cursorX, y: cursorY });

      for (const fr of floorRooms) {
        const rx = colX[fr.cell.floorCol] + Math.floor(((colWidths[fr.cell.floorCol] ?? fr.w) - fr.w) / 2);
        const ry = rowY[fr.cell.floorRow] + Math.floor(((rowHeights[fr.cell.floorRow] ?? fr.h) - fr.h) / 2);

        byCoordPos[fr.cell.coord] = { x: rx, y: ry, w: fr.w, h: fr.h };
        if (drafts.removed[fr.cell.coord]) continue;

        placements.push({
          coord: fr.cell.coord,
          dungeonTitle: spec.name,
          floorLabel: floor.title,
          x: rx,
          y: ry,
          w: fr.w,
          h: fr.h,
          grid: fr.grid,
          isModified: Boolean(drafts.rooms[fr.cell.coord]),
        });
      }

      cursorX += fx - cursorX + floorGapX;
      bandMaxH = Math.max(bandMaxH, fy - cursorY);
      maxW = Math.max(maxW, cursorX);
    }

    cursorY += bandMaxH + dungeonGapY;
  }

  const dungeonCustomRooms = Object.values(drafts.customRooms).filter(
    (c) => c.layer === 'dungeons' && !drafts.removed[c.key]
  );

  let minX = 0;
  let minY = 0;
  let maxH = cursorY + marginY;
  for (const p of placements) {
    const ov = drafts.roomPositions[p.coord];
    const px = ov ? ov.x : p.x;
    const py = ov ? ov.y : p.y;
    minX = Math.min(minX, px - 6);
    minY = Math.min(minY, py - 6);
    maxW = Math.max(maxW, px + p.w + 6);
    maxH = Math.max(maxH, py + p.h + 6);
  }
  for (const cust of dungeonCustomRooms) {
    const d = gridDims(drafts.rooms[cust.key] ?? cust.grid);
    const ov = drafts.roomPositions[cust.key];
    const cx = ov ? ov.x : cust.x;
    const cy = ov ? ov.y : cust.y;
    minX = Math.min(minX, cx - 6);
    minY = Math.min(minY, cy - 6);
    maxW = Math.max(maxW, cx + d.w + 6);
    maxH = Math.max(maxH, cy + d.h + 6);
  }

  const xShift = minX < 0 ? -minX : 0;
  const yShift = minY < 0 ? -minY : 0;

  const totalW = Math.max(80, maxW + marginX + xShift);
  const totalH = Math.max(60, maxH + marginY + yShift);
  const cells = new Uint8Array(totalW * totalH);
  const rooms: PlacedRoomRect[] = [];
  const links: LayerLink[] = [];

  for (const l of labels) {
    l.x += xShift;
    l.y += yShift;
  }

  for (const p of placements) {
    const ov = drafts.roomPositions[p.coord];
    const rx = (ov ? ov.x : p.x) + xShift;
    const ry = (ov ? ov.y : p.y) + yShift;
    byCoordPos[p.coord] = { x: rx, y: ry, w: p.w, h: p.h };
    writeGrid(cells, totalW, totalH, rx, ry, p.grid);
    rooms.push({
      key: p.coord,
      coord: p.coord,
      title: roomsByCoord[p.coord]?.title || p.coord,
      regionLabel: `${p.dungeonTitle} · ${p.floorLabel}`,
      x: rx,
      y: ry,
      w: p.w,
      h: p.h,
      rawX: rx,
      rawY: ry,
      rawW: p.w,
      rawH: p.h,
      baseX: p.x,
      baseY: p.y,
      isModified: p.isModified,
      isMoved: Boolean(ov),
      editable: Boolean(roomsByCoord[p.coord]),
      removable: true,
      layer: 'dungeons',
    });
  }

  for (const cust of dungeonCustomRooms) {
    const grid = drafts.rooms[cust.key] ?? cust.grid;
    const { w, h } = gridDims(grid);
    const ov = drafts.roomPositions[cust.key];
    const cx = (ov ? ov.x : cust.x) + xShift;
    const cy = (ov ? ov.y : cust.y) + yShift;
    byCoordPos[cust.key] = { x: cx, y: cy, w, h };
    writeGrid(cells, totalW, totalH, cx, cy, grid);
    rooms.push({
      key: cust.key,
      coord: 'custom',
      title: cust.title,
      regionLabel: cust.regionLabel,
      x: cx,
      y: cy,
      w,
      h,
      rawX: cx,
      rawY: cy,
      rawW: w,
      rawH: h,
      baseX: cust.x,
      baseY: cust.y,
      isModified: Boolean(drafts.rooms[cust.key]),
      isCustom: true,
      isMoved: Boolean(ov),
      editable: true,
      removable: true,
      layer: 'dungeons',
    });
  }

  for (const spec of Object.values(ALL_DUNGEON_MAP_SPECS)) {
    for (const floor of spec.floors) {
      const floorCoords = new Set(floor.rooms.map((c) => c.coord));
      for (const cell of floor.rooms) {
        if (drafts.removed[cell.coord]) continue;
        const a = byCoordPos[cell.coord];
        if (!a) continue;
        const routes = roomsByCoord[cell.coord]?.routes || {};
        const eastTarget = routes.E?.targetKeyCoord;
        if (eastTarget && floorCoords.has(eastTarget) && !drafts.removed[eastTarget]) {
          const b = byCoordPos[eastTarget];
          if (b && b.x > a.x) carveHCorridor(cells, totalW, totalH, a.x + a.w, b.x - 1, a.y + Math.floor(a.h / 2), ';');
        }
        const southTarget = routes.S?.targetKeyCoord;
        if (southTarget && floorCoords.has(southTarget) && !drafts.removed[southTarget]) {
          const b = byCoordPos[southTarget];
          if (b && b.y > a.y) carveVCorridor(cells, totalW, totalH, a.x + Math.floor(a.w / 2), a.y + a.h, b.y - 1, ';');
        }
      }
    }
  }

  return {
    id: 'dungeons',
    width: totalW,
    height: totalH,
    originX: xShift,
    originY: yShift,
    cells,
    rooms,
    labels,
    links,
    focusRect: { x: 0, y: 0, w: totalW, h: totalH },
  };
}

/**
 * Composes the **Procedural** layer containing three labeled bands:
 * 1. Global Templates (`scope === 'global'`)
 * 2. Bog Wilds & Landmarks
 * 3. Volumetric Stair Prefabs (all 21 pieces)
 */
export function composeProceduralLayer(drafts: WorldDraftState): ComposedWorldLayer {
  const { globalRoomsByKey } = getBaselineWorldData();
  const marginX = 6;
  const gapX = 5;
  const rowGapY = 6;
  const maxBandW = 132;

  type Item = {
    key: string;
    coord: string;
    title: string;
    regionLabel: string;
    grid: string[];
    isModified: boolean;
  };

  const bands: Array<{ title: string; items: Item[] }> = [
    {
      title: 'Global Procedural Templates',
      items: Object.entries(globalRoomsByKey).map(([key, room]) => ({
        key,
        coord: key,
        title: room.title,
        regionLabel: 'Global Template',
        grid: drafts.rooms[key] ?? room.grid,
        isModified: Boolean(drafts.rooms[key]),
      })),
    },
    {
      title: 'Bog Wilds & Landmark Chunks',
      items: [
        ...BASE_BOG_WILD_TEMPLATES.map((t) => ({
          key: t.key,
          coord: t.key,
          title: t.title,
          regionLabel: 'Bog Wilds Chunk',
          grid: drafts.rooms[t.key] ?? t.grid,
          isModified: Boolean(drafts.rooms[t.key]),
        })),
        {
          key: BASE_DEEP_FOG_DUNGEON_KEY,
          coord: BASE_DEEP_FOG_DUNGEON_KEY,
          title: 'Deep-Fog Pocket Dungeon',
          regionLabel: 'Bog Wilds Chunk',
          grid: drafts.rooms[BASE_DEEP_FOG_DUNGEON_KEY] ?? BASE_DEEP_FOG_DUNGEON_GRID,
          isModified: Boolean(drafts.rooms[BASE_DEEP_FOG_DUNGEON_KEY]),
        },
        ...Object.entries(BASE_LANDMARK_CHUNKS).map(([ck, lm]) => {
          const k = `landmark:${ck}`;
          return {
            key: k,
            coord: `chunk ${ck}`,
            title: lm.title,
            regionLabel: 'Bog Landmark Chunk',
            grid: drafts.rooms[k] ?? lm.grid10x9,
            isModified: Boolean(drafts.rooms[k]),
          };
        }),
      ],
    },
    {
      title: 'Volumetric Stair Prefabs',
      items: Object.values(VOLUMETRIC_STAIR_PREFAB_CATALOG).map((spec) => {
        const k = `stair:${spec.id}`;
        return {
          key: k,
          coord: spec.code,
          title: `${spec.code} · ${spec.label}`,
          regionLabel: `Stair Prefab · ${spec.group.toUpperCase()}`,
          grid: drafts.rooms[k] ?? spec.grid,
          isModified: Boolean(drafts.rooms[k]),
        };
      }),
    },
  ];

  const labels: LayerSectionLabel[] = [];
  const placed: Array<Item & { x: number; y: number; w: number; h: number }> = [];

  let cursorY = 8;
  let totalW = 80;

  for (const band of bands) {
    labels.push({ text: band.title, x: marginX, y: cursorY - 2 });
    cursorY += 2;

    let cursorX = marginX;
    let rowMaxH = 0;

    for (const item of band.items) {
      const { w, h } = gridDims(item.grid);
      if (cursorX > marginX && cursorX + w > maxBandW) {
        cursorX = marginX;
        cursorY += rowMaxH + rowGapY;
        rowMaxH = 0;
      }
      placed.push({ ...item, x: cursorX, y: cursorY, w, h });
      cursorX += w + gapX;
      rowMaxH = Math.max(rowMaxH, h);
      totalW = Math.max(totalW, cursorX + marginX);
    }

    cursorY += rowMaxH + 12;
  }

  const totalH = Math.max(60, cursorY);
  const cells = new Uint8Array(totalW * totalH);
  const rooms: PlacedRoomRect[] = [];

  for (const p of placed) {
    writeGrid(cells, totalW, totalH, p.x, p.y, p.grid);
    rooms.push({
      key: p.key,
      coord: p.coord,
      title: p.title,
      regionLabel: p.regionLabel,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      rawX: p.x,
      rawY: p.y,
      rawW: p.w,
      rawH: p.h,
      isModified: p.isModified,
      editable: true,
      removable: false,
      layer: 'procedural',
    });
  }

  return {
    id: 'procedural',
    width: totalW,
    height: totalH,
    originX: 0,
    originY: 0,
    cells,
    rooms,
    labels,
    links: [],
    focusRect: { x: 0, y: 0, w: totalW, h: totalH },
  };
}
