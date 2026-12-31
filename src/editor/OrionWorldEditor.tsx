/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  AetherCardinalDir,
  AreaWikiDefinition,
  BiomeDefinition,
  MapDefinition,
  RegionDefinition,
  RoomDefinition,
  SetPathCorridorSpec,
  VolumetricStairPrefabId,
} from '../cartridges/orion/types';
import { runWorldAudit } from './auditEngine';
import { AsciiGridCanvas, type GridInteractionMode } from './components/AsciiGridCanvas';
import { ExportView } from './components/ExportView';
import { FloatingNavWidget, type NavActions, type NavMeta } from './components/FloatingNavWidget';
import { InspectorPanel } from './components/InspectorPanel';
import { PaletteDock } from './components/PaletteDock';
import { TopologyView } from './components/TopologyView';
import { WorldExplorer } from './components/WorldExplorer';
import { AuditView } from './components/AuditView';
import {
  computeDraftDiff,
  createEmptyDraft,
  isEntityModified,
  loadDraftFromStorage,
  loadUiPrefs,
  MAX_HISTORY_ENTRIES,
  oppositeDir,
  saveDraftToStorage,
  saveUiPrefs,
  validateDraftOverlay,
} from './draftStore';
import { getGridDimensions } from './gridOps';
import type {
  DiffEntry,
  DraftOverlay,
  EditorSelection,
  EditorUiPrefs,
  EditorView,
  GridTool,
  OverlayFlags,
  ToastNotice,
  TopologyMode,
} from './types';
import {
  getBaselineWorldSnapshot,
  getRoomByKey,
  mergeSnapshotWithDraft,
  roomKeyFor,
} from './worldSnapshot';

/**
 * Root studio shell for the standalone Orion World Editor utility application.
 */
