/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePanZoomGestures, type PanState } from './hooks/usePanZoomGestures';
import { getCellVisual, type GlyphOverridesLike } from './palette';
import type { ComposedWorldLayer, PlacedRoomRect } from './worldComposer';

interface AsciiWorldCanvasProps {
  layer: ComposedWorldLayer;
  pan: PanState;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  selectedRoomKey: string | null;
  selectedRoomCoord?: string | null;
  interactionMode?: 'pan' | 'move';
  glyphOverrides?: GlyphOverridesLike;
  setPan: React.Dispatch<React.SetStateAction<PanState>>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  onSelectRoom: (room: PlacedRoomRect | null) => void;
  onMoveRoom?: (room: PlacedRoomRect, nextLogicalX: number, nextLogicalY: number) => void;
  onViewportSize: (w: number, h: number) => void;
}

interface DragState {
  room: PlacedRoomRect;
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
  curX: number;
  curY: number;
  snapped: boolean;
  isPanningVoid: boolean;
  moved: boolean;
}

const SNAP_THRESHOLD = 2;

export function AsciiWorldCanvas({
  layer,
  pan,
  zoom,
  minZoom,
  maxZoom,
  selectedRoomKey,
  selectedRoomCoord = null,
  interactionMode = 'pan',
  glyphOverrides,
  setPan,
  setZoom,
  onSelectRoom,
  onMoveRoom,
  onViewportSize,
}: AsciiWorldCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const dragRef = useRef<DragState | null>(null);
  const [dragGhost, setDragGhost] = useState<{
    room: PlacedRoomRect;
    x: number;
    y: number;
    snapped: boolean;
  } | null>(null);
  const [fontReadyRev, setFontReadyRev] = useState(0);

  // Repaint the canvas as soon as UnifontExMono finishes loading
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

  const hitTestRoom = (clientX: number, clientY: number): PlacedRoomRect | null => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const tx = Math.floor((clientX - rect.left - pan.x) / zoom);
    const ty = Math.floor((clientY - rect.top - pan.y) / zoom);

    if (tx < 0 || ty < 0 || tx >= layer.width || ty >= layer.height) {
      return null;
    }

    let best: PlacedRoomRect | null = null;
    let bestArea = Infinity;
    for (const room of layer.rooms) {
      if (tx >= room.x && tx < room.x + room.w && ty >= room.y && ty < room.y + room.h) {
        const area = room.w * room.h;
        if (area < bestArea) {
          best = room;
          bestArea = area;
        }
      }
    }
    return best;
  };

  const snapPosition = (
    room: PlacedRoomRect,
    rawX: number,
    rawY: number
  ): { x: number; y: number; snapped: boolean } => {
    let bestX = rawX;
    let bestY = rawY;
    let bestDx = SNAP_THRESHOLD + 1;
    let bestDy = SNAP_THRESHOLD + 1;

    for (const other of layer.rooms) {
      if (other.key === room.key && other.coord === room.coord) continue;
      // Ignore very distant rooms
      if (
        other.x + other.w < rawX - 60 ||
        other.x > rawX + room.w + 60 ||
        other.y + other.h < rawY - 60 ||
        other.y > rawY + room.h + 60
      ) {
        continue;
      }

      const xCandidates = [
        other.x, // align left
        other.x + other.w, // flush east of other
        other.x - room.w, // flush west of other
        other.x + other.w - room.w, // align right
      ];
      for (const cx of xCandidates) {
        const d = Math.abs(cx - rawX);
        if (d < bestDx) {
          bestDx = d;
          bestX = cx;
        }
      }

      const yCandidates = [
        other.y, // align top
        other.y + other.h, // flush south of other
        other.y - room.h, // flush north of other
        other.y + other.h - room.h, // align bottom
      ];
      for (const cy of yCandidates) {
        const d = Math.abs(cy - rawY);
        if (d < bestDy) {
          bestDy = d;
          bestY = cy;
        }
      }
    }

    const snappedX = bestDx <= SNAP_THRESHOLD;
    const snappedY = bestDy <= SNAP_THRESHOLD;
    return {
      x: snappedX ? bestX : rawX,
      y: snappedY ? bestY : rawY,
      snapped: snappedX || snappedY,
    };
  };

  const handleTap = (clientX: number, clientY: number) => {
    onSelectRoom(hitTestRoom(clientX, clientY));
  };

  const handleSingleDown = (e: PointerEvent) => {
    const hit = hitTestRoom(e.clientX, e.clientY);
    if (!hit || hit.isGenerated || hit.layer === 'procedural') {
      // Allow dragging empty space to pan even in Move mode
      dragRef.current = {
        room: hit ?? layer.rooms[0],
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        curX: 0,
        curY: 0,
        snapped: false,
        isPanningVoid: true,
        moved: false,
      };
      return;
    }

    onSelectRoom(hit);
    dragRef.current = {
      room: hit,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      curX: hit.x,
      curY: hit.y,
      snapped: false,
      isPanningVoid: false,
      moved: false,
    };
    setDragGhost({ room: hit, x: hit.x, y: hit.y, snapped: false });
  };

  const handleSingleMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dxPx = e.clientX - d.startClientX;
    const dyPx = e.clientY - d.startClientY;
    if (!d.moved && Math.hypot(dxPx, dyPx) > 4) {
      d.moved = true;
    }
    if (!d.moved) return;

    if (d.isPanningVoid) {
      setPan({ x: d.startPanX + dxPx, y: d.startPanY + dyPx });
      return;
    }

    const rawX = Math.round(d.room.x + dxPx / zoom);
    const rawY = Math.round(d.room.y + dyPx / zoom);
    const snapped = snapPosition(d.room, rawX, rawY);
    d.curX = snapped.x;
    d.curY = snapped.y;
    d.snapped = snapped.snapped;
    setDragGhost({ room: d.room, x: snapped.x, y: snapped.y, snapped: snapped.snapped });
  };

  const handleSingleUp = (e: PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDragGhost(null);
    if (!d) return;

    if (d.isPanningVoid) {
      if (!d.moved) {
        onSelectRoom(hitTestRoom(e.clientX, e.clientY));
      }
      return;
    }

    if (d.moved && onMoveRoom && (d.curX !== d.room.x || d.curY !== d.room.y)) {
      onMoveRoom(d.room, d.curX - layer.originX, d.curY - layer.originY);
    }
  };

  const handleSingleCancel = () => {
    dragRef.current = null;
    setDragGhost(null);
  };

  usePanZoomGestures({
    targetRef: containerRef,
    pan,
    zoom,
    minZoom,
    maxZoom,
    zoomDecimals: 2,
    wheelZoomFactor: 1.15,
    singlePointerPan: interactionMode !== 'move',
    onTap: handleTap,
    onSingleDown: handleSingleDown,
    onSingleMove: handleSingleMove,
    onSingleUp: handleSingleUp,
    onSingleCancel: handleSingleCancel,
    onPinchStart: handleSingleCancel,
    setPan,
    setZoom,
  });

  // Track container dimensions cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (sizeRef.current.w !== w || sizeRef.current.h !== h) {
        sizeRef.current = { w, h };
        onViewportSize(w, h);
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onViewportSize]);

  // Viewport-culled DPR canvas render pass with block-vs-ASCII LOD
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = container.clientWidth;
    const vh = container.clientHeight;
    if (vw <= 0 || vh <= 0) return;

    const targetW = Math.floor(vw * dpr);
    const targetH = Math.floor(vh * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1117';
    ctx.fillRect(0, 0, vw, vh);

    const startCol = Math.max(0, Math.floor(-pan.x / zoom));
    const endCol = Math.min(layer.width - 1, Math.ceil((vw - pan.x) / zoom));
    const startRow = Math.max(0, Math.floor(-pan.y / zoom));
    const endRow = Math.min(layer.height - 1, Math.ceil((vh - pan.y) / zoom));

    const drawGlyphs = zoom >= 7.5;
    const { width, cells } = layer;
    const { bg, fg } = colorTables;

    // Pass 1: Background color cells
    if (startCol <= endCol && startRow <= endRow) {
      const snapZoom = Math.max(1, zoom);
      const pad = zoom < 4 ? 0.35 : 0.25;
      let lastFill = '';
      for (let r = startRow; r <= endRow; r++) {
        const y = pan.y + r * zoom;
        const rowBase = r * width;
        for (let c = startCol; c <= endCol; c++) {
          const code = cells[rowBase + c];
          if (code === 0 || code === 32) continue;
          const color =
            code < 128
              ? bg[code]
              : getCellVisual(String.fromCharCode(code), undefined, glyphOverrides).bg;
          if (!color) continue;
          if (color !== lastFill) {
            ctx.fillStyle = color;
            lastFill = color;
          }
          ctx.fillRect(pan.x + c * zoom, y, snapZoom + pad, zoom + pad);
        }
      }

      // Pass 2: Centered UnifontExMono ASCII glyphs when zoomed in
      if (drawGlyphs) {
        const fontSize = Math.max(8, Math.min(28, Math.round(zoom * 0.8)));
        ctx.font = `400 ${fontSize}px "UnifontExMono", "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        let lastFg = '';
        const half = zoom * 0.5;
        for (let r = startRow; r <= endRow; r++) {
          const cy = pan.y + r * zoom + half;
          const rowBase = r * width;
          for (let c = startCol; c <= endCol; c++) {
            const code = cells[rowBase + c];
            if (code === 0 || code === 32) continue;
            const color =
              code < 128
                ? fg[code]
                : getCellVisual(String.fromCharCode(code), undefined, glyphOverrides).fg;
            if (color !== lastFg) {
              ctx.fillStyle = color;
              lastFg = color;
            }
            ctx.fillText(String.fromCharCode(code), pan.x + c * zoom + half, cy);
          }
        }
      }

      // Hairline grid overlay at high zoom
      if (zoom >= 18) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let c = startCol; c <= endCol + 1; c++) {
          const x = Math.round(pan.x + c * zoom) + 0.5;
          ctx.moveTo(x, Math.max(0, pan.y + startRow * zoom));
          ctx.lineTo(x, Math.min(vh, pan.y + (endRow + 1) * zoom));
        }
        for (let r = startRow; r <= endRow + 1; r++) {
          const y = Math.round(pan.y + r * zoom) + 0.5;
          ctx.moveTo(Math.max(0, pan.x + startCol * zoom), y);
          ctx.lineTo(Math.min(vw, pan.x + (endCol + 1) * zoom), y);
        }
        ctx.stroke();
      }
    }

    // Pass 2.5: Dashed connector links for attached instances
    if (layer.links && layer.links.length > 0) {
      ctx.save();
      for (const lnk of layer.links) {
        const x1 = pan.x + lnk.fromX * zoom;
        const y1 = pan.y + lnk.fromY * zoom;
        const x2 = pan.x + lnk.toX * zoom;
        const y2 = pan.y + lnk.toY * zoom;
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = lnk.color ?? '#a78bfa';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = lnk.color ?? '#a78bfa';
        ctx.beginPath();
        ctx.arc(x1, y1, 3, 0, Math.PI * 2);
        ctx.arc(x2, y2, 3, 0, Math.PI * 2);
        ctx.fill();

        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        if (mx > -100 && mx < vw + 100 && my > -40 && my < vh + 40) {
          ctx.font = '600 10px "Manrope", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const tw = ctx.measureText(lnk.label).width;
          ctx.fillStyle = 'rgba(17, 25, 35, 0.92)';
          ctx.fillRect(mx - tw / 2 - 5, my - 9, tw + 10, 18);
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.65)';
          ctx.lineWidth = 1;
          ctx.strokeRect(mx - tw / 2 - 5, my - 9, tw + 10, 18);
          ctx.fillStyle = '#ddd6fe';
          ctx.fillText(lnk.label, mx, my);
        }
      }
      ctx.restore();
    }

    // Pass 3: Room borders for selection, modified, custom, instances & generated rooms
    for (const room of layer.rooms) {
      const rx = pan.x + room.x * zoom;
      const ry = pan.y + room.y * zoom;
      const rw = room.w * zoom;
      const rh = room.h * zoom;
      if (rx + rw < -4 || ry + rh < -4 || rx > vw + 4 || ry > vh + 4) continue;

      const isKeyMatch = room.key === selectedRoomKey;
      const isExactSelected = isKeyMatch && (!selectedRoomCoord || room.coord === selectedRoomCoord);

      if (isExactSelected) {
        ctx.save();
        ctx.strokeStyle = room.isInstance ? '#a78bfa' : room.isCustom ? '#4ade80' : '#d99b26';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + 1, ry + 1, Math.max(0, rw - 2), Math.max(0, rh - 2));
        if (
          room.rawX !== room.x ||
          room.rawY !== room.y ||
          room.rawW !== room.w ||
          room.rawH !== room.h
        ) {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(217, 155, 38, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(
            pan.x + room.rawX * zoom,
            pan.y + room.rawY * zoom,
            room.rawW * zoom,
            room.rawH * zoom
          );
        }
        ctx.restore();
      } else if (isKeyMatch) {
        ctx.save();
        ctx.setLineDash([5, 3]);
        ctx.strokeStyle = 'rgba(217, 155, 38, 0.78)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
        ctx.restore();
      } else if (room.isInstance) {
        ctx.save();
        ctx.setLineDash([5, 3]);
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.78)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
        ctx.restore();
      } else if (room.isCustom) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
        ctx.restore();
      } else if (room.isModified) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(217, 155, 38, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
        ctx.restore();
      } else if (room.isGenerated) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
        ctx.restore();
      }
    }

    // Pass 3.5: Active drag ghost outline & snap coordinate readout
    if (dragGhost) {
      const gx = pan.x + dragGhost.x * zoom;
      const gy = pan.y + dragGhost.y * zoom;
      const gw = dragGhost.room.w * zoom;
      const gh = dragGhost.room.h * zoom;
      const stroke = dragGhost.room.isInstance
        ? '#c4b5fd'
        : dragGhost.room.isCustom
          ? '#4ade80'
          : '#fbbf24';
      ctx.save();
      ctx.fillStyle = dragGhost.snapped ? 'rgba(74, 222, 128, 0.14)' : 'rgba(217, 155, 38, 0.14)';
      ctx.fillRect(gx, gy, gw, gh);
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = dragGhost.snapped ? '#4ade80' : stroke;
      ctx.lineWidth = 2;
      ctx.strokeRect(gx + 1, gy + 1, Math.max(0, gw - 2), Math.max(0, gh - 2));

      const lx = dragGhost.x - layer.originX;
      const ly = dragGhost.y - layer.originY;
      const tag = `${lx}, ${ly}${dragGhost.snapped ? ' · snap' : ''}`;
      ctx.setLineDash([]);
      ctx.font = '600 11px "Manrope", system-ui, sans-serif';
      const tw = ctx.measureText(tag).width;
      const bx = gx;
      const by = Math.max(4, gy - 22);
      ctx.fillStyle = 'rgba(11, 17, 23, 0.92)';
      ctx.fillRect(bx, by, tw + 12, 19);
      ctx.strokeStyle = dragGhost.snapped ? '#4ade80' : stroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw + 12, 19);
      ctx.fillStyle = '#e6edf3';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + 6, by + 10);
      ctx.restore();
    }

    // Pass 4: Macro section labels
    if (zoom < 12) {
      ctx.save();
      ctx.font = '600 12px "Manrope", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      for (const lbl of layer.labels) {
        const lx = pan.x + lbl.x * zoom;
        const ly = pan.y + lbl.y * zoom;
        if (lx < -260 || ly < -40 || lx > vw + 40 || ly > vh + 40) continue;
        const textW = ctx.measureText(lbl.text).width;
        ctx.fillStyle = 'rgba(11, 17, 23, 0.8)';
        ctx.fillRect(lx - 4, ly - 16, textW + 8, 19);
        ctx.fillStyle = '#e6edf3';
        ctx.fillText(lbl.text, lx, ly - 1);
      }
      ctx.restore();
    }
  }, [layer, pan, zoom, selectedRoomKey, selectedRoomCoord, colorTables, fontReadyRev, dragGhost]);

  return (
    <div
      ref={containerRef}
      className={`relative flex-1 w-full h-full min-h-0 overflow-hidden bg-[#0b1117] select-none ${
        interactionMode === 'move' ? 'cursor-move' : 'cursor-grab active:cursor-grabbing'
      }`}
      style={{ touchAction: 'none' }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
