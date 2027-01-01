/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Compass,
  Database,
  FileEdit,
  Hand,
  Link2,
  Maximize2,
  Minus,
  Move,
  Palette,
  Plus,
  RotateCcw,
  Search,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import { ORION_BUILD_LABEL } from '../cartridges/orion/constants';
import type { AetherCardinalDir } from '../cartridges/orion/types';
import { AsciiWorldCanvas } from './AsciiWorldCanvas';
import {
  emptyDraftState,
  emptyGlyphOverrides,
  loadWorldDrafts,
  persistWorldDrafts,
  routeOverrideKey,
  type AttachedInstanceRecord,
  type GlyphLibraryEntry,
  type WorldDraftState,
} from './draftStore';
import { GameDataModal } from './GameDataModal';
import { GlyphLibraryEditor } from './GlyphLibraryEditor';
import type { PanState } from './hooks/usePanZoomGestures';
import { isBuiltInGlyph } from './palette';
import { ReplaceRoomPicker, type PickerSelectionResult } from './ReplaceRoomPicker';
import { RoomTextEditor, type RouteControlItem } from './RoomTextEditor';
import {
  composeDungeonsLayer,
  composeOverworldLayer,
  composeProceduralLayer,
  getBaselineGridForKey,
  getBaselineWorldData,
  getEffectiveGridForKey,
  getEffectiveRouteTotal,
  getRoomTitleForKey,
  type PlacedRoomRect,
  type WorldLayerId,
} from './worldComposer';

const MIN_ZOOM = 0.8;
const MAX_ZOOM = 36;

const OPPOSITE_DIR: Record<AetherCardinalDir, AetherCardinalDir> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

const CARDINAL_ORDER: AetherCardinalDir[] = ['N', 'E', 'S', 'W'];

function computeFitCamera(
  rect: { x: number; y: number; w: number; h: number },
  vw: number,
  vh: number,
  padding = 24
): { pan: PanState; zoom: number } {
  if (vw <= 0 || vh <= 0 || rect.w <= 0 || rect.h <= 0) {
    return { pan: { x: 20, y: 20 }, zoom: 2 };
  }
  const zx = (vw - padding * 2) / rect.w;
  const zy = (vh - padding * 2) / rect.h;
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(Math.min(zx, zy) * 100) / 100));
  const pan = {
    x: Math.round((vw - rect.w * zoom) / 2 - rect.x * zoom),
    y: Math.round((vh - rect.h * zoom) / 2 - rect.y * zoom),
  };
  return { pan, zoom };
}

function gridDims(grid: string[]): { w: number; h: number } {
  const h = Math.max(1, grid.length);
  const w = Math.max(1, ...grid.map((l) => l.length));
  return { w, h };
}

interface SelectedTarget {
  key: string;
  coord: string;
}

