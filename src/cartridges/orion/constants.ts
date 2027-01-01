/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export {
  ALL_DUNGEON_MAP_SPECS,
  BOG_SUNKEN_CRYPT_DUNGEON_ROOM_COORDS,
  getDungeonMapSpec,
  getDungeonRoomCoords,
  getUnifiedBogRoomAtChunk,
  getUnifiedBogRoomPlacement,
  isBogSunkenCryptDungeonRoom,
  KEY_NODE_ROUTES,
  parseBogDungeonRoomCoord,
  SET_PATH_CORRIDOR_BY_CHUNK,
  SET_PATH_CORRIDOR_CHUNKS,
  SET_PATH_SPINE_COORDS,
  SET_PATH_SPINE_SET,
  SUNKEN_BOG_EXPANSE_ROOM_ID,
  UNIFIED_BOG_ROOM_BY_COORD,
  UNIFIED_BOG_ROOM_PLACEMENTS,
} from './database/world/overworld/topology';
export type {
  KeyNodeRouteDescriptor,
  RoomChunkPlacementSpec,
  SetPathCorridorSpec,
  UnifiedBogRoomPlacement,
} from './database/world/overworld/topology';

/**
 * Canonical semantic version string reported by the Project Orion world data.
 */
export const ORION_BUILD_VERSION = '2.2.5';
export const ORION_BUILD_LABEL = `v${ORION_BUILD_VERSION}`;

export const CHUNK_COLS = 10;
export const CHUNK_ROWS = 9;
export const EXPANSE_CHUNKS_X = 62;
export const EXPANSE_CHUNKS_Y = 50;
export const EXPANSE_TOTAL_COLS = EXPANSE_CHUNKS_X * CHUNK_COLS;
export const EXPANSE_TOTAL_ROWS = EXPANSE_CHUNKS_Y * CHUNK_ROWS;
