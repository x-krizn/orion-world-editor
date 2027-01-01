/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { getCellVisual, type GlyphOverridesLike } from './palette';
import type { ComposedWorldLayer, PlacedRoomRect } from './worldComposer';

interface SeamContextPreviewProps {
  layer: ComposedWorldLayer;
  room: PlacedRoomRect;
  liveLines: string[];
  padTiles?: number;
  glyphOverrides?: GlyphOverridesLike;
  className?: string;
}

export function SeamContextPreview({
  layer,
  room,
  liveLines,
  padTiles = 10,
  glyphOverrides,
  className = '',
}: SeamContextPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  const [fontReadyRev, setFontReadyRev] = useState(0);
  const [customZoom, setCustomZoom] = useState<number | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Reset manual zoom/pan whenever switching rooms
  useEffect(() => {
    setCustomZoom(null);
    setPan({ x: 0, y: 0 });
  }, [room.key, room.coord]);

  // Wait for UnifontExMono so bitmap strokes paint sharply
  useEffect(() => {
    let active = true;
    const fonts = document.fonts;
    if (!fonts?.load) return;
    fonts
      .load('400 16px "UnifontExMono"')
      .then(() => {
        if (active) setFontReadyRev((v) => v + 1);
      })
      .catch(() => {
        // Fallback monospace font stays active
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      setContainerSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const colorTables = useMemo(() => {
    const bg: string[] = new Array(128);
    const fg: string[] = new Array(128);
    for (let code = 0; code < 128; code++) {
      if (code === 0 || code === 32) {
        bg[code] = '';
        fg[code] = '';
        continue;
      }
      const visual = getCellVisual(String.fromCharCode(code), undefined, glyphOverrides);
      bg[code] = visual.bg;
      fg[code] = visual.fg;
    }
    return { bg, fg };
  }, [glyphOverrides]);

  const liveStats = useMemo(() => {
    const h = Math.max(1, liveLines.length);
    const w = Math.max(1, ...liveLines.map((l) => l.length));
    return { w, h };
  }, [liveLines]);

  const windowBounds = useMemo(() => {
    const activeW = Math.max(room.rawW, liveStats.w);
    const activeH = Math.max(room.rawH, liveStats.h);
    const winX0 = Math.max(0, room.rawX - padTiles);
    const winY0 = Math.max(0, room.rawY - padTiles);
    const winX1 = Math.min(layer.width, room.rawX + activeW + padTiles);
    const winY1 = Math.min(layer.height, room.rawY + activeH + padTiles);
    return { activeW, activeH, winX0, winY0, winX1, winY1 };
  }, [layer.width, layer.height, room.rawX, room.rawY, room.rawW, room.rawH, liveStats, padTiles]);

  const fitCellSize = useMemo(() => {
    const vw = containerSize.w;
    const vh = containerSize.h;
    if (vw <= 0 || vh <= 0) return 8;
    const winW = Math.max(1, windowBounds.winX1 - windowBounds.winX0);
    const winH = Math.max(1, windowBounds.winY1 - windowBounds.winY0);
    return Math.max(3, Math.min(20, Math.min((vw - 12) / winW, (vh - 12) / winH)));
  }, [containerSize, windowBounds]);

  const cellSize = customZoom ?? fitCellSize;

  const borderingRooms = useMemo(() => {
    const { winX0, winY0, winX1, winY1 } = windowBounds;
    const names: string[] = [];
    const seen = new Set<string>();
    for (const r of layer.rooms) {
      if (r.key === room.key && r.coord === room.coord) continue;
      if (r.rawX < winX1 && r.rawX + r.rawW > winX0 && r.rawY < winY1 && r.rawY + r.rawH > winY0) {
        if (!seen.has(r.title)) {
          seen.add(r.title);
          names.push(r.title);
        }
      }
    }
    return names;
  }, [layer.rooms, room.key, room.coord, windowBounds]);

  const handleStepZoom = (delta: number) => {
    const next = Math.max(4, Math.min(28, Math.round((cellSize + delta) * 2) / 2));
    setCustomZoom(next);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y };
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    setPan({ x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) });
  };
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const vw = containerSize.w;
    const vh = containerSize.h;
    if (!canvas || vw <= 0 || vh <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(vw * dpr);
    const targetH = Math.floor(vh * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#090e14';
    ctx.fillRect(0, 0, vw, vh);

    const { activeW, activeH, winX0, winY0, winX1, winY1 } = windowBounds;
    const winW = Math.max(1, winX1 - winX0);
    const winH = Math.max(1, winY1 - winY0);

    const offsetX = Math.floor((vw - winW * cellSize) / 2 + pan.x);
    const offsetY = Math.floor((vh - winH * cellSize) / 2 + pan.y);

    const drawGlyphs = cellSize >= 5.5;
    const { bg, fg } = colorTables;
    const { width, cells } = layer;

    const drawCellAt = (col: number, row: number, code: number) => {
      if (code === 0 || code === 32) return;
      const x = offsetX + (col - winX0) * cellSize;
      const y = offsetY + (row - winY0) * cellSize;
      if (x + cellSize < -2 || y + cellSize < -2 || x > vw + 2 || y > vh + 2) return;
      const bgColor =
        code < 128
          ? bg[code]
          : getCellVisual(String.fromCharCode(code), undefined, glyphOverrides).bg;
      if (bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(x, y, cellSize + 0.25, cellSize + 0.25);
      }
      if (drawGlyphs) {
        const fgColor =
          code < 128
            ? fg[code]
            : getCellVisual(String.fromCharCode(code), undefined, glyphOverrides).fg;
        ctx.fillStyle = fgColor;
        ctx.fillText(String.fromCharCode(code), x + cellSize * 0.5, y + cellSize * 0.5);
      }
    };

    const fontSize = Math.max(6, Math.min(22, Math.round(cellSize * 0.82)));
    if (drawGlyphs) {
      ctx.font = `400 ${fontSize}px "UnifontExMono", "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    // 1. Connected surrounding context (read-only, dimmed)
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (let r = winY0; r < winY1; r++) {
      const rowBase = r * width;
      for (let c = winX0; c < winX1; c++) {
        if (c >= room.rawX && c < room.rawX + activeW && r >= room.rawY && r < room.rawY + activeH) {
          continue;
        }
        drawCellAt(c, r, cells[rowBase + c]);
      }
    }
    ctx.restore();

    // 2. Subtle fill under live editable room region
    const rx = offsetX + (room.rawX - winX0) * cellSize;
    const ry = offsetY + (room.rawY - winY0) * cellSize;
    ctx.fillStyle = '#0b1117';
    ctx.fillRect(rx, ry, liveStats.w * cellSize, liveStats.h * cellSize);

    // 3. Live editable room content at full opacity
    for (let lr = 0; lr < liveLines.length; lr++) {
      const line = liveLines[lr] ?? '';
      const worldR = room.rawY + lr;
      if (worldR < winY0 || worldR >= winY1) continue;
      for (let lc = 0; lc < line.length; lc++) {
        const worldC = room.rawX + lc;
        if (worldC < winX0 || worldC >= winX1) continue;
        drawCellAt(worldC, worldR, line.charCodeAt(lc));
      }
    }

    // 4. Dashed outline if live room size differs from baseline placed room
    if (liveStats.w !== room.rawW || liveStats.h !== room.rawH) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        rx + 0.5,
        ry + 0.5,
        Math.max(0, room.rawW * cellSize - 1),
        Math.max(0, room.rawH * cellSize - 1)
      );
      ctx.restore();
    }

    // Highlight active editable room boundary in amber
    ctx.save();
    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 1.75;
    ctx.strokeRect(
      rx + 0.5,
      ry + 0.5,
      Math.max(0, liveStats.w * cellSize - 1),
      Math.max(0, liveStats.h * cellSize - 1)
    );
    ctx.restore();

    // Subtle labels for directly visible neighboring rooms
    ctx.save();
    ctx.font = '600 10px "Manrope", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const neighbor of layer.rooms) {
      if (neighbor.key === room.key && neighbor.coord === room.coord) continue;
      const nx0 = Math.max(winX0, neighbor.rawX);
      const ny0 = Math.max(winY0, neighbor.rawY);
      const nx1 = Math.min(winX1, neighbor.rawX + neighbor.rawW);
      const ny1 = Math.min(winY1, neighbor.rawY + neighbor.rawH);
      if (nx1 <= nx0 || ny1 <= ny0) continue;

      const px = offsetX + (nx0 - winX0) * cellSize + 3;
      const py = offsetY + (ny0 - winY0) * cellSize + 3;
      if (px > vw || py > vh || px < -140 || py < -20) continue;
      const label = neighbor.title.length > 22 ? `${neighbor.title.slice(0, 21)}…` : neighbor.title;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(9, 14, 20, 0.8)';
      ctx.fillRect(px - 2, py - 1, tw + 4, 13);
      ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.fillText(label, px, py + 1);
    }
    ctx.restore();
  }, [layer, room, liveLines, liveStats, windowBounds, cellSize, pan, containerSize, colorTables, fontReadyRev]);

  return (
    <div className={`flex flex-col min-h-0 bg-[#090e14] border border-[#1e293b] rounded-lg overflow-hidden ${className}`}>
      <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-[#0d141d] border-b border-[#1e293b] text-[11px] text-[#8b9bb0] shrink-0">
        <span className="truncate min-w-0">
          <span className="inline-block w-2 h-2 mr-1.5 align-middle border border-[#d99b26] bg-[#d99b26]/20" />
          {borderingRooms.length > 0
            ? `Bordering: ${borderingRooms.join(', ')}`
            : `Editable center · ±${padTiles}t seam`}
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleStepZoom(-2)}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-[#1e293b] text-[#cbd5e1]"
            title="Zoom out seam preview"
            aria-label="Zoom out seam preview"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="w-10 text-center tabular-nums text-[10px] text-[#cbd5e1]">
            {Math.round(cellSize)}px
          </span>
          <button
            type="button"
            onClick={() => handleStepZoom(2)}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-[#1e293b] text-[#cbd5e1]"
            title="Zoom in seam preview"
            aria-label="Zoom in seam preview"
          >
            <Plus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomZoom(12);
              setPan({ x: 0, y: 0 });
            }}
            className="px-1.5 h-6 rounded text-[10px] font-medium hover:bg-[#1e293b] text-[#d99b26]"
            title="Zoom to readable ASCII glyph size"
          >
            ASCII
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomZoom(null);
              setPan({ x: 0, y: 0 });
            }}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-[#1e293b] text-[#8b9bb0] hover:text-[#e6edf3]"
            title="Fit seam preview"
            aria-label="Fit seam preview"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
      </div>
      <div
        ref={containerRef}
        className="relative flex-1 min-h-[120px] w-full overflow-hidden cursor-grab active:cursor-grabbing select-none"
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>
    </div>
  );
}
