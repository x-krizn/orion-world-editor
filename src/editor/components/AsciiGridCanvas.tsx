/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoxSelect,
  Code2,
  Eraser,
  Hand,
  Maximize2,
  Minus,
  PaintBucket,
  Pencil,
  Pipette,
  Plus,
  RotateCcw,
  Square,
  TrendingUp,
  X,
} from 'lucide-react';
import type { RoomDefinition, VolumetricStairPrefabId } from '../../cartridges/orion/types';
import {
  applyBrush,
  applyLine,
  applyRect,
  computeSpawnOccurrences,
  copyGridRect,
  floodFill,
  getGridDimensions,
  getLineCells,
  isBorderOpening,
  normalizeRect,
  parseRawAscii,
  resizeGrid,
  stampGridRows,
} from '../gridOps';
import { ENEMY_ROLE_SET, getCellVisual } from '../palette';
import type {
  CellCoord,
  GridClipboard,
  GridSelectionRect,
  GridTool,
  OverlayFlags,
  ResizeAnchor,
  WorldSnapshot,
} from '../types';
import { resolveEnemyAtRoomCell, resolveTileForRoom } from '../worldSnapshot';
import { usePanZoomGestures } from '../hooks/usePanZoomGestures';
import type { NavActions, NavMeta } from './FloatingNavWidget';

export type GridInteractionMode = 'pan' | 'edit' | 'text';

interface AsciiGridCanvasProps {
  snapshot: WorldSnapshot;
  room: RoomDefinition;
  isModified: boolean;
  activeTool: GridTool;
  activeChar: string;
  brushSize: number;
  selectedPrefabId: VolumetricStairPrefabId;
  prefabMirrorX: boolean;
  overlays: OverlayFlags;
  onToolChange: (tool: GridTool) => void;
  onCharChange: (ch: string) => void;
  onBrushSizeChange: (size: number) => void;
  onToggleOverlay: (key: keyof OverlayFlags) => void;
  onCommitGrid: (nextGrid: string[], label: string) => void;
  onResetRoom: () => void;
  interactionMode: GridInteractionMode;
  onInteractionModeChange: (mode: GridInteractionMode) => void;
  onRegisterNav?: (meta: NavMeta, actions: NavActions) => void;
}

const RULER_SIZE = 26;
const QUICK_ASCII_CHARS = ['#', '.', '=', '-', '~', '+', 'D', 'T', 'C', 'P', 'E', 'B', 'K', '*'];

