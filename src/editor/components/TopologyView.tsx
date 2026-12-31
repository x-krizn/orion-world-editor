/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  GitBranch,
  Grid2x2,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AetherCardinalDir,
  RoomDefinition,
  SetPathCorridorSpec,
} from '../../cartridges/orion/types';
import { oppositeDir } from '../draftStore';
import type { EditorSelection, TopologyMode, WorldSnapshot } from '../types';
import { roomKeyFor } from '../worldSnapshot';
import { usePanZoomGestures } from '../hooks/usePanZoomGestures';
import type { NavActions, NavMeta } from './FloatingNavWidget';

interface TopologyViewProps {
  snapshot: WorldSnapshot;
  mode: TopologyMode;
  selection: EditorSelection;
  routeNodePositions: Record<string, { x: number; y: number }>;
  onModeChange: (mode: TopologyMode) => void;
  onSelect: (sel: EditorSelection, jumpToGrid?: boolean) => void;
  onSaveNodePos: (coord: string, pos: { x: number; y: number }) => void;
  onResetNodePositions: () => void;
  onUpdateRoute: (
    roomCoord: string,
    dir: AetherCardinalDir,
    targetCoord: string | null,
    reciprocal: boolean
  ) => void;
  onUpdateRoomChunk: (
    roomCoord: string,
    patch: { startCx: number; startCy: number }
  ) => void;
  onAddCorridorChunk: (mapId: string, spec: SetPathCorridorSpec) => void;
  onDeleteCorridorChunk: (mapId: string, cx: number, cy: number) => void;
  onRegisterNav?: (meta: NavMeta, actions: NavActions) => void;
}

const DIRS: AetherCardinalDir[] = ['N', 'E', 'S', 'W'];

export function TopologyView({
  snapshot,
  mode,
  selection,
  routeNodePositions,
  onModeChange,
  onSelect,
  onSaveNodePos,
  onResetNodePositions,
  onUpdateRoute,
  onUpdateRoomChunk,
  onAddCorridorChunk,
  onDeleteCorridorChunk,
  onRegisterNav,
}: TopologyViewProps) {
  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0b1117]">
      {/* Sub-mode switcher bar */}
      <div className="px-4 py-2 border-b border-[#1e293b] bg-[#111820] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-1 bg-[#0b1117] border border-[#1e293b] p-0.5 rounded">
          {(
            [
              { id: 'routes', label: 'Cardinal Routes', icon: <GitBranch className="w-3.5 h-3.5" /> },
              { id: 'chunks', label: 'Chunked Expanse', icon: <Grid2x2 className="w-3.5 h-3.5" /> },
              { id: 'dungeons', label: 'Dungeon Floors', icon: <Layers className="w-3.5 h-3.5" /> },
            ] as Array<{ id: TopologyMode; label: string; icon: React.ReactNode }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onModeChange(t.id)}
              className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                mode === t.id
                  ? 'bg-[#16202c] text-[#d99b26]'
                  : 'text-[#8b99aa] hover:text-[#e6edf3]'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-[#8b99aa] truncate hidden md:inline">
          {mode === 'routes' && 'Drag nodes to arrange · Select a room to edit N/S/E/W route links'}
          {mode === 'chunks' && 'Click any footprint or corridor to inspect · Click empty cell to place corridor'}
          {mode === 'dungeons' && 'Inspect multi-floor dungeon layouts and jump directly into any room grid'}
        </span>
      </div>

      {mode === 'routes' && (
        <RouteGraphPanel
          snapshot={snapshot}
          selection={selection}
          savedPositions={routeNodePositions}
          onSelect={onSelect}
          onSaveNodePos={onSaveNodePos}
          onResetPositions={onResetNodePositions}
          onUpdateRoute={onUpdateRoute}
          onRegisterNav={onRegisterNav}
        />
      )}

      {mode === 'chunks' && (
        <ChunkGridPanel
          snapshot={snapshot}
          selection={selection}
          onSelect={onSelect}
          onUpdateRoomChunk={onUpdateRoomChunk}
          onAddCorridorChunk={onAddCorridorChunk}
          onDeleteCorridorChunk={onDeleteCorridorChunk}
          onRegisterNav={onRegisterNav}
        />
      )}

      {mode === 'dungeons' && (
        <DungeonFloorsPanel
          snapshot={snapshot}
          onSelect={onSelect}
          onRegisterNav={onRegisterNav}
        />
      )}
    </div>
  );
}

