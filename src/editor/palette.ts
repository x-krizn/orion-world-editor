/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TileDefinition } from '../cartridges/orion/types';

export type PaletteGroup = 'terrain' | 'walls' | 'props' | 'spawns';

export interface CellVisual {
  char: string;
  bg: string;
  fg: string;
  border?: string;
  group: PaletteGroup;
  label: string;
  shortHint?: string;
}

/**
 * Calibrated dark-studio color coding for every reserved Orion ASCII character.
 * Designed for instant visual separation at zoom levels from 12px to 44px per cell.
 */
const CHAR_VISUALS: Record<string, Omit<CellVisual, 'char'>> = {
  // Terrain
  '.': { bg: '#261e18', fg: '#9c8369', group: 'terrain', label: 'Dirt / Peat Floor', shortHint: 'Walkable' },
  ',': { bg: '#182b1e', fg: '#68b074', group: 'terrain', label: 'Moss Grass', shortHint: 'Walkable' },
  ':': { bg: '#302c26', fg: '#c8bca6', group: 'terrain', label: 'Pale Ruins Brick', shortHint: 'Walkable' },
  ';': { bg: '#1a2029', fg: '#7c8ea6', group: 'terrain', label: 'Dark Dungeon Stone', shortHint: 'Walkable' },
  '/': { bg: '#132a36', fg: '#5cc8f7', border: '#265c75', group: 'terrain', label: 'Volumetric Stair', shortHint: 'Step' },
  '~': { bg: '#10292d', fg: '#39b8b8', group: 'terrain', label: 'Corrosive Water', shortHint: 'Hazard' },
  '_': { bg: '#07090d', fg: '#5b6678', border: '#1d2430', group: 'terrain', label: 'Open Chasm', shortHint: 'Pitfall' },

  // Walls & Doors
  '#': { bg: '#2d3748', fg: '#a0aec0', border: '#3f4e63', group: 'walls', label: 'Solid Wall', shortHint: 'Solid' },
  'P': { bg: '#383024', fg: '#d6b47c', border: '#5c4d36', group: 'walls', label: 'Pillar / Tree Trunk', shortHint: 'Solid 2.5D' },
  '%': { bg: '#2a1d3d', fg: '#c084fc', border: '#583480', group: 'walls', label: 'Desync Phase Wall', shortHint: 'Dynamic' },
  'G': { bg: '#3a2419', fg: '#f59e0b', border: '#7a4b1f', group: 'walls', label: 'Rusted Gate', shortHint: 'Locked' },
  'M': { bg: '#3d2d14', fg: '#fbbf24', border: '#87631d', group: 'walls', label: 'Cathedral Door', shortHint: 'Locked' },

  // Interactive Props & Mechanisms
  'D': { bg: '#132d3d', fg: '#38bdf8', border: '#1f5e80', group: 'props', label: 'Drop Pod Anchor', shortHint: 'Spawn' },
  'S': { bg: '#2e2426', fg: '#e2a3a3', border: '#5c3c40', group: 'props', label: 'Fallen Scout Corpse', shortHint: 'Inspect' },
  'C': { bg: '#362a14', fg: '#fbbf24', border: '#6e531d', group: 'props', label: 'Supply Cache', shortHint: 'Loot' },
  'V': { bg: '#3d2514', fg: '#fb923c', border: '#824b1d', group: 'props', label: 'Treasure Chest', shortHint: 'Loot' },
  'L': { bg: '#143336', fg: '#22d3ee', border: '#1e6a73', group: 'props', label: 'Wayfarer Lantern', shortHint: 'Beacon' },
  'T': { bg: '#362413', fg: '#fdba74', border: '#6b421c', group: 'props', label: 'Town Torch', shortHint: 'Light' },
  'l': { bg: '#2b2416', fg: '#fde68a', border: '#544320', group: 'props', label: 'Small Dungeon Lantern', shortHint: 'Light' },
  'H': { bg: '#173028', fg: '#4ade80', border: '#26614d', group: 'props', label: 'Local Shrine', shortHint: 'Respawn' },
  'A': { bg: '#3b240d', fg: '#f59e0b', border: '#91581a', group: 'props', label: 'Aether Waystation', shortHint: 'Campfire' },
  'Q': { bg: '#1f2347', fg: '#818cf8', border: '#434da3', group: 'props', label: 'Colossal Waygate', shortHint: 'Portal' },
  '@': { bg: '#162840', fg: '#60a5fa', border: '#2d5b96', group: 'props', label: 'Aether Event Conduit', shortHint: 'Event' },
  '=': { bg: '#2d2820', fg: '#cbd5e1', border: '#5a503f', group: 'props', label: 'Dungeon Ladder', shortHint: 'Floor' },
  'F': { bg: '#3a1f1b', fg: '#f87171', border: '#75372d', group: 'props', label: 'Forge Anvil', shortHint: 'Craft' },
  '^': { bg: '#262b33', fg: '#cbd5e1', border: '#4a5568', group: 'props', label: 'Pressure Plate', shortHint: 'Trigger' },
  '1': { bg: '#262b3d', fg: '#93c5fd', border: '#3e4c73', group: 'props', label: 'Hidden Switch 1', shortHint: 'Switch' },
  '2': { bg: '#262b3d', fg: '#93c5fd', border: '#3e4c73', group: 'props', label: 'Hidden Switch 2', shortHint: 'Switch' },
  '3': { bg: '#262b3d', fg: '#93c5fd', border: '#3e4c73', group: 'props', label: 'Hidden Switch 3', shortHint: 'Switch' },
  '!': { bg: '#38202c', fg: '#f472b6', border: '#703352', group: 'props', label: 'Mechanism Lever', shortHint: 'Toggle' },

  // Conserved Enemy & NPC Role Tokens
  'E': { bg: '#3d1519', fg: '#f87171', border: '#992b35', group: 'spawns', label: 'Generic Hostile (E)', shortHint: 'Enemy' },
  'W': { bg: '#3d1a24', fg: '#fb7185', border: '#8f2d47', group: 'spawns', label: 'Wurm / Queen / Hivelord (W)', shortHint: 'Enemy' },
  'p': { bg: '#133033', fg: '#67e8f9', border: '#21757d', group: 'spawns', label: 'The Poe Spirit (p)', shortHint: 'Spirit' },
  'K': { bg: '#1a2742', fg: '#93c5fd', border: '#3b5c9e', group: 'spawns', label: 'Camelot Knight / Boss (K)', shortHint: 'Knight' },
  'o': { bg: '#362312', fg: '#fb923c', border: '#874c1d', group: 'spawns', label: 'Orc Warrior / Chief (o)', shortHint: 'Orc' },
  's': { bg: '#332b12', fg: '#facc15', border: '#78631c', group: 'spawns', label: 'Orc Scout (s)', shortHint: 'Orc' },
  'N': { bg: '#162f26', fg: '#6ee7b7', border: '#2a6e56', group: 'spawns', label: 'Town NPC / Vendor (N)', shortHint: 'NPC' },
};

