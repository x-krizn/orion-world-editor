/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const STORAGE_KEY_V3 = 'orion-ascii-world-drafts-v3';
const STORAGE_KEY_V2 = 'orion-ascii-world-drafts-v2';
const STORAGE_KEY_V1 = 'orion-ascii-world-drafts-v1';

export type CardinalSide = 'N' | 'E' | 'S' | 'W';

export interface RoomPositionOverride {
  x: number;
  y: number;
}

export interface CustomRoomRecord {
  key: string;
  title: string;
  regionLabel: string;
  layer: 'overworld' | 'dungeons';
  x: number;
  y: number;
  grid: string[];
}

export interface AttachedInstanceRecord {
  id: string;
  parentKey: string;
  targetKey: string;
  title: string;
  kind: 'instance' | 'dungeon' | 'room';
  side: CardinalSide;
  triggerChar: string;
  offsetX?: number;
  offsetY?: number;
}

export type PaletteGroupKey = 'terrain' | 'walls' | 'props' | 'spawns';

export interface GlyphLibraryEntry {
  char: string;
  label: string;
  group: PaletteGroupKey;
  bg: string;
  fg: string;
  border?: string;
  shortHint?: string;
  quickInsert?: boolean;
}

export interface GlyphLibraryOverrides {
  /** Added or modified glyph entries keyed by single character. */
  entries: Record<string, GlyphLibraryEntry>;
  /** Soft-removed built-in glyph characters. */
  removed: Record<string, true>;
}

export interface WorldDraftState {
  /** Overrides for authored rooms (`coord`), global templates (`global:...`), bog chunks, landmarks, stair prefabs (`stair:...`), and custom rooms. */
  rooms: Record<string, string[]>;
  /** Soft-removed room keys hidden from stitched map layers. */
  removed: Record<string, true>;
  /** Generated room count overrides keyed by `${coord}:${dir}` (0..8). */
  routeTotals: Record<string, number>;
  /** User-added rooms placed on Overworld or Dungeons layers. */
  customRooms: Record<string, CustomRoomRecord>;
  /** Exact logical world tile positions `(x, y)` for dragged authored or template rooms. */
  roomPositions: Record<string, RoomPositionOverride>;
  /** Instances / dungeons / arenas attached to parent rooms. */
  attachedInstances: Record<string, AttachedInstanceRecord[]>;
  /** Added, modified, or soft-removed ASCII glyph definitions. */
  glyphs: GlyphLibraryOverrides;
}

export function emptyGlyphOverrides(): GlyphLibraryOverrides {
  return { entries: {}, removed: {} };
}

export function emptyDraftState(): WorldDraftState {
  return {
    rooms: {},
    removed: {},
    routeTotals: {},
    customRooms: {},
    roomPositions: {},
    attachedInstances: {},
    glyphs: emptyGlyphOverrides(),
  };
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((line) => typeof line === 'string');
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isCardinalSide(v: unknown): v is CardinalSide {
  return v === 'N' || v === 'E' || v === 'S' || v === 'W';
}

function isPaletteGroup(v: unknown): v is PaletteGroupKey {
  return v === 'terrain' || v === 'walls' || v === 'props' || v === 'spawns';
}

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v);
}

