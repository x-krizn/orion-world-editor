/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DiffEntry, DraftOverlay, EditorUiPrefs, WorldSnapshot } from './types';
import { globalIdFromRoomKey, isGlobalRoomKey } from './worldSnapshot';

export const DRAFT_STORAGE_KEY = 'orion_world_editor_draft_v1';
export const UI_PREFS_STORAGE_KEY = 'orion_world_editor_ui_v1';
export const MAX_HISTORY_ENTRIES = 50;

export function createEmptyDraft(): DraftOverlay {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    rooms: {},
    maps: {},
    areas: {},
    regions: {},
    biomes: {},
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function validateDraftOverlay(raw: unknown): { draft?: DraftOverlay; error?: string } {
  if (!isPlainObject(raw)) {
    return { error: 'Backup file must be a JSON object.' };
  }
  if (typeof raw.version !== 'number') {
    return { error: 'Missing numeric draft version field.' };
  }
  const rooms = isPlainObject(raw.rooms) ? raw.rooms : {};
  const maps = isPlainObject(raw.maps) ? raw.maps : {};
  const areas = isPlainObject(raw.areas) ? raw.areas : {};
  const regions = isPlainObject(raw.regions) ? raw.regions : {};
  const biomes = isPlainObject(raw.biomes) ? raw.biomes : {};

  return {
    draft: {
      version: raw.version,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      rooms: rooms as DraftOverlay['rooms'],
      maps: maps as DraftOverlay['maps'],
      areas: areas as DraftOverlay['areas'],
      regions: regions as DraftOverlay['regions'],
      biomes: biomes as DraftOverlay['biomes'],
    },
  };
}

export function loadDraftFromStorage(): DraftOverlay {
  if (typeof window === 'undefined') return createEmptyDraft();
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return createEmptyDraft();
    const parsed = JSON.parse(raw);
    const result = validateDraftOverlay(parsed);
    return result.draft ?? createEmptyDraft();
  } catch {
    return createEmptyDraft();
  }
}

export function saveDraftToStorage(draft: DraftOverlay): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage quota exceeded or disabled — ignore gracefully; UI still keeps draft in memory
  }
}

export function loadUiPrefs(): EditorUiPrefs {
  const defaults: EditorUiPrefs = {
    routeNodePositions: {},
    explorerCollapsed: false,
    inspectorCollapsed: false,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return defaults;
    return {
      routeNodePositions: isPlainObject(parsed.routeNodePositions)
        ? (parsed.routeNodePositions as EditorUiPrefs['routeNodePositions'])
        : {},
      explorerCollapsed: Boolean(parsed.explorerCollapsed),
      inspectorCollapsed: Boolean(parsed.inspectorCollapsed),
    };
  } catch {
    return defaults;
  }
}

export function saveUiPrefs(prefs: EditorUiPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Computes the list of created, modified, and deleted entities comparing the active draft against baseline.
 */
export function computeDraftDiff(baseline: WorldSnapshot, draft: DraftOverlay): DiffEntry[] {
  const out: DiffEntry[] = [];

  for (const [key, val] of Object.entries(draft.rooms)) {
    const baseRoom = isGlobalRoomKey(key)
      ? baseline.globalRooms[globalIdFromRoomKey(key)]
      : baseline.localRooms[key];
    if (val === null) {
      if (baseRoom) {
        out.push({ kind: 'room', key, label: `${baseRoom.coord} · ${baseRoom.title}`, status: 'deleted' });
      }
    } else if (!baseRoom) {
      out.push({ kind: 'room', key, label: `${val.coord} · ${val.title}`, status: 'added' });
    } else if (!stableEqual(val, baseRoom)) {
      out.push({ kind: 'room', key, label: `${val.coord} · ${val.title}`, status: 'modified' });
    }
  }

  for (const [id, val] of Object.entries(draft.maps)) {
    const base = baseline.maps[id];
    if (val === null && base) out.push({ kind: 'map', key: id, label: `${id} · ${base.name}`, status: 'deleted' });
    else if (val && !base) out.push({ kind: 'map', key: id, label: `${id} · ${val.name}`, status: 'added' });
    else if (val && base && !stableEqual(val, base)) out.push({ kind: 'map', key: id, label: `${id} · ${val.name}`, status: 'modified' });
  }

  for (const [id, val] of Object.entries(draft.areas)) {
    const base = baseline.areas[id];
    if (val === null && base) out.push({ kind: 'area', key: id, label: `${id} · ${base.name}`, status: 'deleted' });
    else if (val && !base) out.push({ kind: 'area', key: id, label: `${id} · ${val.name}`, status: 'added' });
    else if (val && base && !stableEqual(val, base)) out.push({ kind: 'area', key: id, label: `${id} · ${val.name}`, status: 'modified' });
  }

  for (const [id, val] of Object.entries(draft.regions)) {
    const base = baseline.regions[id];
    if (val === null && base) out.push({ kind: 'region', key: id, label: `${id} · ${base.name}`, status: 'deleted' });
    else if (val && !base) out.push({ kind: 'region', key: id, label: `${id} · ${val.name}`, status: 'added' });
    else if (val && base && !stableEqual(val, base)) out.push({ kind: 'region', key: id, label: `${id} · ${val.name}`, status: 'modified' });
  }

  for (const [id, val] of Object.entries(draft.biomes)) {
    const base = baseline.biomes[id];
    if (val === null && base) out.push({ kind: 'biome', key: id, label: `${id} · ${base.name}`, status: 'deleted' });
    else if (val && !base) out.push({ kind: 'biome', key: id, label: `${id} · ${val.name}`, status: 'added' });
    else if (val && base && !stableEqual(val, base)) out.push({ kind: 'biome', key: id, label: `${id} · ${val.name}`, status: 'modified' });
  }

  return out;
}

export function isEntityModified(
  draft: DraftOverlay,
  kind: DiffEntry['kind'],
  key: string
): boolean {
  if (kind === 'room') return key in draft.rooms;
  if (kind === 'map') return key in draft.maps;
  if (kind === 'area') return key in draft.areas;
  if (kind === 'region') return key in draft.regions;
  return key in draft.biomes;
}

export function oppositeDir(dir: 'N' | 'S' | 'E' | 'W'): 'N' | 'S' | 'E' | 'W' {
  if (dir === 'N') return 'S';
  if (dir === 'S') return 'N';
  if (dir === 'E') return 'W';
  return 'E';
}
