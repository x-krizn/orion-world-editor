/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';

export interface PanState {
  x: number;
  y: number;
}

interface UsePanZoomOptions {
  targetRef: React.RefObject<HTMLElement | SVGElement | null>;
  pan: PanState;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  /** Wheel zoom increment per gesture step when Ctrl/Meta is held */
  wheelZoomFactor?: number;
  /** Whether a single primary pointer drag should pan the surface */
  singlePointerPan: boolean;
  /** Optional tap threshold (px) to distinguish tap vs pan drag */
  onTap?: (clientX: number, clientY: number, button: number) => void;
  /** Optional callback fired when a 2-finger pinch begins (e.g. cancel active paint preview) */
  onPinchStart?: () => void;
  /** Optional callback for single-pointer events when not panning (e.g. brush/paint) */
  onSingleDown?: (e: PointerEvent) => void;
  onSingleMove?: (e: PointerEvent) => void;
  onSingleUp?: (e: PointerEvent) => void;
  onSingleCancel?: () => void;
  onHover?: (clientX: number, clientY: number) => void;
  onHoverLeave?: () => void;
  setPan: React.Dispatch<React.SetStateAction<PanState>>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  /** Optional precision rounding for zoom values (e.g. 0 for integer px, 2 for scale) */
  zoomDecimals?: number;
  /** Optional extra check: if returns true for pointerdown target, skip single-pointer pan (e.g. dragging an SVG node) */
  shouldSkipPan?: (e: PointerEvent) => boolean;
}

interface ActivePointer {
  x: number;
  y: number;
  button: number;
}