const UNKNOWN_VISUAL: Omit<CellVisual, 'char'> = {
  bg: '#401424',
  fg: '#ff6b9a',
  border: '#8c284b',
  group: 'props',
  label: 'Unknown Character',
  shortHint: 'Unmapped',
};

export const ENEMY_ROLE_CHARS = ['E', 'W', 'p', 'K', 'o', 's', 'N'] as const;

export const ENEMY_ROLE_SET = new Set<string>(ENEMY_ROLE_CHARS);

export const DEFAULT_QUICK_CHARS = [
  '#',
  '.',
  ',',
  ':',
  ';',
  '~',
  'P',
  '/',
  'G',
  'C',
  'V',
  'L',
  'A',
  'E',
  'K',
  'o',
  'N',
] as const;

const DEFAULT_QUICK_CHAR_SET = new Set<string>(DEFAULT_QUICK_CHARS);

export interface ResolvedGlyphItem {
  char: string;
  bg: string;
  fg: string;
  border?: string;
  group: PaletteGroup;
  label: string;
  shortHint?: string;
  quickInsert: boolean;
  source: 'builtin' | 'modified' | 'custom';
}

export interface GlyphOverridesLike {
  entries: Record<
    string,
    {
      char: string;
      label: string;
      group: PaletteGroup;
      bg: string;
      fg: string;
      border?: string;
      shortHint?: string;
      quickInsert?: boolean;
    }
  >;
  removed: Record<string, true>;
}

export const PALETTE_ORDER: Record<PaletteGroup, string[]> = {
  terrain: ['.', ',', ':', ';', '/', '~', '_'],
  walls: ['#', 'P', '%', 'G', 'M'],
  props: ['D', 'S', 'C', 'V', 'L', 'T', 'l', 'H', 'A', 'Q', '@', '=', 'F', '^', '1', '2', '3', '!'],
  spawns: ['E', 'W', 'p', 'K', 'o', 's', 'N'],
};

export const PALETTE_GROUP_ORDER: PaletteGroup[] = ['terrain', 'walls', 'props', 'spawns'];