// ─── 1. Cardinal Route Graph ─────────────────────────────────────────────────

function RouteGraphPanel({
  snapshot,
  selection,
  savedPositions,
  onSelect,
  onSaveNodePos,
  onResetPositions,
  onUpdateRoute,
  onRegisterNav,
}: {
  snapshot: WorldSnapshot;
  selection: EditorSelection;
  savedPositions: Record<string, { x: number; y: number }>;
  onSelect: (sel: EditorSelection, jumpToGrid?: boolean) => void;
  onSaveNodePos: (coord: string, pos: { x: number; y: number }) => void;
  onResetPositions: () => void;
  onUpdateRoute: (
    roomCoord: string,
    dir: AetherCardinalDir,
    targetCoord: string | null,
    reciprocal: boolean
  ) => void;
  onRegisterNav?: (meta: NavMeta, actions: NavActions) => void;
}) {
  const [mapFilter, setMapFilter] = useState<string>('all');
  const [pan, setPan] = useState({ x: 80, y: 80 });
  const [zoom, setZoom] = useState(1);
  const [linkDir, setLinkDir] = useState<AetherCardinalDir>('E');
  const [linkTarget, setLinkTarget] = useState('');
  const [reciprocal, setReciprocal] = useState(true);
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef<{ coord: string; mx: number; my: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!onRegisterNav) return;
    onRegisterNav(
      {
        label: 'Routes',
        zoom: { value: zoom, min: 0.4, max: 2, step: 0.1, unit: '%' },
      },
      {
        setZoom: (next) => {
          const el = svgContainerRef.current;
          const clamped = Math.max(0.4, Math.min(2, Number(next.toFixed(2))));
          if (el) {
            const rect = el.getBoundingClientRect();
            const cx = rect.width / 2;
            const cy = rect.height / 2;
            setPan((p) => {
              const wx = (cx - p.x) / zoom;
              const wy = (cy - p.y) / zoom;
              return { x: cx - wx * clamped, y: cy - wy * clamped };
            });
          }
          setZoom(clamped);
        },
        reset: () => {
          setZoom(1);
          setPan({ x: 80, y: 80 });
        },
      }
    );
  }, [onRegisterNav, zoom]);

  usePanZoomGestures({
    targetRef: svgRef,
    pan,
    zoom,
    minZoom: 0.4,
    maxZoom: 2,
    wheelZoomFactor: 1.12,
    zoomDecimals: 2,
    singlePointerPan: true,
    setPan,
    setZoom,
    shouldSkipPan: (e) =>
      Boolean((e.target as Element | null)?.closest?.('[data-route-node="true"]')),
    onPinchStart: () => {
      draggingRef.current = null;
    },
  });

  const routeRooms = useMemo(() => {
    const all = Object.values(snapshot.localRooms);
    return all
      .filter((r) => {
        if (mapFilter !== 'all' && r.mapId !== mapFilter) return false;
        return Boolean(r.routes && Object.keys(r.routes).length > 0) || r.chunkPlacement !== undefined;
      })
      .sort((a, b) => a.coord.localeCompare(b.coord));
  }, [snapshot.localRooms, mapFilter]);

  const positions = useMemo(() => {
    const out: Record<string, { x: number; y: number }> = {};
    const colsPerRow = 6;
    let fallbackIdx = 0;

    for (const rm of routeRooms) {
      if (savedPositions[rm.coord]) {
        out[rm.coord] = savedPositions[rm.coord];
      } else if (rm.chunkPlacement) {
        out[rm.coord] = {
          x: (rm.chunkPlacement.startCx - 16) * 44,
          y: (rm.chunkPlacement.startCy - 8) * 34,
        };
      } else {
        const m = /^(-?\d+),(-?\d+)$/.exec(rm.coord);
        if (m) {
          out[rm.coord] = {
            x: (Number(m[1]) + 4) * 185,
            y: (Number(m[2]) + 3) * 105,
          };
        } else {
          out[rm.coord] = {
            x: (fallbackIdx % colsPerRow) * 185,
            y: 560 + Math.floor(fallbackIdx / colsPerRow) * 90,
          };
          fallbackIdx++;
        }
      }
    }
    return out;
  }, [routeRooms, savedPositions]);

  const edges = useMemo(() => {
    const out: Array<{
      key: string;
      from: string;
      to: string;
      dir: AetherCardinalDir;
      missing: boolean;
      oneWay: boolean;
    }> = [];
    for (const rm of routeRooms) {
      if (!rm.routes) continue;
      for (const dir of DIRS) {
        const desc = rm.routes[dir];
        if (!desc) continue;
        const target = snapshot.localRooms[desc.targetKeyCoord];
        const back = target?.routes?.[oppositeDir(dir)];
        out.push({
          key: `${rm.coord}-${dir}-${desc.targetKeyCoord}`,
          from: rm.coord,
          to: desc.targetKeyCoord,
          dir,
          missing: !target,
          oneWay: Boolean(target && (!back || back.targetKeyCoord !== rm.coord)),
        });
      }
    }
    return out;
  }, [routeRooms, snapshot.localRooms]);

  const activeRoom =
    selection.kind === 'room' ? snapshot.localRooms[selection.id] : undefined;

  const allLocalCoords = useMemo(
    () => Object.keys(snapshot.localRooms).sort((a, b) => a.localeCompare(b)),
    [snapshot.localRooms]
  );

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingRef.current) {
      const d = draggingRef.current;
      onSaveNodePos(d.coord, {
        x: Math.round(d.ox + (e.clientX - d.mx) / zoom),
        y: Math.round(d.oy + (e.clientY - d.my) / zoom),
      });
    }
  };

  const handleSvgPointerUp = () => {
    draggingRef.current = null;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Toolbar */}
      <div className="px-4 py-2 border-b border-[#1e293b] bg-[#0e141c] flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
        <div className="flex items-center gap-2">
          <select
            value={mapFilter}
            onChange={(e) => setMapFilter(e.target.value)}
            className="px-2 py-1 text-xs bg-[#111820] border border-[#2d3d52] rounded text-[#e6edf3]"
          >
            <option value="all">All Maps ({routeRooms.length} nodes)</option>
            {Object.keys(snapshot.maps)
              .sort()
              .map((mid) => (
                <option key={mid} value={mid}>
                  {mid}
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={onResetPositions}
            className="flex items-center gap-1 px-2 py-1 text-[11px] bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] rounded text-[#cbd5e1] whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Auto Layout
          </button>
          <div className="flex items-center gap-1 pl-2 border-l border-[#1e293b]">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))}
              className="p-1 text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono-tabular text-[11px] text-[#cbd5e1] w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
              className="p-1 text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Quick Link Editor for Selected Room */}
        {activeRoom && (
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[#d99b26]">{activeRoom.coord}</span>
            <select
              value={linkDir}
              onChange={(e) => setLinkDir(e.target.value as AetherCardinalDir)}
              className="px-2 py-1 text-xs font-mono-tabular bg-[#111820] border border-[#2d3d52] rounded text-[#e6edf3]"
            >
              {DIRS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <ArrowRight className="w-3 h-3 text-[#64748b]" />
            <select
              value={linkTarget}
              onChange={(e) => setLinkTarget(e.target.value)}
              className="px-2 py-1 text-xs font-mono-tabular bg-[#111820] border border-[#2d3d52] rounded text-[#e6edf3] max-w-[160px]"
            >
              <option value="">Select target...</option>
              {allLocalCoords
                .filter((c) => c !== activeRoom.coord)
                .map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
            </select>
            <label className="flex items-center gap-1 text-[11px] text-[#8b99aa] whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={reciprocal}
                onChange={(e) => setReciprocal(e.target.checked)}
                className="accent-[#d99b26]"
              />
              Two-way
            </label>
            <button
              type="button"
              disabled={!linkTarget}
              onClick={() => {
                if (!linkTarget) return;
                onUpdateRoute(activeRoom.coord, linkDir, linkTarget, reciprocal);
                setLinkTarget('');
              }}
              className="px-2.5 py-1 text-[11px] font-semibold bg-[#d99b26] disabled:opacity-40 text-[#0b1117] rounded whitespace-nowrap cursor-pointer"
            >
              Link
            </button>
          </div>
        )}
      </div>

      {/* SVG Graph Canvas */}
      <div ref={svgContainerRef} className="flex-1 relative min-h-0 overflow-hidden">
        <svg
          ref={svgRef}
          className="w-full h-full block bg-[#0b1117] cursor-grab active:cursor-grabbing touch-none"
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
        >
          <defs>
            <marker id="arrow-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
            </marker>
            <marker id="arrow-warn" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706" />
            </marker>
            <marker id="arrow-err" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626" />
            </marker>
          </defs>

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Edges */}
            {edges.map((edge) => {
              const a = positions[edge.from];
              const b = positions[edge.to];
              if (!a || !b) return null;
              const x1 = a.x + 68;
              const y1 = a.y + 24;
              const x2 = b.x + 68;
              const y2 = b.y + 24;
              const stroke = edge.missing ? '#dc2626' : edge.oneWay ? '#d97706' : '#475569';
              const marker = edge.missing ? 'url(#arrow-err)' : edge.oneWay ? 'url(#arrow-warn)' : 'url(#arrow-ok)';
              return (
                <line
                  key={edge.key}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stroke}
                  strokeWidth={edge.oneWay || edge.missing ? 2 : 1.5}
                  strokeDasharray={edge.oneWay ? '5 4' : undefined}
                  markerEnd={marker}
                />
              );
            })}

            {/* Nodes */}
            {routeRooms.map((rm) => {
              const pos = positions[rm.coord];
              if (!pos) return null;
              const rKey = roomKeyFor(rm);
              const isSel = selection.kind === 'room' && selection.id === rKey;
              return (
                <g
                  key={rm.coord}
                  data-route-node="true"
                  transform={`translate(${pos.x}, ${pos.y})`}
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    onSelect({ kind: 'room', id: rKey });
                    draggingRef.current = {
                      coord: rm.coord,
                      mx: e.clientX,
                      my: e.clientY,
                      ox: pos.x,
                      oy: pos.y,
                    };
                  }}
                  onDoubleClick={() => onSelect({ kind: 'room', id: rKey }, true)}
                >
                  <rect
                    width={136}
                    height={48}
                    rx={5}
                    fill={isSel ? '#1d2a3a' : '#111820'}
                    stroke={isSel ? '#d99b26' : '#2d3d52'}
                    strokeWidth={isSel ? 2 : 1}
                  />
                  <text
                    x={10}
                    y={19}
                    fill={isSel ? '#d99b26' : '#93c5fd'}
                    fontSize={11}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={600}
                  >
                    {rm.coord.length > 16 ? `${rm.coord.slice(0, 15)}…` : rm.coord}
                  </text>
                  <text
                    x={10}
                    y={36}
                    fill="#cbd5e1"
                    fontSize={10}
                    fontFamily="Manrope, sans-serif"
                  >
                    {rm.title.length > 19 ? `${rm.title.slice(0, 18)}…` : rm.title}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Quiet Legend */}
        <div className="hidden sm:flex absolute bottom-3 left-4 items-center gap-4 text-[11px] text-[#8b99aa] bg-[#111820]/90 border border-[#1e293b] px-3 py-1.5 rounded">
          <span>Solid: Two-way link</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#d97706]">Dashed amber: One-way</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#dc2626]">Red: Broken target</span>
          <span aria-hidden="true">·</span>
          <span>Double-tap node to open</span>
        </div>
      </div>
    </div>
  );
}