export function OrionWorldEditor() {
  const baseline = useMemo(() => getBaselineWorldSnapshot(), []);

  const [draft, setDraft] = useState<DraftOverlay>(() => loadDraftFromStorage());
  const [past, setPast] = useState<DraftOverlay[]>([]);
  const [future, setFuture] = useState<DraftOverlay[]>([]);
  const [uiPrefs, setUiPrefs] = useState<EditorUiPrefs>(() => loadUiPrefs());

  const [activeView, setActiveView] = useState<EditorView>('grid');
  const [topologyMode, setTopologyMode] = useState<TopologyMode>('routes');
  const [selection, setSelection] = useState<EditorSelection>(() => ({
    kind: 'room',
    id: baseline.localRooms['-3,0']
      ? '-3,0'
      : Object.keys(baseline.localRooms)[0] ?? '',
  }));

  const [activeTool, setActiveTool] = useState<GridTool>('brush');
  const [activeChar, setActiveChar] = useState<string>('.');
  const [brushSize, setBrushSize] = useState<number>(1);
  const [selectedPrefabId, setSelectedPrefabId] = useState<VolumetricStairPrefabId>('ex1_diagonal');
  const [prefabMirrorX, setPrefabMirrorX] = useState<boolean>(false);

  const [overlays, setOverlays] = useState<OverlayFlags>({
    showRulers: true,
    showGrid: true,
    showCollision: false,
    showDoors: true,
    showSpawnOrder: true,
  });

  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
  );
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'explorer' | 'inspector'>('none');
  const [gridInteractionMode, setGridInteractionMode] = useState<GridInteractionMode>(() => {
    if (typeof window === 'undefined') return 'edit';
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const narrow = window.matchMedia('(max-width: 1023px)').matches;
    return coarse || narrow ? 'pan' : 'edit';
  });
  const [navMeta, setNavMeta] = useState<NavMeta>({ label: 'Grid' });
  const navActionsRef = useRef<NavActions>({
    reset: () => {},
  });
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches);
      if (!e.matches) setMobileDrawer('none');
    };
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (mobileDrawer === 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawer('none');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileDrawer]);

  const registerNav = useCallback((meta: NavMeta, actions: NavActions) => {
    navActionsRef.current = actions;
    setNavMeta((prev) => {
      if (
        prev.label === meta.label &&
        prev.zoom?.value === meta.zoom?.value &&
        prev.zoom?.min === meta.zoom?.min &&
        prev.zoom?.max === meta.zoom?.max &&
        prev.zoom?.unit === meta.zoom?.unit
      ) {
        return prev;
      }
      return meta;
    });
  }, []);

  const handleNavSetZoom = useCallback((next: number) => {
    navActionsRef.current.setZoom?.(next);
  }, []);

  const handleNavReset = useCallback(() => {
    navActionsRef.current.reset();
  }, []);

  const snapshot = useMemo(
    () => mergeSnapshotWithDraft(baseline, draft),
    [baseline, draft]
  );

  const diffEntries = useMemo(
    () => computeDraftDiff(baseline, draft),
    [baseline, draft]
  );

  const auditIssues = useMemo(() => runWorldAudit(snapshot), [snapshot]);

  const notify = useCallback((text: string, tone: ToastNotice['tone'] = 'info') => {
    setToast({ id: Date.now(), text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist draft overlay with short debounce
  useEffect(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveDraftToStorage(draft);
    }, 180);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [draft]);

  // Persist UI preferences
  useEffect(() => {
    saveUiPrefs(uiPrefs);
  }, [uiPrefs]);

  // History-aware draft mutation helper
  const commitDraft = useCallback((updater: (prev: DraftOverlay) => DraftOverlay) => {
    setDraft((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      const stamped: DraftOverlay = {
        ...next,
        updatedAt: new Date().toISOString(),
      };
      setPast((p) => {
        const appended = [...p, prev];
        return appended.length > MAX_HISTORY_ENTRIES
          ? appended.slice(appended.length - MAX_HISTORY_ENTRIES)
          : appended;
      });
      setFuture([]);
      return stamped;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setDraft((current) => {
        setFuture((f) => [current, ...f.slice(0, MAX_HISTORY_ENTRIES - 1)]);
        return previous;
      });
      return prevPast.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setDraft((current) => {
        setPast((p) => [...p.slice(-(MAX_HISTORY_ENTRIES - 1)), current]);
        return next;
      });
      return prevFuture.slice(1);
    });
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inField) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
      if (activeView !== 'grid') return;

      const k = e.key.toLowerCase();
      if (k === 'b') setActiveTool('brush');
      else if (k === 'l') setActiveTool('line');
      else if (k === 'r') setActiveTool('rect');
      else if (k === 'f') setActiveTool('fill');
      else if (k === 'e') setActiveTool('eraser');
      else if (k === 'i') setActiveTool('eyedropper');
      else if (k === 's') setActiveTool('select');
      else if (k === 'p') setActiveTool('prefab');
      else if (e.key === '[') setBrushSize((s) => Math.max(1, s - 1));
      else if (e.key === ']') setBrushSize((s) => Math.min(5, s + 1));
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, handleUndo, handleRedo]);

  // ─── Entity Mutations ──────────────────────────────────────────────────────

  const handleUpdateRoom = useCallback(
    (roomKey: string, patch: Partial<RoomDefinition>) => {
      commitDraft((prev) => {
        const current = getRoomByKey(mergeSnapshotWithDraft(baseline, prev), roomKey);
        if (!current) return prev;
        const nextRoom: RoomDefinition = { ...current, ...patch };
        return {
          ...prev,
          rooms: { ...prev.rooms, [roomKey]: nextRoom },
        };
      });
    },
    [baseline, commitDraft]
  );

  const handleCommitGrid = useCallback(
    (nextGrid: string[]) => {
      if (selection.kind !== 'room') return;
      const { cols, rows } = getGridDimensions(nextGrid);
      handleUpdateRoom(selection.id, { grid: nextGrid, cols, rows });
    },
    [selection, handleUpdateRoom]
  );

  const handleCreateRoom = useCallback(
    (room: RoomDefinition) => {
      const rKey = roomKeyFor(room);
      commitDraft((prev) => {
        const snap = mergeSnapshotWithDraft(baseline, prev);
        const nextMaps = { ...prev.maps };
        if (room.mapId && snap.maps[room.mapId]) {
          const mapDef = snap.maps[room.mapId];
          if (!mapDef.localRoomCoords.includes(room.coord)) {
            nextMaps[room.mapId] = {
              ...mapDef,
              localRoomCoords: [...mapDef.localRoomCoords, room.coord],
            };
          }
        }
        return {
          ...prev,
          rooms: { ...prev.rooms, [rKey]: room },
          maps: nextMaps,
        };
      });
      setSelection({ kind: 'room', id: rKey });
      setActiveView('grid');
      notify(`Created room ${room.coord}`, 'success');
    },
    [baseline, commitDraft, notify]
  );

  const handleDuplicateRoom = useCallback(
    (sourceKey: string, newCoord: string, newId: string) => {
      const src = getRoomByKey(snapshot, sourceKey);
      if (!src) return;
      const copy: RoomDefinition = {
        ...JSON.parse(JSON.stringify(src)),
        id: newId,
        scope: 'local',
        coord: newCoord,
        title: `${src.title} (Copy)`,
        routes: undefined,
        chunkPlacement: undefined,
      };
      handleCreateRoom(copy);
    },
    [snapshot, handleCreateRoom]
  );

  const handleDeleteRoom = useCallback(
    (roomKey: string) => {
      const room = getRoomByKey(snapshot, roomKey);
      if (!room) return;
      commitDraft((prev) => {
        const snap = mergeSnapshotWithDraft(baseline, prev);
        const nextMaps = { ...prev.maps };
        if (room.scope !== 'global' && room.mapId && snap.maps[room.mapId]) {
          const mapDef = snap.maps[room.mapId];
          if (mapDef.localRoomCoords.includes(room.coord)) {
            nextMaps[room.mapId] = {
              ...mapDef,
              localRoomCoords: mapDef.localRoomCoords.filter((c) => c !== room.coord),
            };
          }
        }
        return {
          ...prev,
          rooms: { ...prev.rooms, [roomKey]: null },
          maps: nextMaps,
        };
      });
      if (selection.kind === 'room' && selection.id === roomKey) {
        const fallback = Object.keys(snapshot.localRooms).find((k) => k !== roomKey);
        if (fallback) setSelection({ kind: 'room', id: fallback });
      }
      notify(`Deleted room ${room.coord}`, 'warning');
    },
    [snapshot, baseline, commitDraft, selection, notify]
  );

  const handleUpdateRoute = useCallback(
    (
      roomCoord: string,
      dir: AetherCardinalDir,
      targetCoord: string | null,
      reciprocal: boolean
    ) => {
      commitDraft((prev) => {
        const snap = mergeSnapshotWithDraft(baseline, prev);
        const src = snap.localRooms[roomCoord];
        if (!src) return prev;

        const nextRooms = { ...prev.rooms };
        const srcRoutes = { ...(src.routes ?? {}) };
        if (!targetCoord) {
          delete srcRoutes[dir];
        } else {
          srcRoutes[dir] = {
            ...(srcRoutes[dir] ?? { targetKeyCoord: targetCoord, routeTotal: 0 }),
            targetKeyCoord: targetCoord,
          };
        }
        nextRooms[roomCoord] = {
          ...src,
          routes: Object.keys(srcRoutes).length > 0 ? srcRoutes : undefined,
        };

        if (reciprocal && targetCoord && snap.localRooms[targetCoord]) {
          const tgt = snap.localRooms[targetCoord];
          const backDir = oppositeDir(dir);
          const tgtRoutes = { ...(tgt.routes ?? {}) };
          tgtRoutes[backDir] = {
            ...(tgtRoutes[backDir] ?? { targetKeyCoord: roomCoord, routeTotal: 0 }),
            targetKeyCoord: roomCoord,
          };
          nextRooms[targetCoord] = { ...tgt, routes: tgtRoutes };
        }

        return { ...prev, rooms: nextRooms };
      });
    },
    [baseline, commitDraft]
  );

  const handleUpdateRoomChunk = useCallback(
    (roomCoord: string, patch: { startCx: number; startCy: number }) => {
      const rm = snapshot.localRooms[roomCoord];
      if (!rm?.chunkPlacement) return;
      handleUpdateRoom(roomCoord, {
        chunkPlacement: { ...rm.chunkPlacement, ...patch },
      });
    },
    [snapshot.localRooms, handleUpdateRoom]
  );

  const handleUpdateMap = useCallback(
    (mapId: string, patch: Partial<MapDefinition>) => {
      commitDraft((prev) => {
        const cur = mergeSnapshotWithDraft(baseline, prev).maps[mapId];
        if (!cur) return prev;
        return { ...prev, maps: { ...prev.maps, [mapId]: { ...cur, ...patch } } };
      });
    },
    [baseline, commitDraft]
  );

  const handleUpdateArea = useCallback(
    (areaId: string, patch: Partial<AreaWikiDefinition>) => {
      commitDraft((prev) => {
        const cur = mergeSnapshotWithDraft(baseline, prev).areas[areaId];
        if (!cur) return prev;
        return { ...prev, areas: { ...prev.areas, [areaId]: { ...cur, ...patch } } };
      });
    },
    [baseline, commitDraft]
  );

  const handleUpdateRegion = useCallback(
    (regionId: string, patch: Partial<RegionDefinition>) => {
      commitDraft((prev) => {
        const cur = mergeSnapshotWithDraft(baseline, prev).regions[regionId];
        if (!cur) return prev;
        return { ...prev, regions: { ...prev.regions, [regionId]: { ...cur, ...patch } } };
      });
    },
    [baseline, commitDraft]
  );

  const handleUpdateBiome = useCallback(
    (biomeId: string, patch: Partial<BiomeDefinition>) => {
      commitDraft((prev) => {
        const cur = mergeSnapshotWithDraft(baseline, prev).biomes[biomeId];
        if (!cur) return prev;
        return { ...prev, biomes: { ...prev.biomes, [biomeId]: { ...cur, ...patch } } };
      });
    },
    [baseline, commitDraft]
  );

  const handleAddCorridor = useCallback(
    (mapId: string, spec: SetPathCorridorSpec) => {
      commitDraft((prev) => {
        const mapDef = mergeSnapshotWithDraft(baseline, prev).maps[mapId];
        if (!mapDef) return prev;
        return {
          ...prev,
          maps: {
            ...prev.maps,
            [mapId]: {
              ...mapDef,
              corridorChunks: [...(mapDef.corridorChunks ?? []), spec],
            },
          },
        };
      });
      setSelection({ kind: 'corridor', id: `${mapId}|${spec.cx},${spec.cy}` });
      notify(`Added corridor chunk (${spec.cx},${spec.cy})`, 'success');
    },
    [baseline, commitDraft, notify]
  );

  const handleUpdateCorridor = useCallback(
    (mapId: string, cx: number, cy: number, spec: SetPathCorridorSpec) => {
      commitDraft((prev) => {
        const mapDef = mergeSnapshotWithDraft(baseline, prev).maps[mapId];
        if (!mapDef?.corridorChunks) return prev;
        return {
          ...prev,
          maps: {
            ...prev.maps,
            [mapId]: {
              ...mapDef,
              corridorChunks: mapDef.corridorChunks.map((c) =>
                c.cx === cx && c.cy === cy ? spec : c
              ),
            },
          },
        };
      });
    },
    [baseline, commitDraft]
  );

  const handleDeleteCorridor = useCallback(
    (mapId: string, cx: number, cy: number) => {
      commitDraft((prev) => {
        const mapDef = mergeSnapshotWithDraft(baseline, prev).maps[mapId];
        if (!mapDef?.corridorChunks) return prev;
        return {
          ...prev,
          maps: {
            ...prev.maps,
            [mapId]: {
              ...mapDef,
              corridorChunks: mapDef.corridorChunks.filter(
                (c) => !(c.cx === cx && c.cy === cy)
              ),
            },
          },
        };
      });
      setSelection({ kind: 'map', id: mapId });
      notify(`Removed corridor chunk (${cx},${cy})`, 'info');
    },
    [baseline, commitDraft, notify]
  );

  const handleResetEntity = useCallback(
    (kind: DiffEntry['kind'], key: string) => {
      commitDraft((prev) => {
        if (kind === 'room') {
          const rooms = { ...prev.rooms };
          delete rooms[key];
          return { ...prev, rooms };
        }
        if (kind === 'map') {
          const maps = { ...prev.maps };
          delete maps[key];
          return { ...prev, maps };
        }
        if (kind === 'area') {
          const areas = { ...prev.areas };
          delete areas[key];
          return { ...prev, areas };
        }
        if (kind === 'region') {
          const regions = { ...prev.regions };
          delete regions[key];
          return { ...prev, regions };
        }
        const biomes = { ...prev.biomes };
        delete biomes[key];
        return { ...prev, biomes };
      });
      notify('Reverted entry to baseline', 'info');
    },
    [commitDraft, notify]
  );

  const handleImportDraft = useCallback(
    (rawJson: string) => {
      try {
        const parsed = JSON.parse(rawJson);
        const res = validateDraftOverlay(parsed);
        if (res.error || !res.draft) {
          notify(res.error ?? 'Invalid JSON draft.', 'error');
          return;
        }
        commitDraft(() => res.draft!);
        notify('Imported draft backup', 'success');
      } catch {
        notify('Failed to parse JSON backup file.', 'error');
      }
    },
    [commitDraft, notify]
  );

  const handleResetAllDrafts = useCallback(() => {
    commitDraft(() => createEmptyDraft());
    notify('Reset all local drafts to baseline', 'info');
  }, [commitDraft, notify]);

  const handleSelectFromExplorer = useCallback((sel: EditorSelection) => {
    setSelection(sel);
    if (sel.kind === 'room') {
      setActiveView('grid');
    }
    if (isMobile) {
      setMobileDrawer('none');
    }
  }, [isMobile]);

  const handleJumpFromAudit = useCallback((target: EditorSelection) => {
    setSelection(target);
    if (target.kind === 'room') setActiveView('grid');
    else if (target.kind === 'corridor') {
      setTopologyMode('chunks');
      setActiveView('topology');
    }
  }, []);

  const activeRoom =
    selection.kind === 'room' ? getRoomByKey(snapshot, selection.id) : undefined;

  const fallbackRoom =
    activeRoom ??
    snapshot.localRooms['-3,0'] ??
    Object.values(snapshot.localRooms)[0];

  const errorIssueCount = useMemo(
    () => auditIssues.filter((i) => i.severity === 'error').length,
    [auditIssues]
  );

  return (
    <div className="w-full h-dvh min-h-[540px] flex flex-col bg-[#0b1117] text-[#e6edf3]">
      {/* Three-Zone Top Bar */}
      <header className="h-[52px] shrink-0 px-3 lg:px-5 border-b border-[#1e293b] bg-[#111820] flex items-center justify-between gap-4 lg:gap-8 overflow-x-auto">
        {/* Zone 1: Single text element wordmark */}
        <span className="text-[14px] lg:text-[15px] font-bold tracking-tight text-[#e6edf3] whitespace-nowrap shrink-0">
          Orion World Editor
        </span>

        {/* Zone 2: Clean single-line navigation tabs */}
        <nav className="flex items-center gap-4 lg:gap-6 text-xs lg:text-sm font-medium">
          {(
            [
              ['grid', 'Grid'],
              ['topology', 'Topology'],
              ['audit', errorIssueCount > 0 ? `Audit (${errorIssueCount})` : 'Audit'],
              ['export', diffEntries.length > 0 ? `Export (${diffEntries.length})` : 'Export'],
            ] as Array<[EditorView, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveView(id);
                setMobileDrawer('none');
              }}
              className={`h-[52px] border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === id
                  ? 'border-[#d99b26] text-[#e6edf3]'
                  : 'border-transparent text-[#8b99aa] hover:text-[#e6edf3]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveView('export');
              setMobileDrawer('none');
            }}
            className="px-3 lg:px-4 py-1.5 text-xs font-semibold bg-[#d99b26] hover:bg-[#e6a932] text-[#0b1117] rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            Export TS
          </button>
        </div>
      </header>

      {/* Thin Secondary Utility Strip (panel toggles + undo/redo) */}
      <div className="h-10 lg:h-9 shrink-0 px-2.5 lg:px-3 border-b border-[#1e293b] bg-[#0e141c] flex items-center justify-between gap-3 text-[11px] text-[#8b99aa] overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {isMobile ? (
            activeView !== 'export' && (
              <button
                type="button"
                onClick={() =>
                  setMobileDrawer((d) => (d === 'explorer' ? 'none' : 'explorer'))
                }
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                  mobileDrawer === 'explorer'
                    ? 'bg-[#1d2a3a] border-[#d99b26] text-[#e6edf3]'
                    : 'bg-[#111820] border-[#2d3d52] text-[#cbd5e1]'
                }`}
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
                <span>Rooms</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() =>
                setUiPrefs((p) => ({ ...p, explorerCollapsed: !p.explorerCollapsed }))
              }
              className="p-1 rounded hover:bg-[#16202c] text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
              title={uiPrefs.explorerCollapsed ? 'Show Explorer' : 'Hide Explorer'}
            >
              {uiPrefs.explorerCollapsed ? (
                <PanelLeftOpen className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftClose className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <span aria-hidden="true" className="text-[#334155]">|</span>
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-[#16202c] text-[#cbd5e1] disabled:opacity-35 cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-[#16202c] text-[#cbd5e1] disabled:opacity-35 cursor-pointer"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Redo</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="tabular-nums hidden lg:inline">
            {diffEntries.length === 0
              ? 'Synced with baseline'
              : `${diffEntries.length} draft ${diffEntries.length === 1 ? 'change' : 'changes'} saved locally`}
          </span>
          {isMobile ? (
            activeView !== 'export' && (
              <button
                type="button"
                onClick={() =>
                  setMobileDrawer((d) => (d === 'inspector' ? 'none' : 'inspector'))
                }
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                  mobileDrawer === 'inspector'
                    ? 'bg-[#1d2a3a] border-[#d99b26] text-[#e6edf3]'
                    : 'bg-[#111820] border-[#2d3d52] text-[#cbd5e1]'
                }`}
              >
                <PanelRightOpen className="w-3.5 h-3.5" />
                <span>Inspect</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() =>
                setUiPrefs((p) => ({ ...p, inspectorCollapsed: !p.inspectorCollapsed }))
              }
              className="p-1 rounded hover:bg-[#16202c] text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
              title={uiPrefs.inspectorCollapsed ? 'Show Inspector' : 'Hide Inspector'}
            >
              {uiPrefs.inspectorCollapsed ? (
                <PanelRightOpen className="w-3.5 h-3.5" />
              ) : (
                <PanelRightClose className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Responsive Workbench */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Explorer Sidebar */}
        {!isMobile && !uiPrefs.explorerCollapsed && activeView !== 'export' && (
          <WorldExplorer
            snapshot={snapshot}
            draft={draft}
            selection={selection}
            onSelect={handleSelectFromExplorer}
            onCreateRoom={handleCreateRoom}
            onDuplicateRoom={handleDuplicateRoom}
            onDeleteRoom={handleDeleteRoom}
          />
        )}

        <main className="relative flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {activeView === 'grid' && fallbackRoom && (
            <>
              <AsciiGridCanvas
                snapshot={snapshot}
                room={fallbackRoom}
                isModified={isEntityModified(draft, 'room', roomKeyFor(fallbackRoom))}
                activeTool={activeTool}
                activeChar={activeChar}
                brushSize={brushSize}
                selectedPrefabId={selectedPrefabId}
                prefabMirrorX={prefabMirrorX}
                overlays={overlays}
                onToolChange={setActiveTool}
                onCharChange={setActiveChar}
                onBrushSizeChange={setBrushSize}
                onToggleOverlay={(key) =>
                  setOverlays((prev) => ({ ...prev, [key]: !prev[key] }))
                }
                onCommitGrid={(grid) => handleCommitGrid(grid)}
                onResetRoom={() => handleResetEntity('room', roomKeyFor(fallbackRoom))}
                interactionMode={gridInteractionMode}
                onInteractionModeChange={setGridInteractionMode}
                onRegisterNav={registerNav}
              />
              {gridInteractionMode === 'edit' && (
                <PaletteDock
                  snapshot={snapshot}
                  room={fallbackRoom}
                  activeChar={activeChar}
                  activeTool={activeTool}
                  selectedPrefabId={selectedPrefabId}
                  prefabMirrorX={prefabMirrorX}
                  onSelectChar={(ch) => {
                    setActiveChar(ch);
                    if (activeTool === 'eraser' || activeTool === 'prefab' || activeTool === 'select') {
                      setActiveTool('brush');
                    }
                  }}
                  onSelectPrefab={(id) => {
                    setSelectedPrefabId(id);
                    setActiveTool('prefab');
                  }}
                  onToggleMirror={() => setPrefabMirrorX((m) => !m)}
                />
              )}
            </>
          )}

          {activeView === 'topology' && (
            <TopologyView
              snapshot={snapshot}
              mode={topologyMode}
              selection={selection}
              routeNodePositions={uiPrefs.routeNodePositions}
              onModeChange={setTopologyMode}
              onSelect={(sel, jumpToGrid) => {
                setSelection(sel);
                if (jumpToGrid && sel.kind === 'room') setActiveView('grid');
              }}
              onSaveNodePos={(coord, pos) =>
                setUiPrefs((p) => ({
                  ...p,
                  routeNodePositions: { ...p.routeNodePositions, [coord]: pos },
                }))
              }
              onResetNodePositions={() =>
                setUiPrefs((p) => ({ ...p, routeNodePositions: {} }))
              }
              onUpdateRoute={handleUpdateRoute}
              onUpdateRoomChunk={handleUpdateRoomChunk}
              onAddCorridorChunk={handleAddCorridor}
              onDeleteCorridorChunk={handleDeleteCorridor}
              onRegisterNav={registerNav}
            />
          )}

          {activeView === 'audit' && (
            <AuditView
              issues={auditIssues}
              onJump={handleJumpFromAudit}
              onRegisterNav={registerNav}
            />
          )}

          {activeView === 'export' && (
            <ExportView
              baseline={baseline}
              snapshot={snapshot}
              draft={draft}
              diffEntries={diffEntries}
              selection={selection}
              onImportDraft={handleImportDraft}
              onResetAllDrafts={handleResetAllDrafts}
              onCopySuccess={(msg) => notify(msg, 'success')}
              onJumpToDiff={(entry) => {
                if (entry.status === 'deleted') return;
                setSelection({ kind: entry.kind, id: entry.key });
                setActiveView(entry.kind === 'room' ? 'grid' : 'topology');
              }}
              onRegisterNav={registerNav}
            />
          )}

          {/* Slim Floating Zoom Bar (auto-hides on non-zoomable views) */}
          <FloatingNavWidget
            meta={navMeta}
            onSetZoom={handleNavSetZoom}
            onReset={handleNavReset}
            defaultBottomOffset={
              activeView === 'grid' && gridInteractionMode === 'edit' ? 112 : 16
            }
          />
        </main>

        {/* Desktop Inspector Sidebar */}
        {!isMobile && !uiPrefs.inspectorCollapsed && activeView !== 'export' && (
          <InspectorPanel
            snapshot={snapshot}
            draft={draft}
            selection={selection}
            onUpdateRoom={handleUpdateRoom}
            onUpdateRoute={handleUpdateRoute}
            onUpdateMap={handleUpdateMap}
            onUpdateArea={handleUpdateArea}
            onUpdateRegion={handleUpdateRegion}
            onUpdateBiome={handleUpdateBiome}
            onUpdateCorridor={handleUpdateCorridor}
            onDeleteCorridor={handleDeleteCorridor}
            onResetEntity={handleResetEntity}
            onOpenGrid={(roomKey) => {
              setSelection({ kind: 'room', id: roomKey });
              setActiveView('grid');
            }}
          />
        )}

        {/* Mobile Slide-Over Drawers */}
        {isMobile && mobileDrawer !== 'none' && activeView !== 'export' && (
          <div
            className="fixed inset-0 z-40 flex bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMobileDrawer('none')}
          >
            {mobileDrawer === 'explorer' && (
              <div
                className="h-full max-w-[90vw] flex flex-col bg-[#111820] border-r border-[#2d3d52] shadow-2xl shadow-black/60"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="h-10 px-3 border-b border-[#1e293b] bg-[#0e141c] flex items-center justify-between shrink-0">
                  <span className="text-xs font-semibold text-[#e6edf3]">World Explorer</span>
                  <button
                    type="button"
                    onClick={() => setMobileDrawer('none')}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded hover:bg-[#1d2a3a] text-[#cbd5e1] cursor-pointer"
                    aria-label="Close Explorer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 flex overflow-hidden">
                  <WorldExplorer
                    snapshot={snapshot}
                    draft={draft}
                    selection={selection}
                    onSelect={handleSelectFromExplorer}
                    onCreateRoom={handleCreateRoom}
                    onDuplicateRoom={handleDuplicateRoom}
                    onDeleteRoom={handleDeleteRoom}
                  />
                </div>
              </div>
            )}

            {mobileDrawer === 'inspector' && (
              <div
                className="ml-auto h-full max-w-[92vw] flex flex-col bg-[#111820] border-l border-[#2d3d52] shadow-2xl shadow-black/60"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="h-10 px-3 border-b border-[#1e293b] bg-[#0e141c] flex items-center justify-between shrink-0">
                  <span className="text-xs font-semibold text-[#e6edf3]">Inspector</span>
                  <button
                    type="button"
                    onClick={() => setMobileDrawer('none')}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded hover:bg-[#1d2a3a] text-[#cbd5e1] cursor-pointer"
                    aria-label="Close Inspector"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 flex overflow-hidden">
                  <InspectorPanel
                    snapshot={snapshot}
                    draft={draft}
                    selection={selection}
                    onUpdateRoom={handleUpdateRoom}
                    onUpdateRoute={handleUpdateRoute}
                    onUpdateMap={handleUpdateMap}
                    onUpdateArea={handleUpdateArea}
                    onUpdateRegion={handleUpdateRegion}
                    onUpdateBiome={handleUpdateBiome}
                    onUpdateCorridor={handleUpdateCorridor}
                    onDeleteCorridor={handleDeleteCorridor}
                    onResetEntity={handleResetEntity}
                    onOpenGrid={(roomKey) => {
                      setSelection({ kind: 'room', id: roomKey });
                      setActiveView('grid');
                      setMobileDrawer('none');
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Transient Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2 text-xs font-medium rounded border transition-opacity ${
            toast.tone === 'error'
              ? 'bg-[#2a1618] border-[#7f2d36] text-[#fca5a5]'
              : toast.tone === 'warning'
              ? 'bg-[#2b2112] border-[#87581b] text-[#fde68a]'
              : toast.tone === 'success'
              ? 'bg-[#12261c] border-[#256345] text-[#86efac]'
              : 'bg-[#16202c] border-[#2d3d52] text-[#e6edf3]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