export function AsciiGridCanvas({
  snapshot,
  room,
  isModified,
  activeTool,
  activeChar,
  brushSize,
  selectedPrefabId,
  prefabMirrorX,
  overlays,
  onToolChange,
  onCharChange,
  onBrushSizeChange,
  onToggleOverlay,
  onCommitGrid,
  onResetRoom,
  interactionMode,
  onInteractionModeChange,
  onRegisterNav,
}: AsciiGridCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [zoom, setZoom] = useState(28);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 32, y: 24 });
  const [hoverCell, setHoverCell] = useState<CellCoord | null>(null);
  const [previewGrid, setPreviewGrid] = useState<string[] | null>(null);
  const [dragStart, setDragStart] = useState<CellCoord | null>(null);
  const [selectionRect, setSelectionRect] = useState<GridSelectionRect | null>(null);
  const [clipboard, setClipboard] = useState<GridClipboard | null>(null);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [asciiDraft, setAsciiDraft] = useState<string>(() => room.grid.join('\n'));
  const [asciiError, setAsciiError] = useState<string>('');

  const isPaintingRef = useRef(false);
  const workingGridRef = useRef<string[]>(room.grid);

  const displayGrid = previewGrid ?? room.grid;
  const { cols, rows } = useMemo(() => getGridDimensions(displayGrid), [displayGrid]);
  const spawnOccurrences = useMemo(() => computeSpawnOccurrences(displayGrid), [displayGrid]);

  // Center room smoothly when switching to a different room
  useEffect(() => {
    setPreviewGrid(null);
    setSelectionRect(null);
    setDragStart(null);
    workingGridRef.current = room.grid;

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const { cols: rc, rows: rr } = getGridDimensions(room.grid);
    if (rc === 0 || rr === 0) return;

    const availW = Math.max(200, rect.width - 80);
    const availH = Math.max(200, rect.height - 80);
    const fitZoom = Math.floor(Math.min(availW / rc, availH / rr));
    const nextZoom = Math.max(12, Math.min(36, fitZoom));
    setZoom(nextZoom);
    setPan({
      x: Math.max(24, Math.floor((rect.width - rc * nextZoom) / 2)),
      y: Math.max(24, Math.floor((rect.height - rr * nextZoom) / 2)),
    });
  }, [room.coord, room.id]);

  // Sync inline Text ASCII draft when switching rooms or committing changes
  useEffect(() => {
    setAsciiDraft(room.grid.join('\n'));
    setAsciiError('');
  }, [room.coord, room.id, room.grid]);

  // Fit and center helper for zoom bar
  const fitRoomToView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const { cols: rc, rows: rr } = getGridDimensions(room.grid);
    if (rc === 0 || rr === 0) return;
    const availW = Math.max(160, rect.width - 48);
    const availH = Math.max(160, rect.height - 64);
    const fitZoom = Math.floor(Math.min(availW / rc, availH / rr));
    const nextZoom = Math.max(10, Math.min(36, fitZoom));
    setZoom(nextZoom);
    setPan({
      x: Math.max(16, Math.floor((rect.width - rc * nextZoom) / 2)),
      y: Math.max(16, Math.floor((rect.height - rr * nextZoom) / 2)),
    });
  }, [room.grid]);

  useEffect(() => {
    if (!onRegisterNav) return;
    if (interactionMode === 'text') {
      onRegisterNav({ label: 'Text' }, { reset: () => {} });
      return;
    }
    onRegisterNav(
      {
        label: 'Grid',
        zoom: { value: zoom, min: 10, max: 48, step: 2, unit: 'px' },
      },
      {
        setZoom: (next) => {
          const el = containerRef.current;
          const clamped = Math.max(10, Math.min(48, Math.round(next)));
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
        reset: fitRoomToView,
      }
    );
  }, [onRegisterNav, zoom, interactionMode, fitRoomToView]);

  // Copy/paste keyboard shortcuts inside canvas
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && selectionRect) {
        e.preventDefault();
        setClipboard(copyGridRect(room.grid, selectionRect));
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && clipboard && hoverCell) {
        e.preventDefault();
        const next = stampGridRows(room.grid, hoverCell.col, hoverCell.row, clipboard.rows);
        if (next !== room.grid) onCommitGrid(next, 'Paste selection');
      } else if (e.key === 'Escape') {
        setSelectionRect(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectionRect, clipboard, hoverCell, room.grid, onCommitGrid]);

  // Canvas drawing
  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1117';
    ctx.fillRect(0, 0, width, height);

    const rulerOff = overlays.showRulers ? RULER_SIZE : 0;
    const originX = pan.x + rulerOff * 0.5;
    const originY = pan.y + rulerOff * 0.5;

    // Frame behind grid
    ctx.fillStyle = '#070a0f';
    ctx.fillRect(originX - 1, originY - 1, cols * zoom + 2, rows * zoom + 2);

    const fontSize = Math.max(9, Math.floor(zoom * 0.62));
    ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const solidCheck = (ch: string) => Boolean(resolveTileForRoom(snapshot, room, ch)?.solid);

    for (let r = 0; r < rows; r++) {
      const line = displayGrid[r] ?? '';
      const cy = originY + r * zoom;
      if (cy + zoom < 0 || cy > height) continue;

      for (let c = 0; c < line.length; c++) {
        const cx = originX + c * zoom;
        if (cx + zoom < 0 || cx > width) continue;

        const ch = line[c];
        const tileDef = resolveTileForRoom(snapshot, room, ch);
        const vis = getCellVisual(ch, tileDef);

        ctx.fillStyle = vis.bg;
        ctx.fillRect(cx, cy, zoom, zoom);

        if (vis.border && zoom >= 10) {
          ctx.strokeStyle = vis.border;
          ctx.lineWidth = 1;
          ctx.strokeRect(cx + 0.5, cy + 0.5, zoom - 1, zoom - 1);
        }

        if (overlays.showCollision) {
          if (tileDef?.solid) {
            ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
            ctx.fillRect(cx, cy, zoom, zoom);
          } else if (tileDef?.isChasm) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
            ctx.fillRect(cx, cy, zoom, zoom);
          } else if (tileDef?.isCorrosive || tileDef?.isMud) {
            ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
            ctx.fillRect(cx, cy, zoom, zoom);
          }
        }

        if (overlays.showDoors) {
          const isEdge = r === 0 || r === rows - 1 || c === 0 || c === line.length - 1;
          if (isEdge && isBorderOpening(ch, solidCheck)) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.strokeRect(cx + 1, cy + 1, zoom - 2, zoom - 2);
          }
        }

        if (overlays.showGrid && zoom >= 12) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(cx + 0.5, cy + 0.5, zoom, zoom);
        }

        if (zoom >= 11) {
          ctx.fillStyle = vis.fg;
          ctx.fillText(ch, cx + zoom / 2, cy + zoom / 2 + 0.5);
        }

        if (overlays.showSpawnOrder && ENEMY_ROLE_SET.has(ch) && zoom >= 18) {
          const occ = spawnOccurrences.get(`${c},${r}`);
          if (occ !== undefined) {
            ctx.save();
            ctx.font = `700 ${Math.max(8, Math.floor(zoom * 0.28))}px "JetBrains Mono", monospace`;
            ctx.fillStyle = '#fef08a';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.fillText(String(occ), cx + zoom - 2, cy + 2);
            ctx.restore();
            ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
          }
        }
      }
    }

    // Prefab stamp ghost preview
    if (activeTool === 'prefab' && hoverCell) {
      const prefab = snapshot.stairPrefabs[selectedPrefabId];
      if (prefab) {
        for (let dr = 0; dr < prefab.grid.length; dr++) {
          const raw = prefab.grid[dr];
          const src = prefabMirrorX ? raw.split('').reverse().join('') : raw;
          for (let dc = 0; dc < src.length; dc++) {
            const tc = hoverCell.col + dc;
            const tr = hoverCell.row + dr;
            if (tc < 0 || tc >= cols || tr < 0 || tr >= rows) continue;
            const ch = src[dc];
            const vis = getCellVisual(ch, resolveTileForRoom(snapshot, room, ch));
            const cx = originX + tc * zoom;
            const cy = originY + tr * zoom;
            ctx.save();
            ctx.globalAlpha = 0.65;
            ctx.fillStyle = vis.bg;
            ctx.fillRect(cx, cy, zoom, zoom);
            if (zoom >= 11) {
              ctx.fillStyle = vis.fg;
              ctx.fillText(ch, cx + zoom / 2, cy + zoom / 2 + 0.5);
            }
            ctx.restore();
          }
        }
        ctx.strokeStyle = '#d99b26';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(
          originX + hoverCell.col * zoom + 0.5,
          originY + hoverCell.row * zoom + 0.5,
          (prefab.grid[0]?.length ?? 0) * zoom - 1,
          prefab.grid.length * zoom - 1
        );
      }
    } else if (hoverCell && activeTool === 'line' && dragStart) {
      const lineCells = getLineCells(dragStart, hoverCell);
      ctx.fillStyle = 'rgba(217, 155, 38, 0.32)';
      for (const pt of lineCells) {
        const half = Math.floor(brushSize / 2);
        ctx.fillRect(
          originX + (pt.col - half) * zoom,
          originY + (pt.row - half) * zoom,
          brushSize * zoom,
          brushSize * zoom
        );
      }
    } else if (hoverCell && activeTool === 'rect' && dragStart) {
      const rectSel = normalizeRect(dragStart, hoverCell);
      ctx.fillStyle = 'rgba(217, 155, 38, 0.25)';
      ctx.fillRect(
        originX + rectSel.x0 * zoom,
        originY + rectSel.y0 * zoom,
        (rectSel.x1 - rectSel.x0 + 1) * zoom,
        (rectSel.y1 - rectSel.y0 + 1) * zoom
      );
      ctx.strokeStyle = '#d99b26';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        originX + rectSel.x0 * zoom + 0.5,
        originY + rectSel.y0 * zoom + 0.5,
        (rectSel.x1 - rectSel.x0 + 1) * zoom - 1,
        (rectSel.y1 - rectSel.y0 + 1) * zoom - 1
      );
    } else if (hoverCell) {
      const isBrushy = activeTool === 'brush' || activeTool === 'eraser';
      const sz = isBrushy ? brushSize : 1;
      const half = Math.floor(sz / 2);
      ctx.strokeStyle = '#d99b26';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        originX + (hoverCell.col - half) * zoom + 0.5,
        originY + (hoverCell.row - half) * zoom + 0.5,
        sz * zoom - 1,
        sz * zoom - 1
      );
    }

    // Active selection rectangle
    if (selectionRect) {
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      const sx = originX + selectionRect.x0 * zoom;
      const sy = originY + selectionRect.y0 * zoom;
      const sw = (selectionRect.x1 - selectionRect.x0 + 1) * zoom;
      const sh = (selectionRect.y1 - selectionRect.y0 + 1) * zoom;
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
      ctx.restore();
    }

    // Rulers
    if (overlays.showRulers) {
      ctx.save();
      ctx.fillStyle = '#111820';
      ctx.fillRect(0, 0, width, RULER_SIZE);
      ctx.fillRect(0, 0, RULER_SIZE, height);
      ctx.strokeStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(0, RULER_SIZE + 0.5);
      ctx.lineTo(width, RULER_SIZE + 0.5);
      ctx.moveTo(RULER_SIZE + 0.5, 0);
      ctx.lineTo(RULER_SIZE + 0.5, height);
      ctx.stroke();

      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = zoom < 16 ? 5 : zoom < 22 ? 2 : 1;

      for (let c = 0; c < cols; c += step) {
        const cx = originX + c * zoom + zoom / 2;
        if (cx < RULER_SIZE || cx > width) continue;
        ctx.fillStyle = hoverCell?.col === c ? '#d99b26' : '#64748b';
        ctx.fillText(String(c), cx, RULER_SIZE / 2 + 0.5);
      }
      for (let r = 0; r < rows; r += step) {
        const cy = originY + r * zoom + zoom / 2;
        if (cy < RULER_SIZE || cy > height) continue;
        ctx.fillStyle = hoverCell?.row === r ? '#d99b26' : '#64748b';
        ctx.fillText(String(r), RULER_SIZE / 2, cy + 0.5);
      }

      ctx.fillStyle = '#111820';
      ctx.fillRect(0, 0, RULER_SIZE, RULER_SIZE);
      ctx.restore();
    }
  }, [
    displayGrid,
    cols,
    rows,
    zoom,
    pan,
    overlays,
    hoverCell,
    activeTool,
    brushSize,
    dragStart,
    selectionRect,
    selectedPrefabId,
    prefabMirrorX,
    snapshot,
    room,
    spawnOccurrences,
  ]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => drawCanvas());
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawCanvas]);

  const cellFromPointer = (clientX: number, clientY: number): CellCoord | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const rulerOff = overlays.showRulers ? RULER_SIZE : 0;
    const originX = pan.x + rulerOff * 0.5;
    const originY = pan.y + rulerOff * 0.5;
    const col = Math.floor((clientX - rect.left - originX) / zoom);
    const row = Math.floor((clientY - rect.top - originY) / zoom);
    if (row < 0 || row >= rows || col < 0 || col >= (displayGrid[row]?.length ?? 0)) {
      return null;
    }
    return { col, row };
  };

  const handleSingleDown = (e: PointerEvent) => {
    const cell = cellFromPointer(e.clientX, e.clientY);
    if (!cell) return;

    // Right click eyedropper
    if (e.button === 2) {
      const ch = room.grid[cell.row]?.[cell.col];
      if (ch) onCharChange(ch);
      return;
    }

    if (activeTool === 'eyedropper') {
      const ch = room.grid[cell.row]?.[cell.col];
      if (ch) {
        onCharChange(ch);
        onToolChange('brush');
      }
      return;
    }

    if (activeTool === 'fill') {
      const next = floodFill(room.grid, cell.col, cell.row, activeChar);
      if (next !== room.grid) onCommitGrid(next, 'Flood fill');
      return;
    }

    if (activeTool === 'prefab') {
      const prefab = snapshot.stairPrefabs[selectedPrefabId];
      if (!prefab) return;
      const next = stampGridRows(room.grid, cell.col, cell.row, prefab.grid, {
        mirrorX: prefabMirrorX,
      });
      if (next !== room.grid) onCommitGrid(next, `Stamp ${prefab.code}`);
      return;
    }

    if (activeTool === 'brush' || activeTool === 'eraser') {
      const paintChar = activeTool === 'eraser' ? '.' : activeChar;
      isPaintingRef.current = true;
      const next = applyBrush(room.grid, cell.col, cell.row, paintChar, brushSize);
      workingGridRef.current = next;
      setPreviewGrid(next);
      return;
    }

    if (activeTool === 'rect' || activeTool === 'line' || activeTool === 'select') {
      setDragStart(cell);
    }
  };

  const handleSingleMove = (e: PointerEvent) => {
    const cell = cellFromPointer(e.clientX, e.clientY);
    setHoverCell(cell);

    if (isPaintingRef.current && cell && (activeTool === 'brush' || activeTool === 'eraser')) {
      const paintChar = activeTool === 'eraser' ? '.' : activeChar;
      const next = applyBrush(workingGridRef.current, cell.col, cell.row, paintChar, brushSize);
      if (next !== workingGridRef.current) {
        workingGridRef.current = next;
        setPreviewGrid(next);
      }
    } else if (dragStart && cell && activeTool === 'select') {
      setSelectionRect(normalizeRect(dragStart, cell));
    }
  };

  const handleSingleUp = (e: PointerEvent) => {
    if (isPaintingRef.current) {
      isPaintingRef.current = false;
      const finalGrid = workingGridRef.current;
      setPreviewGrid(null);
      if (finalGrid !== room.grid) {
        onCommitGrid(finalGrid, activeTool === 'eraser' ? 'Erase cells' : 'Paint cells');
      }
      return;
    }

    const cell = cellFromPointer(e.clientX, e.clientY) ?? hoverCell;
    if (dragStart && cell) {
      if (activeTool === 'rect') {
        const next = applyRect(room.grid, dragStart, cell, activeChar, !e.shiftKey);
        if (next !== room.grid) onCommitGrid(next, 'Draw rectangle');
      } else if (activeTool === 'line') {
        const next = applyLine(room.grid, dragStart, cell, activeChar, brushSize);
        if (next !== room.grid) onCommitGrid(next, 'Draw line');
      } else if (activeTool === 'select') {
        setSelectionRect(normalizeRect(dragStart, cell));
      }
      setDragStart(null);
    }
  };

  const cancelActiveEdit = () => {
    if (isPaintingRef.current) {
      isPaintingRef.current = false;
      workingGridRef.current = room.grid;
      setPreviewGrid(null);
    }
    setDragStart(null);
  };

  usePanZoomGestures({
    targetRef: canvasRef,
    pan,
    zoom,
    minZoom: 10,
    maxZoom: 48,
    wheelZoomFactor: 1.12,
    zoomDecimals: 0,
    singlePointerPan: interactionMode === 'pan',
    setPan,
    setZoom,
    onPinchStart: cancelActiveEdit,
    onSingleDown: handleSingleDown,
    onSingleMove: handleSingleMove,
    onSingleUp: handleSingleUp,
    onSingleCancel: cancelActiveEdit,
    onHover: (cx, cy) => setHoverCell(cellFromPointer(cx, cy)),
    onHoverLeave: () => setHoverCell(null),
  });

  // Live validation for inline Text ASCII mode
  const asciiStats = useMemo(() => {
    const lines = asciiDraft.replace(/\r\n/g, '\n').split('\n');
    const nonEmpty = lines.filter((l) => l.length > 0);
    const firstLen = lines[0]?.length ?? 0;
    const mismatched = lines.filter((l) => l.length > 0 && l.length !== firstLen).length;
    const isDirty = asciiDraft !== room.grid.join('\n');
    return { rowCount: nonEmpty.length, colCount: firstLen, mismatched, isDirty };
  }, [asciiDraft, room.grid]);

  const insertAsciiChar = (ch: string) => {
    const el = textareaRef.current;
    if (!el) {
      setAsciiDraft((prev) => prev + ch);
      return;
    }
    const start = el.selectionStart ?? asciiDraft.length;
    const end = el.selectionEnd ?? asciiDraft.length;
    const next = asciiDraft.slice(0, start) + ch + asciiDraft.slice(end);
    setAsciiDraft(next);
    setAsciiError('');
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  };

  const handleApplyAscii = () => {
    const res = parseRawAscii(asciiDraft);
    if (res.error) {
      setAsciiError(res.error);
      return;
    }
    setAsciiError('');
    onCommitGrid(res.grid, 'Text ASCII edit');
  };

  const hoverInfo = useMemo(() => {
    if (!hoverCell) return null;
    const ch = displayGrid[hoverCell.row]?.[hoverCell.col];
    if (!ch) return null;
    const tile = resolveTileForRoom(snapshot, room, ch);
    const vis = getCellVisual(ch, tile);
    const occ = spawnOccurrences.get(`${hoverCell.col},${hoverCell.row}`);
    const enemy =
      occ !== undefined ? resolveEnemyAtRoomCell(snapshot, room, ch, occ) : undefined;
    return { ch, tile, vis, occ, enemy };
  }, [hoverCell, displayGrid, snapshot, room, spawnOccurrences]);

  const tools: Array<{ id: GridTool; label: string; key: string; icon: React.ReactNode }> = [
    { id: 'brush', label: 'Brush', key: 'B', icon: <Pencil className="w-3.5 h-3.5" /> },
    { id: 'line', label: 'Line', key: 'L', icon: <Minus className="w-3.5 h-3.5 -rotate-45" /> },
    { id: 'rect', label: 'Rect', key: 'R', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'fill', label: 'Fill', key: 'F', icon: <PaintBucket className="w-3.5 h-3.5" /> },
    { id: 'eraser', label: 'Erase', key: 'E', icon: <Eraser className="w-3.5 h-3.5" /> },
    { id: 'eyedropper', label: 'Pick', key: 'I', icon: <Pipette className="w-3.5 h-3.5" /> },
    { id: 'select', label: 'Select', key: 'S', icon: <BoxSelect className="w-3.5 h-3.5" /> },
    { id: 'prefab', label: 'Stair', key: 'P', icon: <TrendingUp className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0b1117]">
      {/* Contextual Tool Strip */}
      <div className="px-3 lg:px-4 py-1.5 lg:py-2 border-b border-[#1e293b] bg-[#111820] flex items-center justify-between gap-2.5 overflow-x-auto shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          {/* Pan / Edit / Text Mode Switcher */}
          <div className="flex items-center gap-0.5 bg-[#0b1117] border border-[#2d3d52] p-0.5 rounded-md shrink-0" role="group" aria-label="Grid interaction mode">
            {(
              [
                { id: 'pan', label: 'Pan', icon: <Hand className="w-3.5 h-3.5" /> },
                { id: 'edit', label: 'Edit', icon: <Pencil className="w-3.5 h-3.5" /> },
                { id: 'text', label: 'Text', icon: <Code2 className="w-3.5 h-3.5" /> },
              ] as Array<{ id: GridInteractionMode; label: string; icon: React.ReactNode }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onInteractionModeChange(m.id)}
                className={`min-h-[38px] lg:min-h-0 flex items-center gap-1.5 px-3 lg:px-2.5 py-1.5 lg:py-1 text-xs lg:text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  interactionMode === m.id
                    ? 'bg-[#d99b26] text-[#0b1117] font-semibold'
                    : 'text-[#9aa9bc] hover:text-[#e6edf3]'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {interactionMode === 'edit' && (
            <>
              <div className="flex items-center gap-0.5 bg-[#0b1117] border border-[#1e293b] p-0.5 rounded">
                {tools.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onToolChange(t.id)}
                    title={`${t.label} (${t.key})`}
                    className={`min-h-[36px] min-w-[36px] lg:min-h-0 lg:min-w-0 flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      activeTool === t.id
                        ? 'bg-[#1d2a3a] text-[#d99b26]'
                        : 'text-[#9aa9bc] hover:text-[#e6edf3]'
                    }`}
                  >
                    {t.icon}
                    <span className="hidden xl:inline">{t.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 pl-1 border-l border-[#1e293b]">
                <span className="text-[10px] text-[#8b99aa] mr-1">Size</span>
                <button
                  type="button"
                  onClick={() => onBrushSizeChange(Math.max(1, brushSize - 1))}
                  className="p-1.5 lg:p-1 rounded bg-[#0b1117] border border-[#1e293b] text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
                  aria-label="Decrease brush size"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-5 text-center font-mono-tabular text-xs text-[#e6edf3]">
                  {brushSize}
                </span>
                <button
                  type="button"
                  onClick={() => onBrushSizeChange(Math.min(5, brushSize + 1))}
                  className="p-1.5 lg:p-1 rounded bg-[#0b1117] border border-[#1e293b] text-[#9aa9bc] hover:text-[#e6edf3] cursor-pointer"
                  aria-label="Increase brush size"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {interactionMode !== 'text' && (
            <div className="flex items-center gap-1">
              {(
                [
                  ['showRulers', 'Rulers'],
                  ['showGrid', 'Grid'],
                  ['showCollision', 'Collision'],
                  ['showDoors', 'Doors'],
                  ['showSpawnOrder', 'Spawns'],
                ] as Array<[keyof OverlayFlags, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onToggleOverlay(key)}
                  className={`px-2 py-1 text-[11px] rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    overlays[key]
                      ? 'bg-[#1d2a3a] border-[#2d3d52] text-[#e6edf3]'
                      : 'bg-transparent border-transparent text-[#8b99aa] hover:text-[#e6edf3]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1 pl-2 border-l border-[#1e293b]">
            <button
              type="button"
              onClick={() => setResizeOpen(true)}
              className="flex items-center gap-1 px-2.5 lg:px-2 py-1.5 lg:py-1 text-[11px] rounded bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] text-[#cbd5e1] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              Resize
            </button>
            {isModified && (
              <button
                type="button"
                onClick={onResetRoom}
                className="flex items-center gap-1 px-2.5 lg:px-2 py-1.5 lg:py-1 text-[11px] rounded bg-[#16202c] hover:bg-[#2d1b1b] border border-[#2d3d52] text-[#f59e0b] whitespace-nowrap shrink-0 cursor-pointer"
                title="Revert room to baseline"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Room Heading Bar */}
      <div className="px-3 lg:px-4 py-1.5 border-b border-[#1e293b] bg-[#0e141c] flex items-center justify-between gap-4 text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="font-mono-tabular text-[#d99b26] font-semibold shrink-0">
            {room.coord}
          </span>
          <span aria-hidden="true" className="text-[#475569]">·</span>
          <span className="font-semibold text-[#e6edf3] truncate">{room.title}</span>
          <span aria-hidden="true" className="text-[#475569]">·</span>
          <span className="font-mono-tabular text-[11px] text-[#8b99aa] shrink-0">
            {cols}×{rows}
          </span>
          {isModified && (
            <>
              <span aria-hidden="true" className="text-[#475569]">·</span>
              <span className="text-[11px] text-[#d99b26] shrink-0">Modified</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#8b99aa] font-mono-tabular whitespace-nowrap shrink-0">
          {hoverCell && hoverInfo && interactionMode !== 'text' ? (
            <>
              <span className="text-[#e6edf3]">
                ({hoverCell.col}, {hoverCell.row})
              </span>
              <span aria-hidden="true">·</span>
              <span style={{ color: hoverInfo.vis.fg }}>'{hoverInfo.ch}'</span>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-[#cbd5e1] max-w-[180px] truncate hidden sm:inline">
                {hoverInfo.enemy?.enemyType
                  ? `${hoverInfo.enemy.enemyType} #${hoverInfo.occ} (${hoverInfo.enemy.source})`
                  : hoverInfo.tile?.id ?? hoverInfo.vis.label}
              </span>
            </>
          ) : (
            <span className="font-sans text-[#64748b] hidden sm:inline">
              {interactionMode === 'pan' && 'Drag to pan · Pinch to zoom'}
              {interactionMode === 'edit' && 'Tap/drag to edit · Two-finger pinch to zoom'}
              {interactionMode === 'text' && 'Keyboard ASCII mode · Apply to commit'}
            </span>
          )}
        </div>
      </div>

      {/* Main Content: Visual Canvas OR Inline Text ASCII Editor */}
      {interactionMode === 'text' ? (
        <div className="flex-1 min-h-0 flex flex-col bg-[#0b1117]">
          {/* Quick character insert bar */}
          <div className="px-3 py-2 border-b border-[#1e293b] bg-[#0e141c] flex items-center gap-1.5 overflow-x-auto shrink-0">
            <span className="text-[11px] text-[#8b99aa] whitespace-nowrap shrink-0 mr-1">
              Insert:
            </span>
            {Array.from(new Set([activeChar, ...QUICK_ASCII_CHARS])).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => insertAsciiChar(ch)}
                className="min-w-[38px] min-h-[38px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center rounded border border-[#2d3d52] bg-[#16202c] hover:bg-[#1d2a3a] active:bg-[#263649] font-mono-tabular text-sm lg:text-xs font-semibold text-[#e6edf3] shrink-0 cursor-pointer"
                title={`Insert '${ch}'`}
              >
                {ch}
              </button>
            ))}
          </div>

          {/* Monospace keyboard editor */}
          <div className="flex-1 min-h-0 p-3 flex flex-col gap-2">
            <textarea
              ref={textareaRef}
              value={asciiDraft}
              onChange={(e) => {
                setAsciiDraft(e.target.value);
                setAsciiError('');
              }}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              className="w-full flex-1 min-h-0 p-3 font-mono-tabular text-base lg:text-xs leading-6 lg:leading-5 bg-[#0e141c] border border-[#2d3d52] rounded-md text-[#e6edf3] whitespace-pre overflow-auto resize-none focus:border-[#d99b26]"
              aria-label="Room ASCII grid text editor"
            />
            {asciiError && (
              <p className="text-xs text-[#f87171]">{asciiError}</p>
            )}
          </div>

          {/* Sticky Action Footer */}
          <div className="px-3 lg:px-4 py-2.5 border-t border-[#1e293b] bg-[#111820] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="text-[11px] font-mono-tabular text-[#8b99aa]">
              <span>
                {asciiStats.colCount}×{asciiStats.rowCount}
              </span>
              {asciiStats.mismatched > 0 ? (
                <span className="ml-2 text-[#f59e0b]">
                  · {asciiStats.mismatched} mismatched row(s)
                </span>
              ) : (
                <span className="ml-2 text-[#4ade80]">
                  · Aligned
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {asciiStats.isDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setAsciiDraft(room.grid.join('\n'));
                    setAsciiError('');
                  }}
                  className="min-h-[40px] lg:min-h-0 px-3 py-1.5 text-xs bg-[#16202c] hover:bg-[#1d2a3a] border border-[#2d3d52] text-[#cbd5e1] rounded cursor-pointer"
                >
                  Discard
                </button>
              )}
              <button
                type="button"
                disabled={!asciiStats.isDirty}
                onClick={handleApplyAscii}
                className="min-h-[40px] lg:min-h-0 px-4 py-1.5 text-xs font-semibold bg-[#d99b26] hover:bg-[#e6a932] disabled:opacity-40 text-[#0b1117] rounded cursor-pointer"
              >
                Apply Grid
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="flex-1 relative min-h-0 overflow-hidden">
          <canvas
            ref={canvasRef}
            onContextMenu={(e) => e.preventDefault()}
            className={`w-full h-full block touch-none ${
              interactionMode === 'pan'
                ? 'cursor-grab active:cursor-grabbing'
                : activeTool === 'eyedropper'
                ? 'cursor-crosshair'
                : 'cursor-cell'
            }`}
          />
        </div>
      )}

      {resizeOpen && (
        <ResizeGridModal
          cols={cols}
          rows={rows}
          onClose={() => setResizeOpen(false)}
          onApply={(c, r, anchor, fillChar) => {
            const next = resizeGrid(room.grid, c, r, anchor, fillChar);
            onCommitGrid(next, `Resize to ${c}×${r}`);
            setResizeOpen(false);
          }}
        />
      )}
    </div>
  );
}

function ResizeGridModal({
  cols,
  rows,
  onClose,
  onApply,
}: {
  cols: number;
  rows: number;
  onClose: () => void;
  onApply: (cols: number, rows: number, anchor: ResizeAnchor, fillChar: string) => void;
}) {
  const [nextCols, setNextCols] = useState(cols);
  const [nextRows, setNextRows] = useState(rows);
  const [anchor, setAnchor] = useState<ResizeAnchor>('center');
  const [fillChar, setFillChar] = useState('.');

  const anchors: ResizeAnchor[] = [
    'top-left',
    'top',
    'top-right',
    'left',
    'center',
    'right',
    'bottom-left',
    'bottom',
    'bottom-right',
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-sm bg-[#111820] border border-[#2d3d52] rounded-lg max-h-[90vh] overflow-y-auto">
        <div className="px-4 py-3 border-b border-[#1e293b] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#e6edf3]">Resize Room Grid</h3>
          <button type="button" onClick={onClose} className="text-[#8b99aa] hover:text-[#e6edf3] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-[#8b99aa] space-y-1">
              <span>Columns (4–80)</span>
              <input
                type="number"
                min={4}
                max={80}
                value={nextCols}
                onChange={(e) => setNextCols(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
              />
            </label>
            <label className="text-xs text-[#8b99aa] space-y-1">
              <span>Rows (4–60)</span>
              <input
                type="number"
                min={4}
                max={60}
                value={nextRows}
                onChange={(e) => setNextRows(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-[#8b99aa]">Anchor</span>
            <div className="grid grid-cols-3 gap-1 w-36">
              {anchors.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAnchor(a)}
                  className={`h-8 rounded border text-[10px] font-mono-tabular transition-colors cursor-pointer ${
                    anchor === a
                      ? 'bg-[#d99b26] border-[#d99b26] text-[#0b1117] font-semibold'
                      : 'bg-[#0b1117] border-[#1e293b] text-[#8b99aa] hover:bg-[#16202c]'
                  }`}
                >
                  {anchor === a ? '●' : '·'}
                </button>
              ))}
            </div>
          </div>

          <label className="text-xs text-[#8b99aa] flex items-center gap-3">
            <span>Fill Character</span>
            <input
              type="text"
              maxLength={1}
              value={fillChar}
              onChange={(e) => setFillChar(e.target.value || '.')}
              className="w-12 text-center px-2 py-1 text-xs font-mono-tabular bg-[#0b1117] border border-[#2d3d52] rounded text-[#e6edf3]"
            />
          </label>
        </div>
        <div className="px-4 py-3 border-t border-[#1e293b] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-[#cbd5e1] hover:text-[#e6edf3] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onApply(nextCols, nextRows, anchor, fillChar)}
            className="px-4 py-1.5 text-xs font-semibold bg-[#d99b26] hover:bg-[#e6a932] text-[#0b1117] rounded cursor-pointer"
          >
            Resize
          </button>
        </div>
      </div>
    </div>
  );
}