export function WorldMapApp() {
  const [drafts, setDrafts] = useState<WorldDraftState>(() => loadWorldDrafts());
  const [activeLayer, setActiveLayer] = useState<WorldLayerId>('overworld');
  const [interactionMode, setInteractionMode] = useState<'pan' | 'move'>('pan');
  const [selectedTarget, setSelectedTarget] = useState<SelectedTarget | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [glyphLibraryOpen, setGlyphLibraryOpen] = useState(false);
  const [gameDataOpen, setGameDataOpen] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState('');
  const [mapPickerMode, setMapPickerMode] = useState<'adjacent' | 'instance' | null>(null);
  const [undoRemoved, setUndoRemoved] = useState<{ key: string; title: string } | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [panByLayer, setPanByLayer] = useState<Record<WorldLayerId, PanState>>({
    overworld: { x: 0, y: 0 },
    dungeons: { x: 0, y: 0 },
    procedural: { x: 0, y: 0 },
  });
  const [zoomByLayer, setZoomByLayer] = useState<Record<WorldLayerId, number>>({
    overworld: 3,
    dungeons: 4,
    procedural: 5,
  });
  const initializedLayersRef = useRef<Record<WorldLayerId, boolean>>({
    overworld: false,
    dungeons: false,
    procedural: false,
  });

  const baseline = useMemo(() => getBaselineWorldData(), []);
  const overworldLayer = useMemo(() => composeOverworldLayer(drafts), [drafts]);
  const dungeonsLayer = useMemo(() => composeDungeonsLayer(drafts), [drafts]);
  const proceduralLayer = useMemo(() => composeProceduralLayer(drafts), [drafts]);
  const layer =
    activeLayer === 'overworld'
      ? overworldLayer
      : activeLayer === 'dungeons'
        ? dungeonsLayer
        : proceduralLayer;

  const pan = panByLayer[activeLayer];
  const zoom = zoomByLayer[activeLayer];

  const setPan: React.Dispatch<React.SetStateAction<PanState>> = useCallback(
    (updater) => {
      setPanByLayer((prev) => ({
        ...prev,
        [activeLayer]: typeof updater === 'function' ? updater(prev[activeLayer]) : updater,
      }));
    },
    [activeLayer]
  );

  const setZoom: React.Dispatch<React.SetStateAction<number>> = useCallback(
    (updater) => {
      setZoomByLayer((prev) => ({
        ...prev,
        [activeLayer]: typeof updater === 'function' ? updater(prev[activeLayer]) : updater,
      }));
    },
    [activeLayer]
  );

  const handleViewportSize = useCallback((w: number, h: number) => {
    setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
  }, []);

  // Frame each layer cleanly on first mount / switch
  useEffect(() => {
    if (viewport.w <= 0 || viewport.h <= 0) return;
    if (initializedLayersRef.current[activeLayer]) return;
    initializedLayersRef.current[activeLayer] = true;
    const fitted = computeFitCamera(layer.focusRect, viewport.w, viewport.h, 28);
    setPanByLayer((prev) => ({ ...prev, [activeLayer]: fitted.pan }));
    setZoomByLayer((prev) => ({ ...prev, [activeLayer]: fitted.zoom }));
  }, [activeLayer, layer.focusRect, viewport.w, viewport.h]);

  const selectedRoom: PlacedRoomRect | null = useMemo(() => {
    if (!selectedTarget) return null;
    return (
      layer.rooms.find(
        (r) => r.key === selectedTarget.key && r.coord === selectedTarget.coord
      ) ??
      layer.rooms.find((r) => r.key === selectedTarget.key) ??
      null
    );
  }, [layer.rooms, selectedTarget]);

  const selectedRoomRoutes: RouteControlItem[] = useMemo(() => {
    if (!selectedRoom) return [];
    const roomDef = baseline.roomsByCoord[selectedRoom.key];
    if (!roomDef?.routes) return [];
    const items: RouteControlItem[] = [];
    for (const dir of CARDINAL_ORDER) {
      const route = roomDef.routes[dir];
      if (!route?.targetKeyCoord) continue;
      items.push({
        dir,
        targetCoord: route.targetKeyCoord,
        targetTitle: getRoomTitleForKey(route.targetKeyCoord, drafts),
        routeTotal: getEffectiveRouteTotal(selectedRoom.key, dir, drafts),
      });
    }
    return items;
  }, [selectedRoom, baseline.roomsByCoord, drafts]);

  const updateDrafts = useCallback((updater: (prev: WorldDraftState) => WorldDraftState) => {
    setDrafts((prev) => {
      const next = updater(prev);
      persistWorldDrafts(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleSwitchLayer = (next: WorldLayerId) => {
    setMenuOpen(false);
    if (next === activeLayer) return;
    setActiveLayer(next);
    setSelectedTarget(null);
    setEditorOpen(false);
    setJumpOpen(false);
    setMapPickerMode(null);
    if (next === 'procedural') setInteractionMode('pan');
  };

  const handleFitWorld = () => {
    const fitted = computeFitCamera(
      { x: 0, y: 0, w: layer.width, h: layer.height },
      viewport.w,
      viewport.h,
      24
    );
    setPanByLayer((prev) => ({ ...prev, [activeLayer]: fitted.pan }));
    setZoomByLayer((prev) => ({ ...prev, [activeLayer]: fitted.zoom }));
  };

  const handleStepZoom = (factor: number) => {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom * factor * 100) / 100));
    if (nextZoom === zoom || viewport.w <= 0 || viewport.h <= 0) return;
    const cx = viewport.w / 2;
    const cy = viewport.h / 2;
    const wx = (cx - pan.x) / zoom;
    const wy = (cy - pan.y) / zoom;
    setZoom(nextZoom);
    setPan({ x: cx - wx * nextZoom, y: cy - wy * nextZoom });
  };

  const handleJumpToRoom = (room: PlacedRoomRect) => {
    const fitted = computeFitCamera(
      { x: room.x, y: room.y, w: room.w, h: room.h },
      viewport.w,
      viewport.h,
      Math.min(viewport.w, viewport.h) * 0.14
    );
    const targetZoom = Math.max(9, Math.min(18, fitted.zoom));
    const cx = room.x + room.w / 2;
    const cy = room.y + room.h / 2;
    setPanByLayer((prev) => ({
      ...prev,
      [activeLayer]: {
        x: Math.round(viewport.w / 2 - cx * targetZoom),
        y: Math.round(viewport.h / 2 - cy * targetZoom),
      },
    }));
    setZoomByLayer((prev) => ({ ...prev, [activeLayer]: targetZoom }));
    setSelectedTarget({ key: room.key, coord: room.coord });
    setJumpOpen(false);
    setJumpQuery('');
  };

  const handleApplyDraft = (roomKey: string, lines: string[]) => {
    updateDrafts((prev) => ({
      ...prev,
      rooms: { ...prev.rooms, [roomKey]: lines },
    }));
  };

  const handleRevertDraft = (roomKey: string) => {
    updateDrafts((prev) => {
      if (!(roomKey in prev.rooms)) return prev;
      const nextRooms = { ...prev.rooms };
      delete nextRooms[roomKey];
      return { ...prev, rooms: nextRooms };
    });
  };

  const handleReplaceGrid = (roomKey: string, lines: string[]) => {
    updateDrafts((prev) => ({
      ...prev,
      rooms: { ...prev.rooms, [roomKey]: lines },
    }));
  };

  const handleRemoveRoom = (roomKey: string) => {
    const title = getRoomTitleForKey(roomKey, drafts);
    updateDrafts((prev) => ({
      ...prev,
      removed: { ...prev.removed, [roomKey]: true },
    }));
    setEditorOpen(false);
    setSelectedTarget(null);
    setUndoRemoved({ key: roomKey, title });
  };

  const handleRestoreRoom = (roomKey: string) => {
    updateDrafts((prev) => {
      if (!(roomKey in prev.removed)) return prev;
      const nextRemoved = { ...prev.removed };
      delete nextRemoved[roomKey];
      return { ...prev, removed: nextRemoved };
    });
    if (undoRemoved?.key === roomKey) {
      setUndoRemoved(null);
    }
  };

  const handleChangeRouteTotal = (coord: string, dir: AetherCardinalDir, nextCount: number) => {
    const clamped = Math.max(0, Math.min(8, Math.round(nextCount)));
    updateDrafts((prev) => {
      const nextTotals = { ...prev.routeTotals, [routeOverrideKey(coord, dir)]: clamped };
      const targetCoord = baseline.roomsByCoord[coord]?.routes?.[dir]?.targetKeyCoord;
      const opp = OPPOSITE_DIR[dir];
      if (
        targetCoord &&
        baseline.roomsByCoord[targetCoord]?.routes?.[opp]?.targetKeyCoord === coord
      ) {
        nextTotals[routeOverrideKey(targetCoord, opp)] = clamped;
      }
      return { ...prev, routeTotals: nextTotals };
    });
  };

  const handleAddAdjacentRoom = (parent: PlacedRoomRect, result: PickerSelectionResult) => {
    if (parent.layer === 'procedural') return;
    const { w, h } = gridDims(result.grid);
    const px = parent.rawX - layer.originX;
    const py = parent.rawY - layer.originY;
    let x = px;
    let y = py;
    if (result.side === 'N') {
      x = px + Math.floor((parent.rawW - w) / 2);
      y = py - h;
    } else if (result.side === 'S') {
      x = px + Math.floor((parent.rawW - w) / 2);
      y = py + parent.rawH;
    } else if (result.side === 'W') {
      x = px - w;
      y = py + Math.floor((parent.rawH - h) / 2);
    } else {
      x = px + parent.rawW;
      y = py + Math.floor((parent.rawH - h) / 2);
    }

    const newKey = `custom:${Date.now()}`;
    const targetLayer = parent.layer === 'dungeons' ? 'dungeons' : 'overworld';
    updateDrafts((prev) => ({
      ...prev,
      customRooms: {
        ...prev.customRooms,
        [newKey]: {
          key: newKey,
          title: result.title,
          regionLabel: `Adjacent to ${parent.title} (${result.side})`,
          layer: targetLayer,
          x: Math.round(x),
          y: Math.round(y),
          grid: result.grid,
        },
      },
    }));
    setSelectedTarget({ key: newKey, coord: 'custom' });
    setMapPickerMode(null);
  };

  const handleAttachInstance = (parent: PlacedRoomRect, result: PickerSelectionResult) => {
    const instId = `inst_${Date.now()}`;
    const record: AttachedInstanceRecord = {
      id: instId,
      parentKey: parent.key,
      targetKey: result.key,
      title: result.title,
      kind: result.kind ?? 'instance',
      side: result.side,
      triggerChar: result.triggerChar ?? '@',
    };
    updateDrafts((prev) => ({
      ...prev,
      attachedInstances: {
        ...prev.attachedInstances,
        [parent.key]: [...(prev.attachedInstances[parent.key] ?? []), record],
      },
    }));
    setSelectedTarget({ key: result.key, coord: `inst:${instId}` });
    setMapPickerMode(null);
  };

  const handleDetachInstance = (parentKey: string, instanceId: string) => {
    updateDrafts((prev) => {
      const existing = prev.attachedInstances[parentKey];
      if (!existing) return prev;
      const nextList = existing.filter((i) => i.id !== instanceId);
      const nextMap = { ...prev.attachedInstances };
      if (nextList.length === 0) {
        delete nextMap[parentKey];
      } else {
        nextMap[parentKey] = nextList;
      }
      return { ...prev, attachedInstances: nextMap };
    });
    setEditorOpen(false);
    setSelectedTarget(null);
  };

  const handleMoveRoom = (room: PlacedRoomRect, nextLogicalX: number, nextLogicalY: number) => {
    if (room.isInstance && room.parentKey && room.instanceId) {
      const dx = nextLogicalX - (room.x - layer.originX);
      const dy = nextLogicalY - (room.y - layer.originY);
      updateDrafts((prev) => {
        const list = prev.attachedInstances[room.parentKey!];
        if (!list) return prev;
        return {
          ...prev,
          attachedInstances: {
            ...prev.attachedInstances,
            [room.parentKey!]: list.map((item) =>
              item.id === room.instanceId
                ? { ...item, offsetX: (item.offsetX ?? 0) + dx, offsetY: (item.offsetY ?? 0) + dy }
                : item
            ),
          },
        };
      });
      return;
    }

    updateDrafts((prev) => ({
      ...prev,
      roomPositions: {
        ...prev.roomPositions,
        [room.key]: { x: Math.round(nextLogicalX), y: Math.round(nextLogicalY) },
      },
    }));
  };

  const handleResetPosition = (roomKey: string) => {
    updateDrafts((prev) => {
      if (!(roomKey in prev.roomPositions)) return prev;
      const nextPos = { ...prev.roomPositions };
      delete nextPos[roomKey];
      return { ...prev, roomPositions: nextPos };
    });
  };

  const handleSaveGlyph = (entry: GlyphLibraryEntry) => {
    updateDrafts((prev) => {
      const nextRemoved = { ...prev.glyphs.removed };
      delete nextRemoved[entry.char];
      return {
        ...prev,
        glyphs: {
          entries: { ...prev.glyphs.entries, [entry.char]: entry },
          removed: nextRemoved,
        },
      };
    });
  };

  const handleRemoveGlyph = (char: string) => {
    updateDrafts((prev) => {
      const nextEntries = { ...prev.glyphs.entries };
      const nextRemoved = { ...prev.glyphs.removed };
      delete nextEntries[char];
      if (isBuiltInGlyph(char)) {
        nextRemoved[char] = true;
      }
      return {
        ...prev,
        glyphs: { entries: nextEntries, removed: nextRemoved },
      };
    });
  };

  const handleRestoreGlyph = (char: string) => {
    updateDrafts((prev) => {
      if (!(char in prev.glyphs.removed)) return prev;
      const nextRemoved = { ...prev.glyphs.removed };
      delete nextRemoved[char];
      return {
        ...prev,
        glyphs: { ...prev.glyphs, removed: nextRemoved },
      };
    });
  };

  const handleResetGlyph = (char: string) => {
    updateDrafts((prev) => {
      const nextEntries = { ...prev.glyphs.entries };
      const nextRemoved = { ...prev.glyphs.removed };
      delete nextEntries[char];
      delete nextRemoved[char];
      return {
        ...prev,
        glyphs: { entries: nextEntries, removed: nextRemoved },
      };
    });
  };

  const handleResetGlyphLibrary = () => {
    updateDrafts((prev) => ({
      ...prev,
      glyphs: emptyGlyphOverrides(),
    }));
  };

  const handleReplaceAllDrafts = (next: WorldDraftState) => {
    setDrafts(next);
    persistWorldDrafts(next);
    setUndoRemoved(null);
  };

  const handleClearAllDrafts = () => {
    const empty = emptyDraftState();
    setDrafts(empty);
    persistWorldDrafts(empty);
    setUndoRemoved(null);
    setEditorOpen(false);
    setSelectedTarget(null);
  };

  const filteredRooms = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    const sorted = [...layer.rooms].sort((a, b) => a.title.localeCompare(b.title));
    if (!q) return sorted;
    return sorted.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.coord.toLowerCase().includes(q) ||
        r.regionLabel.toLowerCase().includes(q)
    );
  }, [layer.rooms, jumpQuery]);

  const removedKeys = useMemo(() => Object.keys(drafts.removed), [drafts.removed]);
  const totalAttachedCount = useMemo(
    () => Object.values(drafts.attachedInstances).reduce((sum, list) => sum + list.length, 0),
    [drafts.attachedInstances]
  );
  const glyphEditsCount =
    Object.keys(drafts.glyphs.entries).length + Object.keys(drafts.glyphs.removed).length;
  const totalEditsCount =
    Object.keys(drafts.rooms).length +
    removedKeys.length +
    Object.keys(drafts.routeTotals).length +
    Object.keys(drafts.customRooms).length +
    Object.keys(drafts.roomPositions).length +
    totalAttachedCount +
    glyphEditsCount;

  const layerTabs: Array<{ id: WorldLayerId; label: string }> = [
    { id: 'overworld', label: 'Overworld' },
    { id: 'dungeons', label: 'Dungeons' },
    { id: 'procedural', label: 'Procedural' },
  ];
  const activeLayerLabel = layerTabs.find((t) => t.id === activeLayer)?.label ?? 'Overworld';

  const effectiveInitialGrid = selectedRoom
    ? getEffectiveGridForKey(selectedRoom.key, drafts)
    : [];
  const effectiveBaselineGrid = selectedRoom
    ? drafts.customRooms[selectedRoom.key]?.grid ?? getBaselineGridForKey(selectedRoom.key)
    : [];

  return (
    <div className="flex flex-col w-screen h-[100dvh] bg-[#0b1117] text-[#e6edf3] overflow-hidden">
      {/* Compact single-row top bar with collapsible Orion menu widget */}
      <header className="flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 h-12 lg:h-11 bg-[#111923] border-b border-[#1e293b] shrink-0 z-20">
        <div className="relative shrink-0" ref={menuContainerRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className={`min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-md border text-sm font-semibold tracking-tight transition-colors whitespace-nowrap ${
              menuOpen
                ? 'border-[#d99b26]/70 bg-[#172130] text-[#e6edf3]'
                : 'border-[#1e293b] bg-[#0b1117] text-[#e6edf3] hover:border-[#d99b26]/60'
            }`}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <span className="hidden md:inline">Orion World Editor</span>
            <span className="md:hidden">Orion</span>
            <span className="text-xs font-medium text-[#8b9bb0]">· {activeLayerLabel}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#d99b26] transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <nav
              className="absolute left-0 top-[calc(100%+6px)] w-52 rounded-lg border border-[#1e293b] bg-[#111923] shadow-2xl py-1.5 z-40"
              role="menu"
              aria-label="Workspace views"
            >
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">
                Map Layers
              </div>
              {layerTabs.map((tab) => {
                const isActive = activeLayer === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleSwitchLayer(tab.id)}
                    className={`w-full px-3 py-2 flex items-center justify-between text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[#d99b26]/15 text-[#f3cf82]'
                        : 'text-[#cbd5e1] hover:bg-[#1a2533] hover:text-[#e6edf3]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {isActive && <Check className="w-3.5 h-3.5 text-[#d99b26]" />}
                  </button>
                );
              })}

              <div className="my-1.5 border-t border-[#1e293b]" />

              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">
                Tools
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setGlyphLibraryOpen(true);
                }}
                className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-[#cbd5e1] hover:bg-[#1a2533] hover:text-[#e6edf3] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Palette className="w-3.5 h-3.5 text-[#d99b26]" />
                  Glyph Library
                </span>
                {glyphEditsCount > 0 && (
                  <span className="text-[10px] font-semibold text-[#d99b26] tabular-nums">
                    {glyphEditsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setGameDataOpen(true);
                }}
                className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-[#cbd5e1] hover:bg-[#1a2533] hover:text-[#e6edf3] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Database className="w-3.5 h-3.5 text-[#38bdf8]" />
                  Game Data
                </span>
                {totalEditsCount > 0 && (
                  <span className="text-[10px] font-semibold text-[#38bdf8] tabular-nums">
                    {totalEditsCount}
                  </span>
                )}
              </button>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeLayer !== 'procedural' && (
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#0b1117] border border-[#1e293b]"
              role="group"
              aria-label="Canvas interaction mode"
            >
              <button
                type="button"
                onClick={() => setInteractionMode('pan')}
                className={`min-h-[30px] px-2 inline-flex items-center gap-1 rounded text-xs font-medium transition-colors ${
                  interactionMode === 'pan'
                    ? 'bg-[#1e293b] text-[#e6edf3]'
                    : 'text-[#8b9bb0] hover:text-[#e6edf3]'
                }`}
                title="Pan & inspect map"
              >
                <Hand className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Pan</span>
              </button>
              <button
                type="button"
                onClick={() => setInteractionMode('move')}
                className={`min-h-[30px] px-2 inline-flex items-center gap-1 rounded text-xs font-medium transition-colors ${
                  interactionMode === 'move'
                    ? 'bg-[#d99b26] text-[#0b1117]'
                    : 'text-[#8b9bb0] hover:text-[#e6edf3]'
                }`}
                title="Drag rooms or attached instances to reposition them"
              >
                <Move className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Move</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setJumpOpen((v) => !v)}
            className="min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#0b1117] text-xs font-medium text-[#e6edf3] hover:border-[#d99b26]/70 transition-colors whitespace-nowrap shrink-0"
            aria-expanded={jumpOpen}
          >
            <Compass className="w-3.5 h-3.5 text-[#d99b26]" />
            <span className="hidden sm:inline">Rooms</span>
            {removedKeys.length > 0 && (
              <span className="px-1.5 rounded-sm bg-[#3d1519] text-[#f87171] text-[10px] font-semibold tabular-nums">
                {removedKeys.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main full-viewport ASCII canvas */}
      <main className="relative flex-1 min-h-0 flex flex-col">
        <AsciiWorldCanvas
          layer={layer}
          pan={pan}
          zoom={zoom}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          selectedRoomKey={selectedRoom?.key ?? null}
          selectedRoomCoord={selectedRoom?.coord ?? null}
          interactionMode={activeLayer === 'procedural' ? 'pan' : interactionMode}
          glyphOverrides={drafts.glyphs}
          setPan={setPan}
          setZoom={setZoom}
          onSelectRoom={(room) =>
            setSelectedTarget(room ? { key: room.key, coord: room.coord } : null)
          }
          onMoveRoom={handleMoveRoom}
          onViewportSize={handleViewportSize}
        />

        {/* Subtle mode banner when Move tool is active */}
        {interactionMode === 'move' && activeLayer !== 'procedural' && (
          <div className="fixed top-14 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-md border border-[#d99b26]/60 bg-[#111923]/92 text-[11px] font-medium text-[#f3cf82] shadow-lg pointer-events-none whitespace-nowrap">
            Drag any room or instance to move · snaps to nearby edges
          </div>
        )}

        {/* Jump-to-Room popover (with Removed / Restore section) */}
        {jumpOpen && (
          <div className="fixed inset-x-3 top-14 sm:left-auto sm:right-4 sm:w-80 z-30 flex flex-col max-h-[68dvh] rounded-lg border border-[#1e293b] bg-[#111923] shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-[#1e293b]">
              <Search className="w-4 h-4 text-[#8b9bb0] shrink-0" />
              <input
                type="text"
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
                placeholder="Jump to room or coord…"
                className="flex-1 min-w-0 bg-transparent text-sm text-[#e6edf3] placeholder-[#64748b] focus:outline-none"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setJumpOpen(false)}
                className="p-1 text-[#8b9bb0] hover:text-[#e6edf3]"
                aria-label="Close room list"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1e293b]/60">
              {removedKeys.length > 0 && !jumpQuery.trim() && (
                <div className="bg-[#0d141d]">
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#f87171]">
                    Removed ({removedKeys.length})
                  </div>
                  <div className="divide-y divide-[#1e293b]/50">
                    {removedKeys.map((key) => (
                      <div
                        key={`removed:${key}`}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#cbd5e1] truncate">
                            {getRoomTitleForKey(key, drafts)}
                          </div>
                          <div className="text-[11px] text-[#64748b] tabular-nums truncate">
                            {key}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreRoom(key)}
                          className="min-h-[28px] px-2 inline-flex items-center gap-1 rounded border border-[#1e293b] bg-[#141e2b] text-[11px] font-medium text-[#e6edf3] hover:border-[#d99b26] hover:text-[#d99b26] transition-colors shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {filteredRooms.map((r) => (
                <button
                  key={`${r.key}:${r.coord}`}
                  type="button"
                  onClick={() => handleJumpToRoom(r)}
                  className="w-full px-3 py-2.5 text-left hover:bg-[#1a2533] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#e6edf3] truncate">{r.title}</span>
                    {r.isInstance ? (
                      <span className="text-[11px] text-[#c4b5fd] shrink-0">Instance</span>
                    ) : r.isCustom ? (
                      <span className="text-[11px] text-[#4ade80] shrink-0">Custom</span>
                    ) : r.isModified ? (
                      <span className="text-[11px] text-[#d99b26] shrink-0">Edited</span>
                    ) : r.isGenerated ? (
                      <span className="text-[11px] text-[#38bdf8] shrink-0">Generated</span>
                    ) : r.isMoved ? (
                      <span className="text-[11px] text-[#f3cf82] shrink-0">Moved</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#8b9bb0] tabular-nums truncate">
                    {r.coord} · {r.regionLabel} · {r.rawW}×{r.rawH}
                  </div>
                </button>
              ))}
              {filteredRooms.length === 0 && (
                <p className="px-3 py-6 text-center text-xs text-[#8b9bb0]">No matching rooms.</p>
              )}
            </div>
            <div className="px-3 py-1.5 border-t border-[#1e293b] bg-[#0d141d] flex items-center justify-between text-[11px] text-[#64748b] tabular-nums">
              <span>
                {layer.rooms.length} rooms · {ORION_BUILD_LABEL}
              </span>
              {totalEditsCount > 0 && (
                <span className="text-[#d99b26]">{totalEditsCount} edits</span>
              )}
            </div>
          </div>
        )}

        {/* Slim floating zoom bar */}
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 p-1 rounded-lg border border-[#1e293b] bg-[#111923]/92 backdrop-blur-sm shadow-lg transition-transform duration-150 ${
            selectedRoom || undoRemoved ? 'bottom-[82px] sm:bottom-[72px]' : 'bottom-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleStepZoom(0.75)}
            className="min-h-[38px] min-w-[38px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center rounded text-[#e6edf3] hover:bg-[#1e293b] transition-colors"
            aria-label="Zoom out"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="w-12 text-center text-xs font-medium text-[#cbd5e1] tabular-nums select-none">
            {zoom.toFixed(1)}px
          </span>
          <button
            type="button"
            onClick={() => handleStepZoom(1.33)}
            className="min-h-[38px] min-w-[38px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center rounded text-[#e6edf3] hover:bg-[#1e293b] transition-colors"
            aria-label="Zoom in"
          >
            <Plus className="w-4 h-4" />
          </button>
          <div className="w-px h-5 bg-[#1e293b] mx-0.5" />
          <button
            type="button"
            onClick={handleFitWorld}
            className="min-h-[38px] lg:min-h-[32px] px-2.5 inline-flex items-center gap-1 rounded text-xs font-medium text-[#cbd5e1] hover:bg-[#1e293b] hover:text-[#e6edf3] transition-colors whitespace-nowrap"
            aria-label="Fit full world"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Fit</span>
          </button>
        </div>

        {/* Soft-remove Undo toast bar */}
        {undoRemoved && !selectedRoom && (
          <div className="fixed inset-x-3 bottom-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:min-w-[340px] sm:max-w-[90vw] z-20 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-[#1e293b] bg-[#111923]/95 backdrop-blur-sm shadow-xl">
            <span className="text-xs text-[#cbd5e1] truncate">
              Removed <span className="font-semibold text-[#e6edf3]">{undoRemoved.title}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleRestoreRoom(undoRemoved.key)}
                className="min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-md bg-[#d99b26] text-[#0b1117] text-xs font-semibold hover:bg-[#e5aa3b] transition-colors whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={() => setUndoRemoved(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1e293b] transition-colors"
                aria-label="Dismiss undo notice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Tap-to-inspect room label & quick layout actions */}
        {selectedRoom && (
          <div className="fixed inset-x-3 bottom-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:min-w-[460px] sm:max-w-[95vw] z-20 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-[#1e293b] bg-[#111923]/95 backdrop-blur-sm shadow-xl">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#e6edf3] truncate">
                {selectedRoom.title}
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#8b9bb0] tabular-nums">
                <span>{selectedRoom.coord}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {selectedRoom.rawW}×{selectedRoom.rawH}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{selectedRoom.regionLabel}</span>
                {selectedRoom.isMoved && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#f3cf82]">Moved</span>
                  </>
                )}
                {selectedRoom.isModified && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#d99b26]">Modified</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedRoom.layer !== 'procedural' && !selectedRoom.isInstance && (
                <>
                  <button
                    type="button"
                    onClick={() => setMapPickerMode('adjacent')}
                    className="min-h-[38px] lg:min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#4ade80] hover:border-[#4ade80]/60 transition-colors whitespace-nowrap"
                    title="Add adjacent room flush against this room"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Room</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapPickerMode('instance')}
                    className="min-h-[38px] lg:min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#c4b5fd] hover:border-[#a78bfa]/60 transition-colors whitespace-nowrap"
                    title="Attach an isolated instance or dungeon entrance"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Instance</span>
                  </button>
                </>
              )}

              {selectedRoom.isMoved && (
                <button
                  type="button"
                  onClick={() => handleResetPosition(selectedRoom.key)}
                  className="min-h-[38px] lg:min-h-[34px] px-2 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#cbd5e1] hover:border-[#d99b26]/60 transition-colors whitespace-nowrap"
                  title="Reset dragged position"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}

              {selectedRoom.isInstance && selectedRoom.parentKey && selectedRoom.instanceId && (
                <button
                  type="button"
                  onClick={() =>
                    handleDetachInstance(selectedRoom.parentKey!, selectedRoom.instanceId!)
                  }
                  className="min-h-[38px] lg:min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#f87171] hover:border-[#f87171]/60 transition-colors whitespace-nowrap"
                  title="Detach instance"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Detach</span>
                </button>
              )}

              {selectedRoom.editable && (
                <button
                  type="button"
                  onClick={() => setEditorOpen(true)}
                  className="min-h-[38px] lg:min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-md bg-[#d99b26] text-[#0b1117] text-xs font-semibold hover:bg-[#e5aa3b] transition-colors whitespace-nowrap"
                >
                  <FileEdit className="w-3.5 h-3.5" />
                  <span>Edit ASCII</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTarget(null)}
                className="min-h-[38px] min-w-[38px] lg:min-h-[34px] lg:min-w-[34px] flex items-center justify-center rounded-md text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1e293b] transition-colors"
                aria-label="Dismiss room label"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Map-level Add Adjacent Room / Attach Instance picker */}
      {mapPickerMode && selectedRoom && (
        <ReplaceRoomPicker
          mode={mapPickerMode}
          roomTitle={selectedRoom.title}
          drafts={drafts}
          onSelect={(result) => {
            if (mapPickerMode === 'adjacent') {
              handleAddAdjacentRoom(selectedRoom, result);
            } else {
              handleAttachInstance(selectedRoom, result);
            }
          }}
          onClose={() => setMapPickerMode(null)}
        />
      )}

      {/* Room-level monospace text editor drawer with aligned Border ASCII, Seam Preview, route steppers, replace, adjacent room, instance & remove */}
      {editorOpen && selectedRoom && selectedRoom.editable && (
        <RoomTextEditor
          layer={layer}
          room={selectedRoom}
          drafts={drafts}
          initialGrid={effectiveInitialGrid}
          baselineGrid={effectiveBaselineGrid}
          isModified={Boolean(drafts.rooms[selectedRoom.key])}
          routes={selectedRoomRoutes}
          onApply={handleApplyDraft}
          onRevert={handleRevertDraft}
          onChangeRouteTotal={handleChangeRouteTotal}
          onReplaceGrid={handleReplaceGrid}
          onRemoveRoom={selectedRoom.removable ? handleRemoveRoom : undefined}
          onDetachInstance={handleDetachInstance}
          onResetPosition={handleResetPosition}
          onAddAdjacentRoom={handleAddAdjacentRoom}
          onAttachInstance={handleAttachInstance}
          onOpenGlyphLibrary={() => setGlyphLibraryOpen(true)}
          shortcutsDisabled={glyphLibraryOpen || gameDataOpen}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {/* ASCII Glyph Library editor modal */}
      {glyphLibraryOpen && (
        <GlyphLibraryEditor
          glyphs={drafts.glyphs}
          onSaveGlyph={handleSaveGlyph}
          onRemoveGlyph={handleRemoveGlyph}
          onRestoreGlyph={handleRestoreGlyph}
          onResetGlyph={handleResetGlyph}
          onResetLibrary={handleResetGlyphLibrary}
          onClose={() => setGlyphLibraryOpen(false)}
        />
      )}

      {/* Game Data manager modal (import from repo, import local, export download) */}
      {gameDataOpen && (
        <GameDataModal
          drafts={drafts}
          onReplaceDrafts={handleReplaceAllDrafts}
          onClearAllDrafts={handleClearAllDrafts}
          onClose={() => setGameDataOpen(false)}
        />
      )}
    </div>
  );
}
