/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Layers,
  Map as MapIcon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { RoomDefinition } from '../../cartridges/orion/types';
import { isEntityModified } from '../draftStore';
import type { DraftOverlay, EditorSelection, WorldSnapshot } from '../types';
import { getRoomByKey, roomKeyFor } from '../worldSnapshot';

interface WorldExplorerProps {
  snapshot: WorldSnapshot;
  draft: DraftOverlay;
  selection: EditorSelection;
  onSelect: (sel: EditorSelection) => void;
  onCreateRoom: (room: RoomDefinition) => void;
  onDuplicateRoom: (sourceKey: string, newCoord: string, newId: string) => void;
  onDeleteRoom: (roomKey: string) => void;
}

type ScopeFilter = 'all' | 'local' | 'global' | 'modified';

export function WorldExplorer({
  snapshot,
  draft,
  selection,
  onSelect,
  onCreateRoom,
  onDuplicateRoom,
  onDeleteRoom,
}: WorldExplorerProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ScopeFilter>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    region_belldor_outskirts: true,
    m00_the_bog: true,
    map_bog_drop_zone: true,
    section_biomes: false,
    section_global_rooms: false,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [newCoord, setNewCoord] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newMapId, setNewMapId] = useState('map_bog_drop_zone');
  const [newCols, setNewCols] = useState(16);
  const [newRows, setNewRows] = useState(12);
  const [formError, setFormError] = useState('');

  const [cloneSourceKey, setCloneSourceKey] = useState<string | null>(null);
  const [cloneCoord, setCloneCoord] = useState('');
  const [cloneError, setCloneError] = useState('');

  const q = search.trim().toLowerCase();

  const toggle = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const mapIds = useMemo(
    () => Object.keys(snapshot.maps).sort((a, b) => a.localeCompare(b)),
    [snapshot.maps]
  );

  const roomMatches = (room: RoomDefinition): boolean => {
    const key = roomKeyFor(room);
    if (filter === 'local' && room.scope === 'global') return false;
    if (filter === 'global' && room.scope !== 'global') return false;
    if (filter === 'modified' && !isEntityModified(draft, 'room', key)) return false;
    if (!q) return true;
    return (
      room.coord.toLowerCase().includes(q) ||
      (room.id ?? '').toLowerCase().includes(q) ||
      room.title.toLowerCase().includes(q) ||
      room.bannerTitle.toLowerCase().includes(q)
    );
  };

  const regionsList = useMemo(
    () => Object.values(snapshot.regions).sort((a, b) => a.name.localeCompare(b.name)),
    [snapshot.regions]
  );

  const orphanLocalRooms = useMemo(() => {
    const claimed = new Set<string>();
    for (const m of Object.values(snapshot.maps)) {
      for (const c of m.localRoomCoords) claimed.add(c);
    }
    return Object.values(snapshot.localRooms)
      .filter((r) => !claimed.has(r.coord))
      .filter(roomMatches)
      .sort((a, b) => a.coord.localeCompare(b.coord));
  }, [snapshot.maps, snapshot.localRooms, q, filter, draft]);

  const globalRooms = useMemo(
    () =>
      Object.values(snapshot.globalRooms)
        .filter(roomMatches)
        .sort((a, b) => (a.id || a.coord).localeCompare(b.id || b.coord)),
    [snapshot.globalRooms, q, filter, draft]
  );

  const biomesList = useMemo(
    () =>
      Object.values(snapshot.biomes)
        .filter((b) => {
          if (filter === 'modified' && !isEntityModified(draft, 'biome', b.id)) return false;
          if (!q) return true;
          return b.id.toLowerCase().includes(q) || b.name.toLowerCase().includes(q);
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [snapshot.biomes, q, filter, draft]
  );

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const coord = newCoord.trim();
    const title = newTitle.trim();
    if (!coord) {
      setFormError('Coordinate is required.');
      return;
    }
    if (snapshot.localRooms[coord]) {
      setFormError(`Room coord '${coord}' already exists.`);
      return;
    }
    const mapDef = snapshot.maps[newMapId];
    const areaDef = mapDef ? snapshot.areas[mapDef.areaId] : undefined;
    const cols = Math.max(4, Math.min(80, Math.floor(newCols) || 16));
    const rows = Math.max(4, Math.min(60, Math.floor(newRows) || 12));
    const wallRow = '#'.repeat(cols);
    const midRow = `#${'.'.repeat(Math.max(0, cols - 2))}#`;
    const grid = Array.from({ length: rows }, (_, r) =>
      r === 0 || r === rows - 1 ? wallRow : midRow
    );
    const slug = coord.replace(/-/g, 'neg').replace(/[^A-Za-z0-9]/g, '_');

    const room: RoomDefinition = {
      id: `room_${slug}`,
      scope: 'local',
      nodeType: 'key',
      coord,
      mapId: mapDef?.id,
      areaId: mapDef?.areaId ?? areaDef?.id ?? 'm00_the_bog',
      regionId: areaDef?.regionId ?? 'region_belldor_outskirts',
      biomeId: mapDef?.biomeId ?? areaDef?.biomeId ?? 'belldor_bog',
      title: title || `New Room ${coord}`,
      bannerTitle: (title || `NEW ROOM ${coord}`).toUpperCase(),
      cols,
      rows,
      grid,
    };

    onCreateRoom(room);
    setCreateOpen(false);
    setNewCoord('');
    setNewTitle('');
    setFormError('');
  };

  const handleSubmitClone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneSourceKey) return;
    const coord = cloneCoord.trim();
    if (!coord) {
      setCloneError('New coordinate is required.');
      return;
    }
    if (snapshot.localRooms[coord]) {
      setCloneError(`Room coord '${coord}' already exists.`);
      return;
    }
    const slug = coord.replace(/-/g, 'neg').replace(/[^A-Za-z0-9]/g, '_');
    onDuplicateRoom(cloneSourceKey, coord, `room_${slug}`);
    setCloneSourceKey(null);
    setCloneCoord('');
    setCloneError('');
  };

  const totalLocal = Object.keys(snapshot.localRooms).length;

  return (
    <aside className="w-[264px] shrink-0 bg-[#111820] border-r border-[#1e293b] flex flex-col min-h-0 select-none">
      {/* Header & Search */}
      <div className="p-3 border-b border-[#1e293b] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-[#e6edf3] tracking-wide truncate">
              World Explorer
            </h2>
            <p className="text-[11px] text-[#8b99aa] tabular-nums">
              {totalLocal} local · {Object.keys(snapshot.globalRooms).length} global
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateOpen((v) => !v);
              setCloneSourceKey(null);
              setFormError('');
            }}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] text-[#e6edf3] rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Create new local room"
          >
            <Plus className="w-3.5 h-3.5 text-[#d99b26]" />
            New Room
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8b99aa] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search coord, id, title..."
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#0b1117] border border-[#1e293b] rounded text-[#e6edf3] placeholder-[#64748b] focus:border-[#d99b26] transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8b99aa] hover:text-[#e6edf3] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#0b1117] border border-[#1e293b] rounded">
          {(['all', 'local', 'global', 'modified'] as ScopeFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`py-1 text-[10px] font-medium capitalize rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-[#16202c] text-[#e6edf3]'
                  : 'text-[#8b99aa] hover:text-[#e6edf3]'
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {/* Inline New Room Form */}
      {createOpen && (
        <form onSubmit={handleSubmitCreate} className="p-3 bg-[#16202c] border-b border-[#1e293b] space-y-2 shrink-0 max-h-[50%] overflow-y-auto overscroll-contain">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#e6edf3]">Create Room</span>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="text-[#8b99aa] hover:text-[#e6edf3] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={newCoord}
            onChange={(e) => setNewCoord(e.target.value)}
            placeholder="Coord (e.g. 2,3 or bog_crypt_a)"
            className="w-full px-2 py-1 text-xs font-mono-tabular bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
          />
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Room title"
            className="w-full px-2 py-1 text-xs bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
          />
          <select
            value={newMapId}
            onChange={(e) => setNewMapId(e.target.value)}
            className="w-full px-2 py-1 text-xs bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
          >
            {mapIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px] text-[#8b99aa] flex items-center gap-1.5">
              Cols
              <input
                type="number"
                min={4}
                max={80}
                value={newCols}
                onChange={(e) => setNewCols(Number(e.target.value))}
                className="w-full px-1.5 py-1 text-xs font-mono-tabular bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
              />
            </label>
            <label className="text-[10px] text-[#8b99aa] flex items-center gap-1.5">
              Rows
              <input
                type="number"
                min={4}
                max={60}
                value={newRows}
                onChange={(e) => setNewRows(Number(e.target.value))}
                className="w-full px-1.5 py-1 text-xs font-mono-tabular bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
              />
            </label>
          </div>
          {formError && <p className="text-[11px] text-[#f87171]">{formError}</p>}
          <div className="flex items-center justify-end gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-2.5 py-1 text-[11px] text-[#8b99aa] hover:text-[#e6edf3] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 text-[11px] font-semibold bg-[#d99b26] hover:bg-[#e6a932] text-[#0b1117] rounded cursor-pointer"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Inline Clone Room Form */}
      {cloneSourceKey && (
        <form onSubmit={handleSubmitClone} className="p-3 bg-[#16202c] border-b border-[#1e293b] space-y-2 shrink-0 max-h-[45%] overflow-y-auto overscroll-contain">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#e6edf3] truncate">
              Duplicate {getRoomByKey(snapshot, cloneSourceKey)?.coord}
            </span>
            <button
              type="button"
              onClick={() => setCloneSourceKey(null)}
              className="text-[#8b99aa] hover:text-[#e6edf3] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={cloneCoord}
            onChange={(e) => setCloneCoord(e.target.value)}
            placeholder="New unique coord"
            className="w-full px-2 py-1 text-xs font-mono-tabular bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
          />
          {cloneError && <p className="text-[11px] text-[#f87171]">{cloneError}</p>}
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCloneSourceKey(null)}
              className="px-2.5 py-1 text-[11px] text-[#8b99aa] hover:text-[#e6edf3] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 text-[11px] font-semibold bg-[#d99b26] hover:bg-[#e6a932] text-[#0b1117] rounded cursor-pointer"
            >
              Duplicate
            </button>
          </div>
        </form>
      )}

      {/* Hierarchy Tree */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-2 px-1.5 space-y-1">
        {regionsList.map((region) => {
          const rAreaIds = [...region.localAreaIds, ...region.globalAreaIds];
          const areas = rAreaIds
            .map((id) => snapshot.areas[id])
            .filter(Boolean);
          const rExpanded = Boolean(expanded[region.id]) || Boolean(q) || filter === 'modified';

          // Filter check when searching or modified filter active
          const matchingAreas = areas.filter((area) => {
            if (!q && filter === 'all') return true;
            if (isEntityModified(draft, 'area', area.id) && filter === 'modified') return true;
            const mIds = [...area.localMapIds, ...area.globalMapIds];
            return mIds.some((mid) => {
              const m = snapshot.maps[mid];
              if (!m) return false;
              if (filter === 'modified' && isEntityModified(draft, 'map', m.id)) return true;
              if (q && (m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))) return true;
              return m.localRoomCoords.some((c) => {
                const rm = snapshot.localRooms[c];
                return rm ? roomMatches(rm) : false;
              });
            });
          });

          if (matchingAreas.length === 0 && (q || filter !== 'all')) {
            if (!(filter === 'modified' && isEntityModified(draft, 'region', region.id))) {
              return null;
            }
          }

          const isRegionSel = selection.kind === 'region' && selection.id === region.id;
          return (
            <div key={region.id}>
              <div
                className={`flex items-center gap-1 px-1.5 py-1.5 rounded text-xs cursor-pointer transition-colors ${
                  isRegionSel ? 'bg-[#1d2a3a] text-[#e6edf3]' : 'text-[#cbd5e1] hover:bg-[#16202c]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggle(region.id)}
                  className="text-[#8b99aa] hover:text-[#e6edf3] p-0.5 cursor-pointer"
                  aria-label="Toggle region"
                >
                  {rExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => onSelect({ kind: 'region', id: region.id })}
                  className="flex-1 text-left truncate font-semibold cursor-pointer"
                >
                  {region.name}
                  {isEntityModified(draft, 'region', region.id) && (
                    <span className="ml-1.5 text-[10px] text-[#d99b26]">*</span>
                  )}
                </button>
              </div>

              {rExpanded && (
                <div className="pl-3 space-y-0.5">
                  {matchingAreas.map((area) => {
                    const aExpanded = Boolean(expanded[area.id]) || Boolean(q) || filter === 'modified';
                    const isAreaSel = selection.kind === 'area' && selection.id === area.id;
                    const maps = [...area.localMapIds, ...area.globalMapIds]
                      .map((id) => snapshot.maps[id])
                      .filter(Boolean);

                    return (
                      <div key={area.id}>
                        <div
                          className={`flex items-center gap-1 px-1.5 py-1 rounded text-xs cursor-pointer transition-colors ${
                            isAreaSel ? 'bg-[#1d2a3a] text-[#e6edf3]' : 'text-[#b5c2d1] hover:bg-[#16202c]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggle(area.id)}
                            className="text-[#8b99aa] hover:text-[#e6edf3] p-0.5 cursor-pointer"
                            aria-label="Toggle area"
                          >
                            {aExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelect({ kind: 'area', id: area.id })}
                            className="flex-1 text-left truncate font-medium cursor-pointer"
                          >
                            {area.name}
                            {isEntityModified(draft, 'area', area.id) && (
                              <span className="ml-1.5 text-[10px] text-[#d99b26]">*</span>
                            )}
                          </button>
                        </div>

                        {aExpanded && (
                          <div className="pl-3 space-y-0.5">
                            {maps.map((mapDef) => {
                              const mExpanded = Boolean(expanded[mapDef.id]) || Boolean(q) || filter === 'modified';
                              const isMapSel = selection.kind === 'map' && selection.id === mapDef.id;
                              const rooms = mapDef.localRoomCoords
                                .map((c) => snapshot.localRooms[c])
                                .filter((rm): rm is RoomDefinition => Boolean(rm))
                                .filter(roomMatches);

                              if (
                                (q || filter !== 'all') &&
                                rooms.length === 0 &&
                                !(filter === 'modified' && isEntityModified(draft, 'map', mapDef.id)) &&
                                !(q && (mapDef.id.toLowerCase().includes(q) || mapDef.name.toLowerCase().includes(q)))
                              ) {
                                return null;
                              }

                              return (
                                <div key={mapDef.id}>
                                  <div
                                    className={`flex items-center gap-1 px-1.5 py-1 rounded text-[11px] cursor-pointer transition-colors ${
                                      isMapSel ? 'bg-[#1d2a3a] text-[#e6edf3]' : 'text-[#9aa9bc] hover:bg-[#16202c]'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => toggle(mapDef.id)}
                                      className="text-[#8b99aa] hover:text-[#e6edf3] p-0.5 cursor-pointer"
                                      aria-label="Toggle map"
                                    >
                                      {mExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                    </button>
                                    <MapIcon className="w-3 h-3 text-[#64748b] shrink-0" />
                                    <button
                                      type="button"
                                      onClick={() => onSelect({ kind: 'map', id: mapDef.id })}
                                      className="flex-1 text-left truncate cursor-pointer"
                                      title={mapDef.name}
                                    >
                                      {mapDef.id}
                                      {isEntityModified(draft, 'map', mapDef.id) && (
                                        <span className="ml-1 text-[#d99b26]">*</span>
                                      )}
                                    </button>
                                    <span className="text-[10px] text-[#64748b] tabular-nums pr-1">
                                      {rooms.length}
                                    </span>
                                  </div>

                                  {mExpanded && (
                                    <div className="pl-5 space-y-0.5">
                                      {rooms.map((rm) => {
                                        const rKey = roomKeyFor(rm);
                                        const isSel = selection.kind === 'room' && selection.id === rKey;
                                        const isMod = isEntityModified(draft, 'room', rKey);
                                        return (
                                          <div
                                            key={rKey}
                                            className={`group flex items-center gap-1.5 px-2 py-1 rounded text-[11px] transition-colors ${
                                              isSel
                                                ? 'bg-[#1d2a3a] text-[#e6edf3]'
                                                : 'text-[#9aa9bc] hover:bg-[#16202c] hover:text-[#e6edf3]'
                                            }`}
                                          >
                                            <button
                                              type="button"
                                              onClick={() => onSelect({ kind: 'room', id: rKey })}
                                              className="flex-1 min-w-0 text-left flex items-center gap-1.5 cursor-pointer"
                                            >
                                              <span
                                                className={`font-mono-tabular text-[10px] shrink-0 ${
                                                  isSel ? 'text-[#d99b26]' : 'text-[#8b99aa]'
                                                }`}
                                              >
                                                {rm.coord}
                                              </span>
                                              <span className="truncate">{rm.title}</span>
                                              {isMod && (
                                                <span className="text-[#d99b26] font-mono-tabular shrink-0">*</span>
                                              )}
                                            </button>
                                            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setCloneSourceKey(rKey);
                                                  setCloneCoord(`${rm.coord}_copy`);
                                                  setCloneError('');
                                                  setCreateOpen(false);
                                                }}
                                                className="p-0.5 text-[#8b99aa] hover:text-[#e6edf3] cursor-pointer"
                                                title="Duplicate room"
                                              >
                                                <Copy className="w-3 h-3" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => onDeleteRoom(rKey)}
                                                className="p-0.5 text-[#8b99aa] hover:text-[#f87171] cursor-pointer"
                                                title="Delete room"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Unlinked local rooms */}
        {orphanLocalRooms.length > 0 && (
          <div className="pt-2 border-t border-[#1e293b]">
            <div className="px-2 py-1 text-[10px] font-semibold text-[#d97706]">
              Unlinked Local Rooms · {orphanLocalRooms.length}
            </div>
            <div className="pl-2 space-y-0.5">
              {orphanLocalRooms.map((rm) => {
                const rKey = roomKeyFor(rm);
                const isSel = selection.kind === 'room' && selection.id === rKey;
                return (
                  <button
                    key={rKey}
                    type="button"
                    onClick={() => onSelect({ kind: 'room', id: rKey })}
                    className={`w-full text-left flex items-center gap-1.5 px-2 py-1 rounded text-[11px] cursor-pointer ${
                      isSel ? 'bg-[#1d2a3a] text-[#e6edf3]' : 'text-[#9aa9bc] hover:bg-[#16202c]'
                    }`}
                  >
                    <span className="font-mono-tabular text-[10px] text-[#d97706]">{rm.coord}</span>
                    <span className="truncate">{rm.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Global Templates */}
        {globalRooms.length > 0 && (
          <div className="pt-2 border-t border-[#1e293b]">
            <button
              type="button"
              onClick={() => toggle('section_global_rooms')}
              className="w-full flex items-center gap-1.5 px-1.5 py-1 text-xs font-medium text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
            >
              {expanded.section_global_rooms || q ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <span>Global Room Templates</span>
              <span className="ml-auto text-[10px] text-[#64748b] tabular-nums">{globalRooms.length}</span>
            </button>
            {(expanded.section_global_rooms || q) && (
              <div className="pl-4 space-y-0.5">
                {globalRooms.map((rm) => {
                  const rKey = roomKeyFor(rm);
                  const isSel = selection.kind === 'room' && selection.id === rKey;
                  return (
                    <button
                      key={rKey}
                      type="button"
                      onClick={() => onSelect({ kind: 'room', id: rKey })}
                      className={`w-full text-left flex items-center gap-1.5 px-2 py-1 rounded text-[11px] cursor-pointer ${
                        isSel ? 'bg-[#1d2a3a] text-[#e6edf3]' : 'text-[#9aa9bc] hover:bg-[#16202c]'
                      }`}
                    >
                      <span className="truncate">{rm.id || rm.coord}</span>
                      {isEntityModified(draft, 'room', rKey) && (
                        <span className="text-[#d99b26] font-mono-tabular">*</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Biomes */}
        {biomesList.length > 0 && (
          <div className="pt-2 border-t border-[#1e293b]">
            <button
              type="button"
              onClick={() => toggle('section_biomes')}
              className="w-full flex items-center gap-1.5 px-1.5 py-1 text-xs font-medium text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
            >
              {expanded.section_biomes || q ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <Layers className="w-3 h-3 text-[#64748b]" />
              <span>Biomes</span>
              <span className="ml-auto text-[10px] text-[#64748b] tabular-nums">{biomesList.length}</span>
            </button>
            {(expanded.section_biomes || q) && (
              <div className="pl-4 space-y-0.5">
                {biomesList.map((b) => {
                  const isSel = selection.kind === 'biome' && selection.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onSelect({ kind: 'biome', id: b.id })}
                      className={`w-full text-left flex items-center gap-1.5 px-2 py-1 rounded text-[11px] cursor-pointer ${
                        isSel ? 'bg-[#1d2a3a] text-[#e6edf3]' : 'text-[#9aa9bc] hover:bg-[#16202c]'
                      }`}
                    >
                      <span className="truncate">{b.name}</span>
                      {isEntityModified(draft, 'biome', b.id) && (
                        <span className="text-[#d99b26] font-mono-tabular">*</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
