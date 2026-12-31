/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CHAR_TO_ENEMY_TYPE,
  ENEMY_REGISTRY,
  resolveEnemySpawnOverride,
} from '../cartridges/orion/database/enemies';
import { ITEM_REGISTRY } from '../cartridges/orion/database/items';
import {
  AREA_REGISTRY,
  BIOME_REGISTRY,
  GLOBAL_ROOM_REGISTRY,
  LOCAL_ROOM_REGISTRY,
  MAP_REGISTRY,
  REGION_REGISTRY,
  TILE_BY_ID_REGISTRY,
  TILE_REGISTRY,
  U00_UNIVERSE_CATALOG,
} from '../cartridges/orion/database/world';
import { VOLUMETRIC_STAIR_PREFAB_CATALOG } from '../cartridges/orion/database/world/global/volumetricStairPrefabs';
import type {
  AreaWikiDefinition,
  BiomeDefinition,
  MapDefinition,
  RegionDefinition,
  RoomDefinition,
  TileDefinition,
} from '../cartridges/orion/types';
import type { DraftOverlay, WorldSnapshot } from './types';

function clonePlain<T>(val: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch {
      // Fallback for objects carrying functions (e.g., TileDefinition, EnemyWikiDefinition)
    }
  }
  return JSON.parse(JSON.stringify(val)) as T;
}

export function roomKeyFor(room: RoomDefinition): string {
  return room.scope === 'global' ? `global:${room.id || room.coord}` : room.coord;
}

export function isGlobalRoomKey(key: string): boolean {
  return key.startsWith('global:');
}

export function globalIdFromRoomKey(key: string): string {
  return key.startsWith('global:') ? key.slice('global:'.length) : key;
}

let cachedBaseline: WorldSnapshot | null = null;

/**
 * Captures an immutable snapshot of Project Orion's live auto-discovered world database.
 * Runtime-only functions on TileDefinition / EnemyWikiDefinition stay referenced cleanly.
 */
export function getBaselineWorldSnapshot(): WorldSnapshot {
  if (cachedBaseline) return cachedBaseline;

  const regions: Record<string, RegionDefinition> = {};
  for (const [k, v] of Object.entries(REGION_REGISTRY)) {
    regions[k] = clonePlain(v);
  }

  const areas: Record<string, AreaWikiDefinition> = {};
  for (const [k, v] of Object.entries(AREA_REGISTRY)) {
    areas[k] = clonePlain(v);
  }

  const maps: Record<string, MapDefinition> = {};
  for (const [k, v] of Object.entries(MAP_REGISTRY)) {
    maps[k] = clonePlain(v);
  }

  const localRooms: Record<string, RoomDefinition> = {};
  for (const [k, v] of Object.entries(LOCAL_ROOM_REGISTRY)) {
    localRooms[k] = clonePlain(v);
  }

  const globalRooms: Record<string, RoomDefinition> = {};
  for (const [k, v] of Object.entries(GLOBAL_ROOM_REGISTRY)) {
    globalRooms[k] = clonePlain(v);
  }

  const biomes: Record<string, BiomeDefinition> = {};
  for (const [k, v] of Object.entries(BIOME_REGISTRY)) {
    biomes[k] = clonePlain(v);
  }

  cachedBaseline = {
    universeCatalog: clonePlain(U00_UNIVERSE_CATALOG),
    regions,
    areas,
    maps,
    localRooms,
    globalRooms,
    biomes,
    tilesByChar: { ...TILE_REGISTRY },
    tilesById: { ...TILE_BY_ID_REGISTRY },
    enemiesByType: { ...ENEMY_REGISTRY },
    charToEnemyType: { ...CHAR_TO_ENEMY_TYPE },
    itemsById: { ...ITEM_REGISTRY },
    stairPrefabs: VOLUMETRIC_STAIR_PREFAB_CATALOG,
  };

  return cachedBaseline;
}

/**
 * Merges the baseline Orion database with the user's `localStorage` DraftOverlay.
 */
