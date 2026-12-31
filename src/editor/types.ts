/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  AreaWikiDefinition,
  BiomeDefinition,
  EnemyWikiDefinition,
  ItemWikiDefinition,
  MapDefinition,
  RegionDefinition,
  RoomDefinition,
  SetPathCorridorSpec,
  TileDefinition,
  UniverseWorldDefinition,
  VolumetricStairPrefabId,
} from '../cartridges/orion/types';
import type { VolumetricStairPrefabSpec } from '../cartridges/orion/database/world/global/volumetricStairPrefabs';

export type EditorView = 'grid' | 'topology' | 'audit' | 'export';

export type TopologyMode = 'routes' | 'chunks' | 'dungeons';

export type GridTool =
  | 'brush'
  | 'rect'
  | 'line'
  | 'fill'
  | 'eraser'
  | 'eyedropper'
  | 'select'
  | 'prefab';

export type SelectionKind = 'room' | 'map' | 'area' | 'region' | 'biome' | 'corridor';

export interface EditorSelection {
  kind: SelectionKind;
  /**
   * - `room`: roomKey (`coord` for local, `global:<id>` for global)
   * - `map`: mapId
   * - `area`: areaId
   * - `region`: regionId
   * - `biome`: biomeId
   * - `corridor`: `${mapId}|${cx},${cy}`
   */
  id: string;
}

export interface OverlayFlags {
  showRulers: boolean;
  showGrid: boolean;
  showCollision: boolean;
  showDoors: boolean;
  showSpawnOrder: boolean;
}

export interface CellCoord {
  col: number;
  row: number;
}

export interface GridSelectionRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface GridClipboard {
  width: number;
  height: number;
  rows: string[];
}

export interface DraftOverlay {
  version: number;
  updatedAt: string;
  /** Keyed by roomKey (`coord` for local rooms, `global:<id>` for global rooms). `null` indicates deleted. */
  rooms: Record<string, RoomDefinition | null>;
  maps: Record<string, MapDefinition | null>;
  areas: Record<string, AreaWikiDefinition | null>;
  regions: Record<string, RegionDefinition | null>;
  biomes: Record<string, BiomeDefinition | null>;
}

export interface WorldSnapshot {
  universeCatalog: UniverseWorldDefinition[];
  regions: Record<string, RegionDefinition>;
  areas: Record<string, AreaWikiDefinition>;
  maps: Record<string, MapDefinition>;
  /** Local rooms keyed by `coord` */
  localRooms: Record<string, RoomDefinition>;
  /** Global rooms keyed by `id || coord` */
  globalRooms: Record<string, RoomDefinition>;
  biomes: Record<string, BiomeDefinition>;
  tilesByChar: Record<string, TileDefinition>;
  tilesById: Record<string, TileDefinition>;
  enemiesByType: Record<string, EnemyWikiDefinition>;
  charToEnemyType: Record<string, string>;
  itemsById: Record<string, ItemWikiDefinition>;
  stairPrefabs: Record<VolumetricStairPrefabId, VolumetricStairPrefabSpec>;
}

export interface DiffEntry {
  kind: 'room' | 'map' | 'area' | 'region' | 'biome';
  key: string;
  label: string;
  status: 'added' | 'modified' | 'deleted';
}

export type AuditSeverity = 'error' | 'warning';

export type AuditCategory =
  | 'reference'
  | 'duplicate'
  | 'grid'
  | 'route'
  | 'chunk'
  | 'spawn'
  | 'dungeon';

export interface AuditIssue {
  id: string;
  severity: AuditSeverity;
  category: AuditCategory;
  message: string;
  target?: EditorSelection;
}

export interface EditorUiPrefs {
  routeNodePositions: Record<string, { x: number; y: number }>;
  explorerCollapsed: boolean;
  inspectorCollapsed: boolean;
}

export type CorridorSelectionPayload = {
  mapId: string;
  index: number;
  spec: SetPathCorridorSpec;
};

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export type ResizeAnchor =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'center'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right';