export const PALETTE_GROUP_LABELS: Record<PaletteGroup, string> = {
  terrain: 'Terrain',
  walls: 'Walls & Doors',
  props: 'Props',
  spawns: 'Spawns',
};

export function isBuiltInGlyph(char: string): boolean {
  return Object.prototype.hasOwnProperty.call(CHAR_VISUALS, char);
}

export function getBuiltInGlyphItem(char: string): ResolvedGlyphItem | null {
  const base = CHAR_VISUALS[char];
  if (!base) return null;
  return {
    char,
    ...base,
    quickInsert: DEFAULT_QUICK_CHAR_SET.has(char),
    source: 'builtin',
  };
}

export function getCellVisual(
  char: string,
  tileDef?: TileDefinition,
  glyphOverrides?: GlyphOverridesLike
): CellVisual {
  if (glyphOverrides?.removed?.[char]) {
    return { char, ...UNKNOWN_VISUAL };
  }
  const override = glyphOverrides?.entries?.[char];
  if (override) {
    return {
      char,
      bg: override.bg,
      fg: override.fg,
      border: override.border || undefined,
      group: override.group,
      label: override.label,
      shortHint: override.shortHint,
    };
  }
  const base = CHAR_VISUALS[char];
  if (base) {
    return { char, ...base };
  }
  if (tileDef) {
    const group: PaletteGroup = tileDef.solid
      ? 'walls'
      : tileDef.type === 'floor' ||
          tileDef.isMud ||
          tileDef.isWater ||
          tileDef.isChasm ||
          tileDef.isStair
        ? 'terrain'
        : 'props';
    return {
      char,
      bg: group === 'walls' ? '#2d3748' : group === 'terrain' ? '#222831' : '#262d3d',
      fg: '#e2e8f0',
      border: '#475569',
      group,
      label: tileDef.name,
      shortHint: tileDef.solid ? 'Solid' : 'Walkable',
    };
  }
  return { char, ...UNKNOWN_VISUAL };
}

export function getEffectiveGlyphList(glyphOverrides?: GlyphOverridesLike): ResolvedGlyphItem[] {
  const items: ResolvedGlyphItem[] = [];
  const seen = new Set<string>();

  for (const group of PALETTE_GROUP_ORDER) {
    for (const ch of PALETTE_ORDER[group]) {
      seen.add(ch);
      if (glyphOverrides?.removed?.[ch]) continue;
      const override = glyphOverrides?.entries?.[ch];
      if (override) {
        items.push({
          char: ch,
          bg: override.bg,
          fg: override.fg,
          border: override.border || undefined,
          group: override.group,
          label: override.label,
          shortHint: override.shortHint,
          quickInsert: override.quickInsert ?? DEFAULT_QUICK_CHAR_SET.has(ch),
          source: 'modified',
        });
      } else {
        const base = CHAR_VISUALS[ch];
        if (base) {
          items.push({
            char: ch,
            ...base,
            quickInsert: DEFAULT_QUICK_CHAR_SET.has(ch),
            source: 'builtin',
          });
        }
      }
    }
  }

  if (glyphOverrides?.entries) {
    for (const [ch, entry] of Object.entries(glyphOverrides.entries)) {
      if (seen.has(ch) || glyphOverrides.removed?.[ch]) continue;
      items.push({
        char: ch,
        bg: entry.bg,
        fg: entry.fg,
        border: entry.border || undefined,
        group: entry.group,
        label: entry.label,
        shortHint: entry.shortHint,
        quickInsert: entry.quickInsert ?? true,
        source: 'custom',
      });
    }
  }

  return items;
}

export function getRemovedBuiltInGlyphs(glyphOverrides?: GlyphOverridesLike): ResolvedGlyphItem[] {
  if (!glyphOverrides?.removed) return [];
  const out: ResolvedGlyphItem[] = [];
  for (const ch of Object.keys(glyphOverrides.removed)) {
    const base = getBuiltInGlyphItem(ch);
    if (base) out.push(base);
  }
  return out;
}

export function getQuickInsertGlyphs(glyphOverrides?: GlyphOverridesLike): ResolvedGlyphItem[] {
  const all = getEffectiveGlyphList(glyphOverrides);
  const byChar = new Map(all.map((g) => [g.char, g]));
  const result: ResolvedGlyphItem[] = [];
  const added = new Set<string>();

  for (const ch of DEFAULT_QUICK_CHARS) {
    const item = byChar.get(ch);
    if (item && item.quickInsert) {
      result.push(item);
      added.add(ch);
    }
  }
  for (const item of all) {
    if (!added.has(item.char) && item.quickInsert) {
      result.push(item);
    }
  }
  return result;
}
