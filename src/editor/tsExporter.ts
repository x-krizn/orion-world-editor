/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ORION_BUILD_VERSION } from '../cartridges/orion/constants';
import type {
  AreaWikiDefinition,
  BiomeDefinition,
  MapDefinition,
  RegionDefinition,
  RoomDefinition,
  SetPathCorridorSpec,
} from '../cartridges/orion/types';
import type { DraftOverlay, WorldSnapshot } from './types';
import { getRoomByKey, globalIdFromRoomKey, isGlobalRoomKey } from './worldSnapshot';

const ORION_TARGET_COMMENT = `// Target Orion database: v${ORION_BUILD_VERSION}`;

function toIdent(raw: string, prefix: string): string {
  const cleaned = raw
    .replace(/-/g, 'Neg')
    .replace(/[^A-Za-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  const parts = cleaned.split('_').filter(Boolean);
  const camel = parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');
  return `${prefix}${camel || 'Entry'}`;
}

function escapeStr(s: string): string {
  return JSON.stringify(s);
}

function formatValue(val: unknown, indent = 0): string {
  const pad = ' '.repeat(indent);
  const inner = ' '.repeat(indent + 2);

  if (val === null) return 'null';
  if (val === undefined) return 'undefined';
  if (typeof val === 'string') return escapeStr(val);
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);

  if (Array.isArray(val)) {
    if (val.length === 0) return '[]';
    const allPrimitives = val.every(
      (v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
    );
    if (allPrimitives && val.join(', ').length < 64 && val.length <= 6) {
      return `[${val.map((v) => formatValue(v, 0)).join(', ')}]`;
    }
    return `[\n${val.map((v) => `${inner}${formatValue(v, indent + 2)},`).join('\n')}\n${pad}]`;
  }

  if (typeof val === 'object') {
    const entries = Object.entries(val as Record<string, unknown>).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}';
    const isSimple = entries.every(
      ([, v]) =>
        typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
    );
    if (isSimple) {
      const inline = `{ ${entries.map(([k, v]) => `${safeKey(k)}: ${formatValue(v, 0)}`).join(', ')} }`;
      if (inline.length <= 92) return inline;
    }
    return `{\n${entries
      .map(([k, v]) => `${inner}${safeKey(k)}: ${formatValue(v, indent + 2)},`)
      .join('\n')}\n${pad}}`;
  }

  return String(val);
}

function safeKey(key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : `'${key.replace(/'/g, "\\'")}'`;
}

function formatGridProperty(grid: string[], indent = 2): string {
  const pad = ' '.repeat(indent);
  const inner = ' '.repeat(indent + 2);
  const rows = grid.map((row) => `${inner}'${row.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`);
  return `${pad}grid: [\n${rows.join('\n')}\n${pad}],`;
}

export function formatRoomExport(room: RoomDefinition, includeHeader = true): string {
  const varName = toIdent(room.id || room.coord, 'room');
  const lines: string[] = [];

  if (includeHeader) {
    lines.push('/**');
    lines.push(' * @license');
    lines.push(' * SPDX-License-Identifier: Apache-2.0');
    lines.push(' */');
    lines.push('');
    lines.push(ORION_TARGET_COMMENT);
    lines.push("import type { RoomDefinition } from '../../../../../../types';");
    lines.push('');
  }

  lines.push('/**');
  lines.push(
    ` * Room definition for \`${varName}\` (${room.title}, coord \`"${room.coord}"\`, scope \`'${room.scope ?? 'local'}'\`).`
  );
  lines.push(' */');
  lines.push(`export const ${varName}: RoomDefinition = {`);

  const orderedKeys: Array<keyof RoomDefinition> = [
    'id',
    'scope',
    'nodeType',
    'coord',
    'mapId',
    'areaId',
    'regionId',
    'biomeId',
    'title',
    'bannerTitle',
    'landmarkLabel',
    'isWalledComplex',
    'isChunkedExpanse',
    'cols',
    'rows',
    'doorDirs',
    'lighting',
    'enemySpawnTypes',
    'lootPool',
    'miniDungeonSpec',
    'routes',
    'chunkPlacement',
  ];

  for (const key of orderedKeys) {
    const val = room[key];
    if (val === undefined) continue;
    lines.push(`  ${key}: ${formatValue(val, 2)},`);
  }

  lines.push(formatGridProperty(room.grid, 2));

  if (room.cache !== undefined) {
    lines.push(`  cache: ${formatValue(room.cache, 2)},`);
  }

  lines.push('};');
  return lines.join('\n');
}

export function formatMapDefinitionExport(
  mapDef: MapDefinition,
  includeHeader = true
): string {
  const varName = toIdent(mapDef.id, 'map');
  const lines: string[] = [];

  if (includeHeader) {
    lines.push('/**');
    lines.push(' * @license');
    lines.push(' * SPDX-License-Identifier: Apache-2.0');
    lines.push(' */');
    lines.push('');
    lines.push(ORION_TARGET_COMMENT);
    lines.push("import type { MapDefinition, RoomDefinition } from '../../../../../../types';");
    lines.push('');
  }

  lines.push(`export const ${varName}: MapDefinition = ${formatValue(mapDef, 0)};`);
  return lines.join('\n');
}

export function formatFullMapModuleExport(
  snapshot: WorldSnapshot,
  mapId: string
): string {
  const mapDef = snapshot.maps[mapId];
  if (!mapDef) return `// Map '${mapId}' not found.`;

  const lines: string[] = [
    '/**',
    ' * @license',
    ' * SPDX-License-Identifier: Apache-2.0',
    ' */',
    '',
    ORION_TARGET_COMMENT,
    "import type { MapDefinition, RoomDefinition } from '../../../../../../types';",
    '',
    formatMapDefinitionExport(mapDef, false),
  ];

  const roomCoords = mapDef.localRoomCoords;
  for (const coord of roomCoords) {
    const room = snapshot.localRooms[coord];
    if (!room) continue;
    lines.push('');
    lines.push(formatRoomExport(room, false));
  }

  return lines.join('\n');
}

export function formatCorridorChunksExport(
  mapId: string,
  chunks: SetPathCorridorSpec[]
): string {
  const lines: string[] = [
    '/**',
    ' * @license',
    ' * SPDX-License-Identifier: Apache-2.0',
    ' */',
    '',
    ORION_TARGET_COMMENT,
    "import type { SetPathCorridorSpec } from '../../../../../../types';",
    '',
    `/** Exported corridor chunks for map '${mapId}'. */`,
    `export const corridorChunks_${mapId.replace(/[^A-Za-z0-9_]/g, '_')}: SetPathCorridorSpec[] = ${formatValue(chunks, 0)};`,
  ];
  return lines.join('\n');
}

export function formatGenericEntityExport<
  T extends AreaWikiDefinition | RegionDefinition | BiomeDefinition,
>(entity: T, typeName: string, prefix: string): string {
  const varName = toIdent(entity.id, prefix);
  return [
    '/**',
    ' * @license',
    ' * SPDX-License-Identifier: Apache-2.0',
    ' */',
    '',
    ORION_TARGET_COMMENT,
    `import type { ${typeName} } from '../../../../../../types';`,
    '',
    `export const ${varName}: ${typeName} = ${formatValue(entity, 0)};`,
  ].join('\n');
}

export function formatChangedPatchExport(
  baseline: WorldSnapshot,
  draft: DraftOverlay
): string {
  const sections: string[] = [
    '/**',
    ' * @license',
    ' * SPDX-License-Identifier: Apache-2.0',
    ' */',
    '',
    '// Changed Orion World Editor entries generated from local draft overlay.',
    ORION_TARGET_COMMENT,
    "import type { AreaWikiDefinition, BiomeDefinition, MapDefinition, RegionDefinition, RoomDefinition } from '../../../../../../types';",
  ];

  let count = 0;

  for (const [key, room] of Object.entries(draft.rooms)) {
    count++;
    sections.push('');
    if (room === null) {
      const label = isGlobalRoomKey(key) ? globalIdFromRoomKey(key) : key;
      sections.push(`// DELETED ROOM: ${label}`);
    } else {
      const isNew = isGlobalRoomKey(key)
        ? !baseline.globalRooms[globalIdFromRoomKey(key)]
        : !baseline.localRooms[key];
      sections.push(`// ${isNew ? 'ADDED' : 'MODIFIED'} ROOM: ${room.coord}`);
      sections.push(formatRoomExport(room, false));
    }
  }

  for (const [id, mapDef] of Object.entries(draft.maps)) {
    count++;
    sections.push('');
    if (mapDef === null) sections.push(`// DELETED MAP: ${id}`);
    else {
      sections.push(`// ${baseline.maps[id] ? 'MODIFIED' : 'ADDED'} MAP: ${id}`);
      sections.push(formatMapDefinitionExport(mapDef, false));
    }
  }

  for (const [id, area] of Object.entries(draft.areas)) {
    count++;
    sections.push('');
    if (area === null) sections.push(`// DELETED AREA: ${id}`);
    else {
      sections.push(`// ${baseline.areas[id] ? 'MODIFIED' : 'ADDED'} AREA: ${id}`);
      sections.push(`export const ${toIdent(id, 'area')}: AreaWikiDefinition = ${formatValue(area, 0)};`);
    }
  }

  for (const [id, region] of Object.entries(draft.regions)) {
    count++;
    sections.push('');
    if (region === null) sections.push(`// DELETED REGION: ${id}`);
    else {
      sections.push(`// ${baseline.regions[id] ? 'MODIFIED' : 'ADDED'} REGION: ${id}`);
      sections.push(`export const ${toIdent(id, 'region')}: RegionDefinition = ${formatValue(region, 0)};`);
    }
  }

  for (const [id, biome] of Object.entries(draft.biomes)) {
    count++;
    sections.push('');
    if (biome === null) sections.push(`// DELETED BIOME: ${id}`);
    else {
      sections.push(`// ${baseline.biomes[id] ? 'MODIFIED' : 'ADDED'} BIOME: ${id}`);
      sections.push(`export const ${toIdent(id, 'biome')}: BiomeDefinition = ${formatValue(biome, 0)};`);
    }
  }

  if (count === 0) {
    sections.push('');
    sections.push('// No local draft changes yet. Edit any room, map, or metadata entry to generate a patch.');
  }

  return sections.join('\n');
}

export function formatDraftBackupJson(draft: DraftOverlay): string {
  return JSON.stringify(draft, null, 2);
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportFilenameForRoom(snapshot: WorldSnapshot, roomKey: string): string {
  const room = getRoomByKey(snapshot, roomKey);
  const slug = (room?.id || room?.coord || 'room').replace(/[^A-Za-z0-9_-]/g, '_');
  return `${slug}.ts`;
}
