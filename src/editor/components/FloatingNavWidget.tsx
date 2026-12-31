/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';

export interface NavZoomMeta {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: 'px' | '%';
}

export interface NavMeta {
  label: string;
  zoom?: NavZoomMeta;
}

export interface NavActions {
  setZoom?: (next: number) => void;
  reset: () => void;
}

interface FloatingNavWidgetProps {
  meta: NavMeta;
  onSetZoom: (next: number) => void;
  onReset: () => void;
  /** Bottom inset so the slim zoom bar clears bottom docks like PaletteDock */
  defaultBottomOffset?: number;
}

/**
 * Slim single-row floating zoom bar for touch and desktop viewports.
 * Rendered only on zoomable canvas/SVG views (Grid, Routes, Chunks).
 */
export function FloatingNavWidget({
  meta,
  onSetZoom,
  onReset,
  defaultBottomOffset = 16,
}: FloatingNavWidgetProps) {
  const zoom = meta.zoom;
  if (!zoom) return null;

  const zoomLabel =
    zoom.unit === '%'
      ? `${Math.round(zoom.value * 100)}%`
      : `${Math.round(zoom.value)}px`;

  const adjustZoom = (dir: -1 | 1) => {
    const next = zoom.value + dir * zoom.step;
    const clamped = Math.max(zoom.min, Math.min(zoom.max, Number(next.toFixed(2))));
    onSetZoom(clamped);
  };

  return (
    <div
      style={{ bottom: `${defaultBottomOffset}px` }}
      className="absolute right-3 z-20 flex items-center gap-0.5 p-1 bg-[#111820]/95 backdrop-blur-sm border border-[#2d3d52] rounded-lg shadow-lg shadow-black/40 text-[#e6edf3] select-none"
      role="toolbar"
      aria-label="Zoom controls"
    >
      <button
        type="button"
        onClick={() => adjustZoom(-1)}
        disabled={zoom.value <= zoom.min}
        className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 lg:p-1.5 flex items-center justify-center rounded-md hover:bg-[#1d2a3a] active:bg-[#263649] text-[#cbd5e1] hover:text-[#e6edf3] disabled:opacity-35 cursor-pointer transition-colors"
        title="Zoom out"
        aria-label="Zoom out"
      >
        <ZoomOut className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
      </button>

      <span className="px-2 text-xs lg:text-[11px] font-mono-tabular font-semibold text-[#e6edf3] tabular-nums min-w-[48px] text-center">
        {zoomLabel}
      </span>

      <button
        type="button"
        onClick={() => adjustZoom(1)}
        disabled={zoom.value >= zoom.max}
        className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 lg:p-1.5 flex items-center justify-center rounded-md hover:bg-[#1d2a3a] active:bg-[#263649] text-[#cbd5e1] hover:text-[#e6edf3] disabled:opacity-35 cursor-pointer transition-colors"
        title="Zoom in"
        aria-label="Zoom in"
      >
        <ZoomIn className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
      </button>

      <span aria-hidden="true" className="h-5 w-px bg-[#1e293b] mx-0.5" />

      <button
        type="button"
        onClick={onReset}
        className="min-h-[40px] px-2.5 lg:min-h-0 lg:px-2 lg:py-1 flex items-center gap-1 rounded-md hover:bg-[#1d2a3a] active:bg-[#263649] text-[#d99b26] hover:text-[#e6a932] text-xs lg:text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        title="Fit to view"
        aria-label="Fit to view"
      >
        <Maximize2 className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
        <span>Fit</span>
      </button>
    </div>
  );
}