export function loadWorldDrafts(): WorldDraftState {
  try {
    const rawV3 = window.localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Record<string, unknown>;
      const base = emptyDraftState();

      if (parsed.rooms && typeof parsed.rooms === 'object') {
        for (const [k, v] of Object.entries(parsed.rooms as Record<string, unknown>)) {
          if (isStringArray(v)) base.rooms[k] = v;
        }
      }
      if (parsed.removed && typeof parsed.removed === 'object') {
        for (const [k, v] of Object.entries(parsed.removed as Record<string, unknown>)) {
          if (v === true) base.removed[k] = true;
        }
      }
      if (parsed.routeTotals && typeof parsed.routeTotals === 'object') {
        for (const [k, v] of Object.entries(parsed.routeTotals as Record<string, unknown>)) {
          if (isFiniteNum(v) && v >= 0 && v <= 8) {
            base.routeTotals[k] = Math.round(v);
          }
        }
      }
      if (parsed.customRooms && typeof parsed.customRooms === 'object') {
        for (const [k, v] of Object.entries(parsed.customRooms as Record<string, unknown>)) {
          if (!v || typeof v !== 'object') continue;
          const r = v as Record<string, unknown>;
          if (
            typeof r.key === 'string' &&
            typeof r.title === 'string' &&
            (r.layer === 'overworld' || r.layer === 'dungeons') &&
            isFiniteNum(r.x) &&
            isFiniteNum(r.y) &&
            isStringArray(r.grid)
          ) {
            base.customRooms[k] = {
              key: r.key,
              title: r.title,
              regionLabel: typeof r.regionLabel === 'string' ? r.regionLabel : 'Custom Room',
              layer: r.layer,
              x: Math.round(r.x),
              y: Math.round(r.y),
              grid: r.grid,
            };
          }
        }
      }
      if (parsed.roomPositions && typeof parsed.roomPositions === 'object') {
        for (const [k, v] of Object.entries(parsed.roomPositions as Record<string, unknown>)) {
          if (!v || typeof v !== 'object') continue;
          const p = v as Record<string, unknown>;
          if (isFiniteNum(p.x) && isFiniteNum(p.y)) {
            base.roomPositions[k] = { x: Math.round(p.x), y: Math.round(p.y) };
          }
        }
      }
      if (parsed.attachedInstances && typeof parsed.attachedInstances === 'object') {
        for (const [pk, list] of Object.entries(parsed.attachedInstances as Record<string, unknown>)) {
          if (!Array.isArray(list)) continue;
          const clean: AttachedInstanceRecord[] = [];
          for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            const inst = item as Record<string, unknown>;
            if (
              typeof inst.id === 'string' &&
              typeof inst.targetKey === 'string' &&
              typeof inst.title === 'string' &&
              (inst.kind === 'instance' || inst.kind === 'dungeon' || inst.kind === 'room') &&
              isCardinalSide(inst.side)
            ) {
              clean.push({
                id: inst.id,
                parentKey: pk,
                targetKey: inst.targetKey,
                title: inst.title,
                kind: inst.kind,
                side: inst.side,
                triggerChar: typeof inst.triggerChar === 'string' && inst.triggerChar ? inst.triggerChar[0] : '@',
                offsetX: isFiniteNum(inst.offsetX) ? Math.round(inst.offsetX) : undefined,
                offsetY: isFiniteNum(inst.offsetY) ? Math.round(inst.offsetY) : undefined,
              });
            }
          }
          if (clean.length > 0) base.attachedInstances[pk] = clean;
        }
      }
      if (parsed.glyphs && typeof parsed.glyphs === 'object') {
        const gObj = parsed.glyphs as Record<string, unknown>;
        if (gObj.entries && typeof gObj.entries === 'object') {
          for (const [ch, val] of Object.entries(gObj.entries as Record<string, unknown>)) {
            if (ch.length !== 1 || ch === '\n' || ch === '\r') continue;
            if (!val || typeof val !== 'object') continue;
            const e = val as Record<string, unknown>;
            if (
              typeof e.label === 'string' &&
              isPaletteGroup(e.group) &&
              isHexColor(e.bg) &&
              isHexColor(e.fg)
            ) {
              base.glyphs.entries[ch] = {
                char: ch,
                label: e.label,
                group: e.group,
                bg: e.bg,
                fg: e.fg,
                border: isHexColor(e.border) ? e.border : undefined,
                shortHint: typeof e.shortHint === 'string' ? e.shortHint : undefined,
                quickInsert: typeof e.quickInsert === 'boolean' ? e.quickInsert : undefined,
              };
            }
          }
        }
        if (gObj.removed && typeof gObj.removed === 'object') {
          for (const [ch, flag] of Object.entries(gObj.removed as Record<string, unknown>)) {
            if (ch.length === 1 && flag === true) {
              base.glyphs.removed[ch] = true;
            }
          }
        }
      }
      return base;
    }

    // Backwards-compatible migration from v2
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Record<string, unknown>;
      const base = emptyDraftState();
      if (parsed.rooms && typeof parsed.rooms === 'object') {
        for (const [k, v] of Object.entries(parsed.rooms as Record<string, unknown>)) {
          if (isStringArray(v)) base.rooms[k] = v;
        }
      }
      if (parsed.removed && typeof parsed.removed === 'object') {
        for (const [k, v] of Object.entries(parsed.removed as Record<string, unknown>)) {
          if (v === true) base.removed[k] = true;
        }
      }
      if (parsed.routeTotals && typeof parsed.routeTotals === 'object') {
        for (const [k, v] of Object.entries(parsed.routeTotals as Record<string, unknown>)) {
          if (isFiniteNum(v) && v >= 0 && v <= 8) base.routeTotals[k] = Math.round(v);
        }
      }
      return base;
    }

    // Backwards-compatible migration from v1
    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const base = emptyDraftState();
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (isStringArray(v)) base.rooms[k] = v;
        }
        return base;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return emptyDraftState();
}

export function persistWorldDrafts(state: WorldDraftState): void {
  try {
    const empty =
      Object.keys(state.rooms).length === 0 &&
      Object.keys(state.removed).length === 0 &&
      Object.keys(state.routeTotals).length === 0 &&
      Object.keys(state.customRooms).length === 0 &&
      Object.keys(state.roomPositions).length === 0 &&
      Object.keys(state.attachedInstances).length === 0 &&
      Object.keys(state.glyphs.entries).length === 0 &&
      Object.keys(state.glyphs.removed).length === 0;
    if (empty) {
      window.localStorage.removeItem(STORAGE_KEY_V3);
    } else {
      window.localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
    }
    window.localStorage.removeItem(STORAGE_KEY_V2);
    window.localStorage.removeItem(STORAGE_KEY_V1);
  } catch {
    // Ignore quota or private-mode errors
  }
}

export function routeOverrideKey(coord: string, dir: string): string {
  return `${coord}:${dir}`;
}