export function mergeSnapshotWithDraft(
  baseline: WorldSnapshot,
  draft: DraftOverlay
): WorldSnapshot {
  const regions: Record<string, RegionDefinition> = { ...baseline.regions };
  for (const [id, val] of Object.entries(draft.regions)) {
    if (val === null) delete regions[id];
    else regions[id] = val;
  }

  const areas: Record<string, AreaWikiDefinition> = { ...baseline.areas };
  for (const [id, val] of Object.entries(draft.areas)) {
    if (val === null) delete areas[id];
    else areas[id] = val;
  }

  const maps: Record<string, MapDefinition> = { ...baseline.maps };
  for (const [id, val] of Object.entries(draft.maps)) {
    if (val === null) delete maps[id];
    else maps[id] = val;
  }

  const localRooms: Record<string, RoomDefinition> = { ...baseline.localRooms };
  const globalRooms: Record<string, RoomDefinition> = { ...baseline.globalRooms };
  for (const [key, val] of Object.entries(draft.rooms)) {
    if (isGlobalRoomKey(key)) {
      const gid = globalIdFromRoomKey(key);
      if (val === null) delete globalRooms[gid];
      else globalRooms[gid] = val;
    } else {
      if (val === null) delete localRooms[key];
      else localRooms[key] = val;
    }
  }

  const biomes: Record<string, BiomeDefinition> = { ...baseline.biomes };
  for (const [id, val] of Object.entries(draft.biomes)) {
    if (val === null) delete biomes[id];
    else biomes[id] = val;
  }

  return {
    ...baseline,
    regions,
    areas,
    maps,
    localRooms,
    globalRooms,
    biomes,
  };
}

export function getRoomByKey(snapshot: WorldSnapshot, key: string): RoomDefinition | undefined {
  if (isGlobalRoomKey(key)) {
    return snapshot.globalRooms[globalIdFromRoomKey(key)];
  }
  return snapshot.localRooms[key];
}

export function resolveEffectiveBiomeId(
  snapshot: WorldSnapshot,
  room: RoomDefinition
): string {
  return (
    room.biomeId ||
    (room.mapId ? snapshot.maps[room.mapId]?.biomeId : undefined) ||
    snapshot.areas[room.areaId]?.biomeId ||
    'belldor_bog'
  );
}

export function resolveTileForRoom(
  snapshot: WorldSnapshot,
  room: RoomDefinition | undefined,
  char: string
): TileDefinition | undefined {
  if (room) {
    const biomeId = resolveEffectiveBiomeId(snapshot, room);
    const biome = snapshot.biomes[biomeId];
    const mappedId = biome?.tileTypes?.[char];
    if (mappedId && snapshot.tilesById[mappedId]) {
      return snapshot.tilesById[mappedId];
    }
  }
  return snapshot.tilesByChar[char];
}

export interface EnemyResolutionResult {
  enemyType: string | undefined;
  source: 'room' | 'map' | 'area' | 'biome' | 'global' | 'none';
}

/**
 * Mirrors Orion's 5-tier enemy spawn override cascade against the live merged snapshot:
 * `Room -> Map -> Area -> Biome -> Global`.
 */
export function resolveEnemyAtRoomCell(
  snapshot: WorldSnapshot,
  room: RoomDefinition,
  char: string,
  occurrenceIndex: number
): EnemyResolutionResult {
  const fromRoom = resolveEnemySpawnOverride(room.enemySpawnTypes?.[char], occurrenceIndex);
  if (fromRoom) return { enemyType: fromRoom, source: 'room' };

  const mapDef = room.mapId ? snapshot.maps[room.mapId] : undefined;
  const fromMap = resolveEnemySpawnOverride(mapDef?.enemySpawnTypes?.[char], occurrenceIndex);
  if (fromMap) return { enemyType: fromMap, source: 'map' };

  const areaDef = snapshot.areas[room.areaId || mapDef?.areaId || ''];
  const fromArea = resolveEnemySpawnOverride(areaDef?.enemySpawnTypes?.[char], occurrenceIndex);
  if (fromArea) return { enemyType: fromArea, source: 'area' };

  const biomeId = resolveEffectiveBiomeId(snapshot, room);
  const biomeDef = snapshot.biomes[biomeId];
  const fromBiome = resolveEnemySpawnOverride(biomeDef?.enemySpawnTypes?.[char], occurrenceIndex);
  if (fromBiome) return { enemyType: fromBiome, source: 'biome' };

  const globalType = snapshot.charToEnemyType[char];
  if (globalType) return { enemyType: globalType, source: 'global' };

  return { enemyType: undefined, source: 'none' };
}

export function getSortedRoomKeys(snapshot: WorldSnapshot): string[] {
  return [
    ...Object.keys(snapshot.localRooms).sort((a, b) => a.localeCompare(b)),
    ...Object.keys(snapshot.globalRooms)
      .sort((a, b) => a.localeCompare(b))
      .map((id) => `global:${id}`),
  ];
}