// ─── 2. Chunked Expanse Grid ─────────────────────────────────────────────────

function ChunkGridPanel({
  snapshot,
  selection,
  onSelect,
  onUpdateRoomChunk,
  onAddCorridorChunk,
  onDeleteCorridorChunk,
  onRegisterNav,
}: {
  snapshot: WorldSnapshot;
  selection: EditorSelection;
  onSelect: (sel: EditorSelection, jumpToGrid?: boolean) => void;
  onUpdateRoomChunk: (roomCoord: string, patch: { startCx: number; startCy: number }) => void;
  onAddCorridorChunk: (mapId: string, spec: SetPathCorridorSpec) => void;
  onDeleteCorridorChunk: (mapId: string, cx: number, cy: number) => void;
  onRegisterNav?: (meta: NavMeta, actions: NavActions) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cellPx, setCellPx] = useState(20);
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [hoverChunk, setHoverChunk] = useState<{ cx: number; cy: number } | null>(null);
  const [addTarget, setAddTarget] = useState<{ cx: number; cy: number } | null>(null);

  useEffect(() => {
    if (!onRegisterNav) return;
    onRegisterNav(
      {
        label: 'Chunks',
        zoom: { value: cellPx, min: 10, max: 40, step: 2, unit: 'px' },
      },
      {
        setZoom: (next) => {
          const el = containerRef.current;
          const clamped = Math.max(10, Math.min(40, Math.round(next)));
          if (el) {
            const rect = el.getBoundingClientRect();
            const cx = rect.width / 2;
            const cy = rect.height / 2;
            setPan((p) => {
              const wx = (cx - p.x) / cellPx;
              const wy = (cy - p.y) / cellPx;
              return { x: cx - wx * clamped, y: cy - wy * clamped };
            });
          }
          setCellPx(clamped);
        },
        reset: () => {
          setCellPx(20);
          setPan({ x: 40, y: 40 });
        },
      }
    );
  }, [onRegisterNav, cellPx]);

  const corridorMapId = useMemo(() => {
    const withCorridors = Object.values(snapshot.maps).find(
      (m) => m.corridorChunks && m.corridorChunks.length > 0
    );
    return withCorridors?.id ?? 'map_bog_chunked_expanse';
  }, [snapshot.maps]);

  const placedRooms = useMemo(
    () =>
      Object.values(snapshot.localRooms).filter(
        (r): r is RoomDefinition & { chunkPlacement: NonNullable<RoomDefinition['chunkPlacement']> } =>
          Boolean(r.chunkPlacement)
      ),
    [snapshot.localRooms]
  );

  const corridors = useMemo(() => {
    const out: Array<{ mapId: string; spec: SetPathCorridorSpec }> = [];
    for (const m of Object.values(snapshot.maps)) {
      if (!m.corridorChunks) continue;
      for (const spec of m.corridorChunks) {
        out.push({ mapId: m.id, spec });
      }
    }
    return out;
  }, [snapshot.maps]);

  const overlapSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rm of placedRooms) {
      const p = rm.chunkPlacement;
      for (let dy = 0; dy < p.chunksH; dy++) {
        for (let dx = 0; dx < p.chunksW; dx++) {
          const k = `${p.startCx + dx},${p.startCy + dy}`;
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      }
    }
    for (const c of corridors) {
      const k = `${c.spec.cx},${c.spec.cy}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const overlaps = new Set<string>();
    for (const [k, n] of counts.entries()) {
      if (n > 1) overlaps.add(k);
    }
    return overlaps;
  }, [placedRooms, corridors]);

  const COLS = 62;
  const ROWS = 50;

  useEffect(() => {
    const el = containerRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;

    const draw = () => {
      const rect = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0b1117';
      ctx.fillRect(0, 0, w, h);

      // Expanse background
      ctx.fillStyle = '#0f1620';
      ctx.fillRect(pan.x, pan.y, COLS * cellPx, ROWS * cellPx);

      // Grid lines
      ctx.strokeStyle = 'rgba(148,163,184,0.1)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= COLS; x++) {
        ctx.beginPath();
        ctx.moveTo(pan.x + x * cellPx + 0.5, pan.y);
        ctx.lineTo(pan.x + x * cellPx + 0.5, pan.y + ROWS * cellPx);
        ctx.stroke();
      }
      for (let y = 0; y <= ROWS; y++) {
        ctx.beginPath();
        ctx.moveTo(pan.x, pan.y + y * cellPx + 0.5);
        ctx.lineTo(pan.x + COLS * cellPx, pan.y + y * cellPx + 0.5);
        ctx.stroke();
      }

      // Corridor chunks
      for (const { mapId, spec } of corridors) {
        const isSel =
          selection.kind === 'corridor' && selection.id === `${mapId}|${spec.cx},${spec.cy}`;
        const x = pan.x + spec.cx * cellPx;
        const y = pan.y + spec.cy * cellPx;
        ctx.fillStyle = spec.stairPrefab
          ? '#164e63'
          : spec.isCorrosiveChannel
          ? '#134e4a'
          : '#1e293b';
        ctx.fillRect(x + 1, y + 1, cellPx - 2, cellPx - 2);
        if (isSel) {
          ctx.strokeStyle = '#d99b26';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, cellPx - 2, cellPx - 2);
        }
        if (spec.stairPrefab && cellPx >= 12) {
          ctx.fillStyle = '#7dd3fc';
          ctx.font = `700 ${Math.max(8, Math.floor(cellPx * 0.5))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('/', x + cellPx / 2, y + cellPx / 2);
        }
      }

      // Placed room footprints
      for (const rm of placedRooms) {
        const p = rm.chunkPlacement;
        const isSel = selection.kind === 'room' && selection.id === roomKeyFor(rm);
        const x = pan.x + p.startCx * cellPx;
        const y = pan.y + p.startCy * cellPx;
        const rw = p.chunksW * cellPx;
        const rh = p.chunksH * cellPx;
        ctx.fillStyle = rm.isWalledComplex
          ? 'rgba(139, 92, 246, 0.28)'
          : 'rgba(56, 189, 248, 0.2)';
        ctx.fillRect(x + 1, y + 1, rw - 2, rh - 2);
        ctx.strokeStyle = isSel ? '#d99b26' : rm.isWalledComplex ? '#a78bfa' : '#38bdf8';
        ctx.lineWidth = isSel ? 2.5 : 1.25;
        ctx.strokeRect(x + 1, y + 1, rw - 2, rh - 2);
        if (cellPx >= 12) {
          ctx.fillStyle = '#e6edf3';
          ctx.font = `600 ${Math.max(9, Math.min(12, Math.floor(cellPx * 0.45)))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const short = rm.coord.length > 8 ? rm.coord.slice(0, 7) + '…' : rm.coord;
          ctx.fillText(short, x + rw / 2, y + rh / 2);
        }
      }

      // Overlap warnings
      for (const k of overlapSet) {
        const [cx, cy] = k.split(',').map(Number);
        ctx.fillStyle = 'rgba(220, 38, 38, 0.48)';
        ctx.fillRect(pan.x + cx * cellPx, pan.y + cy * cellPx, cellPx, cellPx);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.strokeRect(pan.x + cx * cellPx + 1, pan.y + cy * cellPx + 1, cellPx - 2, cellPx - 2);
      }

      // Hover cell
      if (hoverChunk) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(
          pan.x + hoverChunk.cx * cellPx + 0.5,
          pan.y + hoverChunk.cy * cellPx + 0.5,
          cellPx - 1,
          cellPx - 1
        );
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cellPx, pan, placedRooms, corridors, selection, overlapSet, hoverChunk]);

  const chunkAtPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cx = Math.floor((clientX - rect.left - pan.x) / cellPx);
    const cy = Math.floor((clientY - rect.top - pan.y) / cellPx);
    if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) return null;
    return { cx, cy };
  };

  usePanZoomGestures({
    targetRef: canvasRef,
    pan,
    zoom: cellPx,
    minZoom: 10,
    maxZoom: 40,
    wheelZoomFactor: 1.12,
    zoomDecimals: 0,
    singlePointerPan: true,
    setPan,
    setZoom: setCellPx,
    onHover: (cx, cy) => setHoverChunk(chunkAtPointer(cx, cy)),
    onHoverLeave: () => setHoverChunk(null),
    onTap: (clientX, clientY) => {
      const pt = chunkAtPointer(clientX, clientY);
      if (!pt) return;

      const hitRoom = placedRooms.find((r) => {
        const p = r.chunkPlacement;
        return (
          pt.cx >= p.startCx &&
          pt.cx < p.startCx + p.chunksW &&
          pt.cy >= p.startCy &&
          pt.cy < p.startCy + p.chunksH
        );
      });
      if (hitRoom) {
        setAddTarget(null);
        onSelect({ kind: 'room', id: roomKeyFor(hitRoom) });
        return;
      }

      const hitCorr = corridors.find(
        (c) => c.spec.cx === pt.cx && c.spec.cy === pt.cy
      );
      if (hitCorr) {
        setAddTarget(null);
        onSelect({
          kind: 'corridor',
          id: `${hitCorr.mapId}|${hitCorr.spec.cx},${hitCorr.spec.cy}`,
        });
        return;
      }

      setAddTarget(pt);
    },
  });

  const selectedPlacedRoom =
    selection.kind === 'room'
      ? placedRooms.find((r) => roomKeyFor(r) === selection.id)
      : undefined;

  const selectedCorridor =
    selection.kind === 'corridor'
      ? (() => {
          const [mapId, coords] = selection.id.split('|');
          const [cx, cy] = coords.split(',').map(Number);
          return {
            mapId,
            spec: corridors.find((c) => c.mapId === mapId && c.spec.cx === cx && c.spec.cy === cy)?.spec,
          };
        })()
      : undefined;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-2 border-b border-[#1e293b] bg-[#0e141c] flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-mono-tabular text-[#cbd5e1]">
            62×50 chunk grid
          </span>
          <span aria-hidden="true" className="text-[#475569]">·</span>
          <span className="text-[#8b99aa] tabular-nums">
            {placedRooms.length} rooms · {corridors.length} corridors
          </span>
          {overlapSet.size > 0 && (
            <>
              <span aria-hidden="true" className="text-[#475569]">·</span>
              <span className="text-[#f87171] font-medium tabular-nums">
                {overlapSet.size} overlapping chunk(s)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {selectedPlacedRoom && (
            <div className="flex items-center gap-1 pr-2 border-r border-[#1e293b]">
              <span className="font-mono-tabular text-[#d99b26] mr-1">
                {selectedPlacedRoom.coord} ({selectedPlacedRoom.chunkPlacement.startCx},{selectedPlacedRoom.chunkPlacement.startCy})
              </span>
              {(
                [
                  ['W', -1, 0],
                  ['E', 1, 0],
                  ['N', 0, -1],
                  ['S', 0, 1],
                ] as Array<[string, number, number]>
              ).map(([lbl, dx, dy]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() =>
                    onUpdateRoomChunk(selectedPlacedRoom.coord, {
                      startCx: Math.max(0, selectedPlacedRoom.chunkPlacement.startCx + dx),
                      startCy: Math.max(0, selectedPlacedRoom.chunkPlacement.startCy + dy),
                    })
                  }
                  className="px-1.5 py-0.5 text-[10px] font-mono-tabular bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] rounded text-[#e6edf3] cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {selectedCorridor?.spec && (
            <button
              type="button"
              onClick={() =>
                onDeleteCorridorChunk(
                  selectedCorridor.mapId,
                  selectedCorridor.spec!.cx,
                  selectedCorridor.spec!.cy
                )
              }
              className="flex items-center gap-1 px-2 py-1 text-[11px] bg-[#2a1618] border border-[#5c262b] text-[#f87171] rounded cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Remove Corridor
            </button>
          )}

          {addTarget && (
            <button
              type="button"
              onClick={() => {
                onAddCorridorChunk(corridorMapId, {
                  cx: addTarget.cx,
                  cy: addTarget.cy,
                  title: `Corridor (${addTarget.cx},${addTarget.cy})`,
                  orientation: 'H',
                });
                setAddTarget(null);
              }}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#d99b26] text-[#0b1117] rounded cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Corridor ({addTarget.cx},{addTarget.cy})
            </button>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCellPx((v) => Math.max(10, v - 4))}
              className="p-1 text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono-tabular text-[11px] text-[#cbd5e1] w-9 text-center">
              {cellPx}px
            </span>
            <button
              type="button"
              onClick={() => setCellPx((v) => Math.min(40, v + 4))}
              className="p-1 text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 relative min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
          onDoubleClick={(e) => {
            const pt = chunkAtPointer(e.clientX, e.clientY);
            if (!pt) return;
            const hitRoom = placedRooms.find((r) => {
              const p = r.chunkPlacement;
              return (
                pt.cx >= p.startCx &&
                pt.cx < p.startCx + p.chunksW &&
                pt.cy >= p.startCy &&
                pt.cy < p.startCy + p.chunksH
              );
            });
            if (hitRoom) onSelect({ kind: 'room', id: roomKeyFor(hitRoom) }, true);
          }}
        />
        {hoverChunk && (
          <div className="absolute bottom-3 left-4 bg-[#111820]/90 border border-[#1e293b] px-3 py-1 rounded text-[11px] font-mono-tabular text-[#cbd5e1]">
            Chunk ({hoverChunk.cx}, {hoverChunk.cy})
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 3. Multi-Floor Dungeon Specs ────────────────────────────────────────────

function DungeonFloorsPanel({
  snapshot,
  onSelect,
  onRegisterNav,
}: {
  snapshot: WorldSnapshot;
  onSelect: (sel: EditorSelection, jumpToGrid?: boolean) => void;
  onRegisterNav?: (meta: NavMeta, actions: NavActions) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const dungeonMaps = useMemo(
    () => Object.values(snapshot.maps).filter((m) => Boolean(m.dungeonSpec)),
    [snapshot.maps]
  );

  const [selectedMapId, setSelectedMapId] = useState<string>(dungeonMaps[0]?.id ?? '');
  const activeMap = dungeonMaps.find((m) => m.id === selectedMapId) ?? dungeonMaps[0];
  const spec = activeMap?.dungeonSpec;

  useEffect(() => {
    if (!onRegisterNav) return;
    onRegisterNav(
      { label: 'Dungeons' },
      {
        reset: () => {
          scrollRef.current?.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
        },
      }
    );
  }, [onRegisterNav]);

  if (!spec) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#8b99aa]">
        No maps with multi-floor dungeon specs found in the current workspace.
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#1e293b] bg-[#0e141c] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {dungeonMaps.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMapId(m.id)}
              className={`px-3 py-1 text-xs font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeMap.id === m.id
                  ? 'bg-[#1d2a3a] border-[#d99b26] text-[#e6edf3]'
                  : 'bg-[#111820] border-[#1e293b] text-[#9aa9bc] hover:text-[#e6edf3]'
              }`}
            >
              {m.dungeonSpec!.name}
            </button>
          ))}
        </div>
        <div className="text-[11px] text-[#8b99aa] font-mono-tabular">
          {spec.mode} · {spec.layout} · surface: {spec.surfaceRoomCoord}
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 space-y-6">
        {spec.floors.map((floor) => {
          const cellMap = new Map<string, (typeof floor.rooms)[number]>();
          for (const r of floor.rooms) {
            cellMap.set(`${r.floorCol},${r.floorRow}`, r);
          }

          return (
            <section key={floor.floor} className="space-y-2.5">
              <div className="flex items-baseline gap-2">
                <h3 className="text-sm font-semibold text-[#e6edf3]">
                  B{floor.floor}F · {floor.title}
                </h3>
                <span className="text-[11px] text-[#8b99aa] font-mono-tabular">
                  {floor.floorLayout} · {floor.gridCols}×{floor.gridRows} · {floor.rooms.length} rooms
                </span>
              </div>

              <div className="overflow-x-auto pb-1">
                <div
                  className="grid gap-2 max-w-4xl"
                  style={{
                    gridTemplateColumns: `repeat(${floor.gridCols}, minmax(140px, 1fr))`,
                  }}
                >
                {Array.from({ length: floor.gridRows }).map((_, row) =>
                  Array.from({ length: floor.gridCols }).map((__, col) => {
                    const cell = cellMap.get(`${col},${row}`);
                    if (!cell) {
                      return (
                        <div
                          key={`${col},${row}`}
                          className="h-24 rounded border border-dashed border-[#1e293b] bg-[#0e1319]"
                        />
                      );
                    }
                    const exists = Boolean(snapshot.localRooms[cell.coord]);
                    const flags = [
                      cell.isEntryRoom && 'Entry',
                      cell.isBossRoom && 'Boss',
                      cell.isFinalRoom && 'Final',
                      cell.isKeyLockedRoom && 'Locked',
                      cell.isPuzzleRoom && 'Puzzle',
                    ].filter(Boolean);

                    return (
                      <button
                        key={`${col},${row}`}
                        type="button"
                        onClick={() => {
                          if (exists) onSelect({ kind: 'room', id: cell.coord }, true);
                        }}
                        className={`h-24 p-2.5 rounded border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                          cell.isBossRoom
                            ? 'bg-[#2a1719] border-[#7f2d36] hover:border-[#f87171]'
                            : cell.isEntryRoom
                            ? 'bg-[#142621] border-[#265c4a] hover:border-[#4ade80]'
                            : 'bg-[#111820] border-[#1e293b] hover:border-[#d99b26]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="font-mono-tabular text-[11px] font-bold text-[#d99b26]">
                            [{cell.cellLabel}]
                          </span>
                          <span className="font-mono-tabular text-[10px] text-[#8b99aa] truncate">
                            {cell.coord}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[#e6edf3] leading-tight line-clamp-2">
                          {cell.title}
                        </div>
                        <div className="text-[10px] text-[#8b99aa] truncate font-mono-tabular">
                          {flags.length > 0 ? flags.join(' · ') : 'Room'}
                          {cell.descendTargetCoord ? ` · ↓${cell.descendTargetCoord}` : ''}
                          {cell.ascendTargetCoord ? ` · ↑${cell.ascendTargetCoord}` : ''}
                        </div>
                      </button>
                    );
                  })
                )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