function clampZoom(value: number, min: number, max: number, decimals: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  if (decimals === 0) return Math.round(clamped);
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

function dist(a: ActivePointer, b: ActivePointer): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function midpoint(a: ActivePointer, b: ActivePointer): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Shared multi-touch pan & focal-point pinch-to-zoom gesture controller
 * for canvas and SVG editor viewports. Handles:
 * - Two-finger pinch-to-zoom + simultaneous two-finger pan (always active)
 * - Single-finger pan when `singlePointerPan` is enabled, or Middle/Alt drag
 * - Tap detection with drift threshold when `onTap` is supplied
 * - Non-passive wheel zoom (Ctrl/Meta+wheel) & wheel pan
 */
export function usePanZoomGestures(opts: UsePanZoomOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const panRef = useRef(opts.pan);
  panRef.current = opts.pan;

  const zoomRef = useRef(opts.zoom);
  zoomRef.current = opts.zoom;

  useEffect(() => {
    const el = optsRef.current.targetRef.current;
    if (!el) return;

    const pointers = new Map<number, ActivePointer>();
    let mode: 'idle' | 'pan' | 'single' | 'pinch' = 'idle';
    let panOrigin: { mx: number; my: number; px: number; py: number; moved: boolean; button: number } | null = null;
    let pinchPrev: { midX: number; midY: number; distance: number; zoomFloat: number; panX: number; panY: number } | null = null;

    const getRect = () => el.getBoundingClientRect();

    const applyZoomAtClient = (nextZoomRaw: number, clientX: number, clientY: number) => {
      const o = optsRef.current;
      const decimals = o.zoomDecimals ?? 0;
      const rect = getRect();
      const prevZoom = zoomRef.current;
      const nextZoom = clampZoom(nextZoomRaw, o.minZoom, o.maxZoom, decimals);
      if (nextZoom === prevZoom) return;

      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const worldX = (localX - panRef.current.x) / prevZoom;
      const worldY = (localY - panRef.current.y) / prevZoom;

      const nextPan = {
        x: localX - worldX * nextZoom,
        y: localY - worldY * nextZoom,
      };
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      o.setZoom(nextZoom);
      o.setPan(nextPan);
    };

    const startPinch = () => {
      const list = Array.from(pointers.values());
      if (list.length < 2) return;
      const o = optsRef.current;
      if (mode === 'single') {
        o.onSingleCancel?.();
      }
      o.onPinchStart?.();
      mode = 'pinch';
      panOrigin = null;
      const m = midpoint(list[0], list[1]);
      pinchPrev = {
        midX: m.x,
        midY: m.y,
        distance: Math.max(8, dist(list[0], list[1])),
        zoomFloat: zoomRef.current,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
    };

    const handlePointerDown = (ev: Event) => {
      const e = ev as PointerEvent;
      if (optsRef.current.shouldSkipPan?.(e) && pointers.size === 0 && e.button === 0 && !e.altKey) {
        return;
      }

      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }

      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });

      if (pointers.size >= 2) {
        startPinch();
        return;
      }

      const o = optsRef.current;
      const forcePan = e.button === 1 || (e.button === 0 && e.altKey);

      if (forcePan || (o.singlePointerPan && e.button === 0)) {
        mode = 'pan';
        panOrigin = {
          mx: e.clientX,
          my: e.clientY,
          px: panRef.current.x,
          py: panRef.current.y,
          moved: false,
          button: e.button,
        };
      } else {
        mode = 'single';
        o.onSingleDown?.(e);
      }
    };

    const handlePointerMove = (ev: Event) => {
      const e = ev as PointerEvent;
      const o = optsRef.current;

      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
      }

      if (mode === 'pinch' && pointers.size >= 2 && pinchPrev) {
        const list = Array.from(pointers.values());
        const m = midpoint(list[0], list[1]);
        const d = Math.max(8, dist(list[0], list[1]));
        const scaleRatio = d / pinchPrev.distance;
        const decimals = o.zoomDecimals ?? 0;

        const targetFloat = Math.max(
          o.minZoom,
          Math.min(o.maxZoom, pinchPrev.zoomFloat * scaleRatio)
        );
        const appliedZoom = clampZoom(targetFloat, o.minZoom, o.maxZoom, decimals);

        const rect = getRect();
        const prevLocalX = pinchPrev.midX - rect.left;
        const prevLocalY = pinchPrev.midY - rect.top;
        const currLocalX = m.x - rect.left;
        const currLocalY = m.y - rect.top;

        // World point anchored under the initial pinch midpoint moves to follow the new midpoint
        const worldX = (prevLocalX - pinchPrev.panX) / pinchPrev.zoomFloat;
        const worldY = (prevLocalY - pinchPrev.panY) / pinchPrev.zoomFloat;

        const nextPan = {
          x: currLocalX - worldX * appliedZoom,
          y: currLocalY - worldY * appliedZoom,
        };

        // Keep continuous reference updated so integer-step zoom doesn't drift
        pinchPrev = {
          midX: m.x,
          midY: m.y,
          distance: d,
          zoomFloat: targetFloat,
          panX: currLocalX - worldX * targetFloat,
          panY: currLocalY - worldY * targetFloat,
        };

        panRef.current = nextPan;
        o.setPan(nextPan);
        if (appliedZoom !== zoomRef.current) {
          zoomRef.current = appliedZoom;
          o.setZoom(appliedZoom);
        }
        return;
      }

      if (mode === 'pan' && panOrigin) {
        const dx = e.clientX - panOrigin.mx;
        const dy = e.clientY - panOrigin.my;
        if (!panOrigin.moved && Math.hypot(dx, dy) > 6) {
          panOrigin.moved = true;
        }
        if (panOrigin.moved) {
          const nextPan = { x: panOrigin.px + dx, y: panOrigin.py + dy };
          panRef.current = nextPan;
          o.setPan(nextPan);
        }
        return;
      }

      if (mode === 'single') {
        o.onSingleMove?.(e);
        return;
      }

      o.onHover?.(e.clientX, e.clientY);
    };

    const endPointer = (ev: Event) => {
      const e = ev as PointerEvent;
      const o = optsRef.current;

      try {
        if (el.hasPointerCapture(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release failures
      }

      const wasTracked = pointers.has(e.pointerId);
      pointers.delete(e.pointerId);
      if (!wasTracked) return;

      if (mode === 'pinch') {
        if (pointers.size < 2) {
          pinchPrev = null;
          if (pointers.size === 1) {
            const rem = Array.from(pointers.values())[0];
            mode = 'pan';
            panOrigin = {
              mx: rem.x,
              my: rem.y,
              px: panRef.current.x,
              py: panRef.current.y,
              moved: true,
              button: rem.button,
            };
          } else {
            mode = 'idle';
          }
        }
        return;
      }

      if (mode === 'pan') {
        const origin = panOrigin;
        panOrigin = null;
        mode = 'idle';
        if (origin && !origin.moved && e.type === 'pointerup') {
          o.onTap?.(e.clientX, e.clientY, origin.button);
        }
        return;
      }

      if (mode === 'single') {
        mode = 'idle';
        if (e.type === 'pointerup') {
          o.onSingleUp?.(e);
        } else {
          o.onSingleCancel?.();
        }
      }
    };

    const handlePointerLeave = () => {
      if (mode === 'idle') {
        optsRef.current.onHoverLeave?.();
      }
    };

    const handleWheel = (ev: Event) => {
      const e = ev as WheelEvent;
      const o = optsRef.current;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const factor = o.wheelZoomFactor ?? 1.12;
        const nextRaw =
          e.deltaY < 0 ? zoomRef.current * factor : zoomRef.current / factor;
        const decimals = o.zoomDecimals ?? 0;
        let bumped = nextRaw;
        if (decimals === 0) {
          const rounded = Math.round(nextRaw);
          bumped =
            rounded === zoomRef.current
              ? zoomRef.current + (e.deltaY < 0 ? 1 : -1)
              : rounded;
        }
        applyZoomAtClient(bumped, e.clientX, e.clientY);
      } else {
        const nextPan = {
          x: panRef.current.x - e.deltaX,
          y: panRef.current.y - e.deltaY,
        };
        panRef.current = nextPan;
        o.setPan(nextPan);
      }
    };

    el.addEventListener('pointerdown', handlePointerDown);
    el.addEventListener('pointermove', handlePointerMove);
    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);
    el.addEventListener('pointerleave', handlePointerLeave);
    el.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      el.removeEventListener('pointerdown', handlePointerDown);
      el.removeEventListener('pointermove', handlePointerMove);
      el.removeEventListener('pointerup', endPointer);
      el.removeEventListener('pointercancel', endPointer);
      el.removeEventListener('pointerleave', handlePointerLeave);
      el.removeEventListener('wheel', handleWheel);
    };
  }, [opts.targetRef]);
}
