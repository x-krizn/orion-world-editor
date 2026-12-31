/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { auditWorldRegistries } from '../cartridges/orion/database/world/worldAudit';
import type {
  AetherCardinalDir,
  AreaWikiDefinition,
  MapDefinition,
  RegionDefinition,
  RoomDefinition,
  WaygateNode,
  WaystationNode,
} from '../cartridges/orion/types';
import { oppositeDir } from './draftStore';
import { ENEMY_ROLE_SET } from './palette';
import type { AuditCategory, AuditIssue, AuditSeverity, EditorSelection, WorldSnapshot } from './types';
import { resolveEffectiveBiomeId, roomKeyFor } from './worldSnapshot';

function makeIssue(
  counter: { n: number },
  severity: AuditSeverity,
  category: AuditCategory,
  message: string,
  target?: EditorSelection
): AuditIssue {
  counter.n += 1;
  return {
    id: `audit-${counter.n}`,
    severity,
    category,
    message,
    target,
  };
}

function validateEnemySpawnMap(
  counter: { n: number },
  ownerLabel: string,
  map: Record<string, string | string[]> | undefined,
  snapshot: WorldSnapshot,
  target: EditorSelection,
  issues: AuditIssue[]
): void {
  if (!map) return;
  for (const [char, override] of Object.entries(map)) {
    const list = Array.isArray(override) ? override : [override];
    for (const enemyId of list) {
      if (!snapshot.enemiesByType[enemyId]) {
        issues.push(
          makeIssue(
            counter,
            'error',
            'spawn',
            `${ownerLabel} overrides '${char}' to unknown enemy '${enemyId}'.`,
            target
          )
        );
      }
    }
  }
}

/**
 * Runs Project Orion's native `auditWorldRegistries` check plus editor-specific checks
 * for ragged grids, unknown ASCII glyphs, non-reciprocal cardinal routes, overlapping
 * chunk placements, unlinked `localRoomCoords`, invalid enemy overrides, and dungeon specs.
 */
export function runWorldAudit(snapshot: WorldSnapshot): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const counter = { n: 0 };

  // Build scoped registries matching Orion's worldAudit contract
  const localRegionRegistry: Record<string, RegionDefinition> = {};
  const globalRegionRegistry: Record<string, RegionDefinition> = {};
  const waygateRegistry: Record<string, WaygateNode> = {};
  for (const [id, r] of Object.entries(snapshot.regions)) {
    if (r.scope === 'global') globalRegionRegistry[id] = r;
    else localRegionRegistry[id] = r;
    if (r.waygate) waygateRegistry[r.waygate.id] = r.waygate;
  }

  const localAreaRegistry: Record<string, AreaWikiDefinition> = {};
  const globalAreaRegistry: Record<string, AreaWikiDefinition> = {};
  const waystationRegistry: Record<string, WaystationNode> = {};
  for (const [id, a] of Object.entries(snapshot.areas)) {
    if (a.scope === 'global') globalAreaRegistry[id] = a;
    else localAreaRegistry[id] = a;
    if (a.waystation) waystationRegistry[a.waystation.id] = a.waystation;
  }

  const localMapRegistry: Record<string, MapDefinition> = {};
  const globalMapRegistry: Record<string, MapDefinition> = {};
  for (const [id, m] of Object.entries(snapshot.maps)) {
    if (m.scope === 'global') globalMapRegistry[id] = m;
    else localMapRegistry[id] = m;
  }

  // 1. Run Orion's canonical cross-reference audit
  const coreIssues = auditWorldRegistries({
    modules: {},
    universeCatalog: snapshot.universeCatalog,
    regionRegistry: snapshot.regions,
    localRegionRegistry,
    globalRegionRegistry,
    areaRegistry: snapshot.areas,
    localAreaRegistry,
    globalAreaRegistry,
    mapRegistry: snapshot.maps,
    localMapRegistry,
    globalMapRegistry,
    localRoomRegistry: snapshot.localRooms,
    globalRoomRegistry: snapshot.globalRooms,
    biomeRegistry: snapshot.biomes,
    tileRegistry: snapshot.tilesByChar,
    tileByIdRegistry: snapshot.tilesById,
    waygateRegistry,
    waystationRegistry,
  });

  for (const msg of coreIssues) {
    const clean = msg.replace(/^\[Orion World Audit\]\s*/, '');
    issues.push(
      makeIssue(
        counter,
        'error',
        clean.toLowerCase().includes('duplicate') ? 'duplicate' : 'reference',
        clean
      )
    );
  }

  // 2. Inspect every room for grid uniformity, unknown glyphs, routes, enemy overrides, and mini-dungeons
  const allRooms: RoomDefinition[] = [
    ...Object.values(snapshot.localRooms),
    ...Object.values(snapshot.globalRooms),
  ];

  // Track which local rooms are listed in their map's localRoomCoords
  const listedCoordsByMap = new Map<string, Set<string>>();
  for (const m of Object.values(snapshot.maps)) {
    listedCoordsByMap.set(m.id, new Set(m.localRoomCoords));
  }

  // Track chunk occupancy for overlap checks
  const chunkOwners = new Map<string, Array<{ label: string; target: EditorSelection }>>();

  for (const room of allRooms) {
    const rKey = roomKeyFor(room);
    const target: EditorSelection = { kind: 'room', id: rKey };
    const label = `Room ${room.coord} (${room.title})`;
    const biomeId = resolveEffectiveBiomeId(snapshot, room);
    const biome = snapshot.biomes[biomeId];

    // Grid emptiness & row uniformity
    if (room.grid.length === 0) {
      issues.push(makeIssue(counter, 'error', 'grid', `${label} has an empty ASCII grid.`, target));
    } else {
      const expectedCols = room.grid[0].length;
      if (expectedCols === 0) {
        issues.push(makeIssue(counter, 'error', 'grid', `${label} has zero-width grid rows.`, target));
      }
      for (let r = 0; r < room.grid.length; r++) {
        const line = room.grid[r];
        if (line.length !== expectedCols) {
          issues.push(
            makeIssue(
              counter,
              'error',
              'grid',
              `${label} row ${r} length is ${line.length}, expected ${expectedCols}.`,
              target
            )
          );
          break;
        }
      }
      if (room.cols !== undefined && room.cols !== expectedCols) {
        issues.push(
          makeIssue(
            counter,
            'warning',
            'grid',
            `${label} metadata cols (${room.cols}) differs from grid width (${expectedCols}).`,
            target
          )
        );
      }
      if (room.rows !== undefined && room.rows !== room.grid.length) {
        issues.push(
          makeIssue(
            counter,
            'warning',
            'grid',
            `${label} metadata rows (${room.rows}) differs from grid height (${room.grid.length}).`,
            target
          )
        );
      }

      // Unknown ASCII characters
      const unknownChars = new Set<string>();
      for (const line of room.grid) {
        for (const ch of line) {
          const isTile = Boolean(biome?.tileTypes?.[ch] && snapshot.tilesById[biome.tileTypes[ch]]) || Boolean(snapshot.tilesByChar[ch]);
          const isEnemy = ENEMY_ROLE_SET.has(ch) || Boolean(snapshot.charToEnemyType[ch]);
          if (!isTile && !isEnemy) {
            unknownChars.add(ch);
          }
        }
      }
      if (unknownChars.size > 0) {
        issues.push(
          makeIssue(
            counter,
            'warning',
            'grid',
            `${label} contains unmapped character(s): ${Array.from(unknownChars).map((c) => `'${c}'`).join(', ')}.`,
            target
          )
        );
      }
    }

    // Check map localRoomCoords linkage
    if (room.scope !== 'global' && room.mapId && snapshot.maps[room.mapId]) {
      const set = listedCoordsByMap.get(room.mapId);
      if (set && !set.has(room.coord)) {
        issues.push(
          makeIssue(
            counter,
            'warning',
            'reference',
            `${label} sets mapId '${room.mapId}' but is missing from localRoomCoords.`,
            target
          )
        );
      }
    }

    // Enemy spawn overrides
    validateEnemySpawnMap(counter, label, room.enemySpawnTypes, snapshot, target, issues);

    // Cache item references
    if (room.cache?.items) {
      for (const entry of room.cache.items) {
        if (!snapshot.itemsById[entry.itemId]) {
          issues.push(
            makeIssue(
              counter,
              'warning',
              'reference',
              `${label} cache references unknown itemId '${entry.itemId}'.`,
              target
            )
          );
        }
      }
    }

    // Cardinal routes integrity & reciprocity
    if (room.routes) {
      for (const [dirStr, route] of Object.entries(room.routes)) {
        if (!route) continue;
        const dir = dirStr as AetherCardinalDir;
        const targetRoom = snapshot.localRooms[route.targetKeyCoord];
        if (!targetRoom) {
          issues.push(
            makeIssue(
              counter,
              'error',
              'route',
              `${label} route ${dir} targets missing room '${route.targetKeyCoord}'.`,
              target
            )
          );
          continue;
        }
        const backDir = oppositeDir(dir);
        const reverse = targetRoom.routes?.[backDir];
        if (!reverse || reverse.targetKeyCoord !== room.coord) {
          issues.push(
            makeIssue(
              counter,
              'warning',
              'route',
              `${label} route ${dir} -> '${route.targetKeyCoord}' lacks reciprocal ${backDir} return route.`,
              target
            )
          );
        }
      }
    }

    // Mini-dungeon contract checks
    if (room.miniDungeonSpec) {
      const md = room.miniDungeonSpec;
      if (!md.bossClearFlag?.trim()) {
        issues.push(
          makeIssue(counter, 'error', 'dungeon', `${label} miniDungeonSpec is missing bossClearFlag.`, target)
        );
      }
      if (md.entryRoomCoord && !snapshot.localRooms[md.entryRoomCoord]) {
        issues.push(
          makeIssue(
            counter,
            'error',
            'dungeon',
            `${label} miniDungeonSpec entryRoomCoord '${md.entryRoomCoord}' does not exist.`,
            target
          )
        );
      }
      for (const mc of md.roomCoords ?? []) {
        if (!snapshot.localRooms[mc]) {
          issues.push(
            makeIssue(
              counter,
              'error',
              'dungeon',
              `${label} miniDungeonSpec lists unknown room '${mc}'.`,
              target
            )
          );
        }
      }
    }

    // Chunk footprint tracking
    if (room.chunkPlacement) {
      const { startCx, startCy, chunksW, chunksH } = room.chunkPlacement;
      for (let dy = 0; dy < chunksH; dy++) {
        for (let dx = 0; dx < chunksW; dx++) {
          const ck = `${startCx + dx},${startCy + dy}`;
          const list = chunkOwners.get(ck) ?? [];
          list.push({ label: room.coord, target });
          chunkOwners.set(ck, list);
        }
      }
    }
  }

  // 3. Check Map-level spawn overrides, corridor chunks & dungeon specs
  for (const mapDef of Object.values(snapshot.maps)) {
    const mapTarget: EditorSelection = { kind: 'map', id: mapDef.id };
    validateEnemySpawnMap(counter, `Map ${mapDef.id}`, mapDef.enemySpawnTypes, snapshot, mapTarget, issues);

    for (const slot of mapDef.globalRoomSlots) {
      validateEnemySpawnMap(
        counter,
        `Slot ${slot.coord} (${mapDef.id})`,
        slot.enemySpawnTypes,
        snapshot,
        mapTarget,
        issues
      );
      if (slot.chunkPlacement) {
        const { startCx, startCy, chunksW, chunksH } = slot.chunkPlacement;
        for (let dy = 0; dy < chunksH; dy++) {
          for (let dx = 0; dx < chunksW; dx++) {
            const ck = `${startCx + dx},${startCy + dy}`;
            const list = chunkOwners.get(ck) ?? [];
            list.push({ label: `slot:${slot.coord}`, target: mapTarget });
            chunkOwners.set(ck, list);
          }
        }
      }
    }

    if (mapDef.corridorChunks) {
      for (const corr of mapDef.corridorChunks) {
        const ck = `${corr.cx},${corr.cy}`;
        const list = chunkOwners.get(ck) ?? [];
        list.push({
          label: `corridor:${corr.title}`,
          target: { kind: 'corridor', id: `${mapDef.id}|${ck}` },
        });
        chunkOwners.set(ck, list);
      }
    }

    if (mapDef.dungeonSpec) {
      const ds = mapDef.dungeonSpec;
      if (!snapshot.localRooms[ds.surfaceRoomCoord]) {
        issues.push(
          makeIssue(
            counter,
            'warning',
            'dungeon',
            `Dungeon '${ds.name}' surfaceRoomCoord '${ds.surfaceRoomCoord}' not found.`,
            mapTarget
          )
        );
      }
      for (const fl of ds.floors) {
        for (const cell of fl.rooms) {
          if (!snapshot.localRooms[cell.coord]) {
            issues.push(
              makeIssue(
                counter,
                'error',
                'dungeon',
                `Dungeon '${ds.name}' floor ${fl.floor} cell '${cell.cellLabel}' references missing room '${cell.coord}'.`,
                mapTarget
              )
            );
          }
          if (cell.ascendTargetCoord && !snapshot.localRooms[cell.ascendTargetCoord]) {
            issues.push(
              makeIssue(
                counter,
                'error',
                'dungeon',
                `Dungeon '${ds.name}' cell '${cell.coord}' ascendTargetCoord '${cell.ascendTargetCoord}' missing.`,
                mapTarget
              )
            );
          }
          if (cell.descendTargetCoord && !snapshot.localRooms[cell.descendTargetCoord]) {
            issues.push(
              makeIssue(
                counter,
                'error',
                'dungeon',
                `Dungeon '${ds.name}' cell '${cell.coord}' descendTargetCoord '${cell.descendTargetCoord}' missing.`,
                mapTarget
              )
            );
          }
        }
      }
    }
  }

  // Area & Biome spawn overrides
  for (const area of Object.values(snapshot.areas)) {
    validateEnemySpawnMap(
      counter,
      `Area ${area.id}`,
      area.enemySpawnTypes,
      snapshot,
      { kind: 'area', id: area.id },
      issues
    );
  }
  for (const biome of Object.values(snapshot.biomes)) {
    validateEnemySpawnMap(
      counter,
      `Biome ${biome.id}`,
      biome.enemySpawnTypes,
      snapshot,
      { kind: 'biome', id: biome.id },
      issues
    );
  }

  // Report overlapping chunks
  for (const [ck, owners] of chunkOwners.entries()) {
    if (owners.length > 1) {
      issues.push(
        makeIssue(
          counter,
          'error',
          'chunk',
          `Chunk (${ck}) overlap between: ${owners.map((o) => o.label).join(', ')}.`,
          owners[0].target
        )
      );
    }
  }

  return issues;
}
