/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Link2,
  Minus,
  Plus,
  Replace,
  RotateCcw,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import type { AetherCardinalDir } from '../cartridges/orion/types';
import type { WorldDraftState } from './draftStore';
import { ReplaceRoomPicker, type PickerSelectionResult } from './ReplaceRoomPicker';
import { SeamContextPreview } from './SeamContextPreview';
import type { ComposedWorldLayer, PlacedRoomRect } from './worldComposer';

export interface RouteControlItem {
  dir: AetherCardinalDir;
  targetCoord: string;
  targetTitle: string;
  routeTotal: number;
}

interface RoomTextEditorProps {
  layer: ComposedWorldLayer;
  room: PlacedRoomRect;
  drafts: WorldDraftState;
  initialGrid: string[];
  baselineGrid: string[];
  isModified: boolean;
  routes: RouteControlItem[];
  onApply: (roomKey: string, lines: string[]) => void;
  onRevert: (roomKey: string) => void;
  onChangeRouteTotal: (coord: string, dir: AetherCardinalDir, nextCount: number) => void;
  onReplaceGrid: (roomKey: string, lines: string[]) => void;
  onRemoveRoom?: (roomKey: string) => void;
  onDetachInstance?: (parentKey: string, instanceId: string) => void;
  onResetPosition?: (roomKey: string) => void;
  onAddAdjacentRoom?: (parent: PlacedRoomRect, result: PickerSelectionResult) => void;
  onAttachInstance?: (parent: PlacedRoomRect, result: PickerSelectionResult) => void;
  onClose: () => void;
}

const QUICK_CHARS = ['#', '.', ',', ':', ';', '~', 'P', '/', 'G', 'C', 'V', 'L', 'A', 'E', 'K', 'o', 'N'];

function readCellChar(layer: ComposedWorldLayer, col: number, row: number): string {
  if (col < 0 || row < 0 || col >= layer.width || row >= layer.height) return ' ';
  const code = layer.cells[row * layer.width + col];
  return code === 0 ? ' ' : String.fromCharCode(code);
}

export function RoomTextEditor({
  layer,
  room,
  drafts,
  initialGrid,
  baselineGrid,
  isModified,
  routes,
  onApply,
  onRevert,
  onChangeRouteTotal,
  onReplaceGrid,
  onRemoveRoom,
  onDetachInstance,
  onResetPosition,
  onAddAdjacentRoom,
  onAttachInstance,
  onClose,
}: RoomTextEditorProps) {
  const initialText = useMemo(() => initialGrid.join('\n'), [initialGrid]);
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pickerMode, setPickerMode] = useState<'replace' | 'adjacent' | 'instance' | null>(null);
  const [seamCollapsed, setSeamCollapsed] = useState(false);
  const [showBorderAscii, setShowBorderAscii] = useState(true);
  const [borderPad, setBorderPad] = useState<4 | 8>(4);
  const [mobilePane, setMobilePane] = useState<'text' | 'seam'>('text');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const northRef = useRef<HTMLPreElement>(null);
  const southRef = useRef<HTMLPreElement>(null);
  const westRef = useRef<HTMLPreElement>(null);
  const eastRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    setText(initialText);
    setConfirmDiscard(false);
    setSavedNotice(false);
  }, [room.key, initialText]);

  const lines = useMemo(() => {
    const raw = text.replace(/\r\n/g, '\n').split('\n');
    while (raw.length > 1 && raw[raw.length - 1] === '') raw.pop();
    return raw;
  }, [text]);

  const stats = useMemo(() => {
    const widths = lines.map((l) => l.length);
    const minW = widths.length ? Math.min(...widths) : 0;
    const maxW = widths.length ? Math.max(...widths) : 0;
    return {
      rows: lines.length,
      minW,
      maxW,
      uneven: minW !== maxW,
    };
  }, [lines]);

  // 4-sided read-only bordering ASCII strips aligned 1:1 with the editable room text
  const borderAscii = useMemo(() => {
    const liveW = Math.max(1, stats.maxW);
    const liveH = Math.max(1, stats.rows);
    const pad = borderPad;

    const makeStrip = (x0: number, y0: number, w: number, h: number): string => {
      const out: string[] = [];
      for (let r = 0; r < h; r++) {
        let row = '';
        for (let c = 0; c < w; c++) {
          row += readCellChar(layer, x0 + c, y0 + r);
        }
        out.push(row);
      }
      return out.join('\n');
    };

    const nw = makeStrip(room.rawX - pad, room.rawY - pad, pad, pad);
    const n = makeStrip(room.rawX, room.rawY - pad, liveW, pad);
    const ne = makeStrip(room.rawX + liveW, room.rawY - pad, pad, pad);

    const w = makeStrip(room.rawX - pad, room.rawY, pad, liveH);
    const e = makeStrip(room.rawX + liveW, room.rawY, pad, liveH);

    const sw = makeStrip(room.rawX - pad, room.rawY + liveH, pad, pad);
    const s = makeStrip(room.rawX, room.rawY + liveH, liveW, pad);
    const se = makeStrip(room.rawX + liveW, room.rawY + liveH, pad, pad);

    return { nw, n, ne, w, e, sw, s, se };
  }, [layer, room.rawX, room.rawY, stats.maxW, stats.rows, borderPad]);

  const handleTextareaScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (northRef.current) northRef.current.scrollLeft = ta.scrollLeft;
    if (southRef.current) southRef.current.scrollLeft = ta.scrollLeft;
    if (westRef.current) westRef.current.scrollTop = ta.scrollTop;
    if (eastRef.current) eastRef.current.scrollTop = ta.scrollTop;
  };

  const isDirty = text !== initialText;

  const insertCharAtCursor = (ch: string) => {
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => prev + ch);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? start;
    const next = text.slice(0, start) + ch + text.slice(end);
    setText(next);
    setConfirmDiscard(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  };

  const handleApply = () => {
    onApply(room.key, lines.length ? lines : ['.']);
    setSavedNotice(true);
    setConfirmDiscard(false);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleRevert = () => {
    setText(baselineGrid.join('\n'));
    onRevert(room.key);
    setConfirmDiscard(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handlePickerSelect = (result: PickerSelectionResult) => {
    if (pickerMode === 'replace') {
      const safeLines = result.grid.length ? result.grid : ['.'];
      setText(safeLines.join('\n'));
      onReplaceGrid(room.key, safeLines);
      setConfirmDiscard(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } else if (pickerMode === 'adjacent' && onAddAdjacentRoom) {
      onAddAdjacentRoom(room, result);
    } else if (pickerMode === 'instance' && onAttachInstance) {
      onAttachInstance(room, result);
    }
    setPickerMode(null);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleRequestClose = () => {
    if (pickerMode) {
      setPickerMode(null);
      return;
    }
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleRequestClose();
      if (!pickerMode && (e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleApply();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const monoMetrics = 'font-mono text-base lg:text-[13px] leading-[1.45] tracking-[0.04em]';
  const sideColCh = `${borderPad}ch`;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45 lg:bg-black/25 backdrop-blur-[1px]"
      onClick={handleRequestClose}
    >
      <aside
        className="flex flex-col w-full h-full lg:w-[760px] lg:max-w-[95vw] bg-[#111923] border-l border-[#1e293b] text-[#e6edf3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Edit ASCII for ${room.title}`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-[#1e293b] shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-tight text-[#e6edf3] truncate">
              {room.title}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-[#8b9bb0] tabular-nums">
              <span>{room.coord}</span>
              <span aria-hidden="true">·</span>
              <span>{room.regionLabel}</span>
              {room.isGenerated && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#38bdf8]">Shared Template</span>
                </>
              )}
              {room.isCustom && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#4ade80]">Custom</span>
                </>
              )}
              {room.isInstance && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#c4b5fd]">Instance</span>
                </>
              )}
              {isModified && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#d99b26]">Modified</span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPickerMode('replace')}
              className="min-h-[34px] px-2 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#cbd5e1] hover:text-[#e6edf3] hover:border-[#d99b26]/70 transition-colors whitespace-nowrap"
              title="Replace room with a template or blank grid"
            >
              <Replace className="w-3.5 h-3.5 text-[#d99b26]" />
              <span className="hidden sm:inline">Replace</span>
            </button>
            {onAddAdjacentRoom && room.layer !== 'procedural' && !room.isInstance && (
              <button
                type="button"
                onClick={() => setPickerMode('adjacent')}
                className="min-h-[34px] px-2 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#4ade80] hover:bg-[#173028]/70 hover:border-[#4ade80]/50 transition-colors whitespace-nowrap"
                title="Add adjacent room flush against N/E/S/W"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Room</span>
              </button>
            )}
            {onAttachInstance && room.layer !== 'procedural' && !room.isInstance && (
              <button
                type="button"
                onClick={() => setPickerMode('instance')}
                className="min-h-[34px] px-2 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#c4b5fd] hover:bg-[#2a1d3d]/70 hover:border-[#a78bfa]/50 transition-colors whitespace-nowrap"
                title="Attach an isolated instance or dungeon entrance"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Instance</span>
              </button>
            )}
            {room.isMoved && onResetPosition && (
              <button
                type="button"
                onClick={() => onResetPosition(room.key)}
                className="min-h-[34px] px-2 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#cbd5e1] hover:border-[#d99b26]/70 transition-colors whitespace-nowrap"
                title="Reset dragged position"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            {room.isInstance && room.parentKey && room.instanceId && onDetachInstance && (
              <button
                type="button"
                onClick={() => onDetachInstance(room.parentKey!, room.instanceId!)}
                className="min-h-[34px] px-2 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#f87171] hover:bg-[#3d1519]/60 transition-colors whitespace-nowrap"
                title="Detach instance"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Detach</span>
              </button>
            )}
            {room.removable && onRemoveRoom && (
              <button
                type="button"
                onClick={() => onRemoveRoom(room.key)}
                className="min-h-[34px] px-2 inline-flex items-center gap-1 rounded-md border border-[#1e293b] bg-[#0d141d] text-xs font-medium text-[#f87171] hover:bg-[#3d1519]/60 hover:border-[#f87171]/50 transition-colors whitespace-nowrap"
                title="Remove room (can be undone)"
                aria-label="Remove room"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleRequestClose}
              className="min-h-[38px] min-w-[38px] -mr-2 flex items-center justify-center rounded-md text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1a2533] transition-colors shrink-0"
              aria-label="Close editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mobile pane switcher: Text | Seam */}
        <div className="flex lg:hidden items-center justify-between gap-2 px-4 py-2 border-b border-[#1e293b] bg-[#0d141d] shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-md border border-[#1e293b] bg-[#0b1117]">
            <button
              type="button"
              onClick={() => setMobilePane('text')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                mobilePane === 'text'
                  ? 'bg-[#d99b26] text-[#0b1117]'
                  : 'text-[#8b9bb0] hover:text-[#e6edf3]'
              }`}
            >
              Text
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('seam')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                mobilePane === 'seam'
                  ? 'bg-[#d99b26] text-[#0b1117]'
                  : 'text-[#8b9bb0] hover:text-[#e6edf3]'
              }`}
            >
              Seam Preview
            </button>
          </div>
          <span className="text-[11px] text-[#8b9bb0] tabular-nums">
            {stats.rows}r × {stats.maxW}c
          </span>
        </div>

        {/* Quick-insert tile characters */}
        <div
          className={`${
            mobilePane === 'text' ? 'flex' : 'hidden lg:flex'
          } items-center gap-1.5 px-4 py-2 overflow-x-auto border-b border-[#1e293b] bg-[#0d141d] shrink-0`}
        >
          {QUICK_CHARS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => insertCharAtCursor(ch)}
              className="min-h-[38px] min-w-[38px] lg:min-h-[30px] lg:min-w-[30px] rounded border border-[#1e293b] bg-[#141e2b] font-mono text-base font-normal text-[#e6edf3] hover:border-[#d99b26] hover:text-[#d99b26] active:scale-95 transition-colors shrink-0"
              title={`Insert '${ch}'`}
            >
              {ch}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-4 gap-2.5 overflow-hidden">
          {/* Desktop collapsible seam preview header */}
          <div className="hidden lg:flex items-center justify-between gap-2 shrink-0 -mb-1">
            <button
              type="button"
              onClick={() => setSeamCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#8b9bb0] hover:text-[#e6edf3] transition-colors"
            >
              {seamCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
              <span>Connected Seam Preview</span>
            </button>
            <span className="text-[11px] text-[#64748b]">
              Drag to pan preview · click ASCII to zoom glyphs
            </span>
          </div>

          {(!seamCollapsed || mobilePane === 'seam') && (
            <SeamContextPreview
              layer={layer}
              room={room}
              liveLines={lines}
              padTiles={10}
              className={
                mobilePane === 'seam'
                  ? 'flex-1 min-h-0 flex lg:flex-none lg:h-[210px] lg:shrink-0'
                  : 'hidden lg:flex lg:h-[210px] lg:shrink-0'
              }
            />
          )}

          {/* Live route count steppers */}
          {routes.length > 0 && (
            <div
              className={`${
                mobilePane === 'text' ? 'block' : 'hidden lg:block'
              } rounded-lg border border-[#1e293b] bg-[#0d141d] px-3 py-2 shrink-0`}
            >
              <div className="text-[11px] font-medium text-[#8b9bb0] mb-1.5">
                Generated rooms between authored hubs (0–8)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {routes.map((rt) => (
                  <div
                    key={`${rt.dir}:${rt.targetCoord}`}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-[#1e293b]/80 bg-[#0b1117]"
                  >
                    <div className="min-w-0 text-xs">
                      <span className="font-semibold text-[#d99b26] mr-1.5">{rt.dir}</span>
                      <span className="text-[#cbd5e1] truncate">{rt.targetTitle}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeRouteTotal(room.key, rt.dir, Math.max(0, rt.routeTotal - 1))
                        }
                        disabled={rt.routeTotal <= 0}
                        className="w-6 h-6 flex items-center justify-center rounded border border-[#1e293b] bg-[#141e2b] text-[#e6edf3] hover:border-[#d99b26] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                        aria-label={`Decrease generated rooms ${rt.dir}`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-medium text-[#e6edf3] tabular-nums">
                        {rt.routeTotal}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeRouteTotal(room.key, rt.dir, Math.min(8, rt.routeTotal + 1))
                        }
                        disabled={rt.routeTotal >= 8}
                        className="w-6 h-6 flex items-center justify-center rounded border border-[#1e293b] bg-[#141e2b] text-[#e6edf3] hover:border-[#d99b26] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                        aria-label={`Increase generated rooms ${rt.dir}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Monospace editor with aligned 4-sided read-only bordering ASCII */}
          <div
            className={`${
              mobilePane === 'text' ? 'flex' : 'hidden lg:flex'
            } flex-1 min-h-0 flex-col gap-1.5`}
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[#8b9bb0] tabular-nums shrink-0">
              <div className="flex items-center gap-1.5">
                <span>{stats.rows} rows</span>
                <span aria-hidden="true">·</span>
                <span className={stats.uneven ? 'text-[#d99b26]' : ''}>
                  {stats.uneven ? `${stats.minW}–${stats.maxW} cols (uneven)` : `${stats.maxW} cols`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {savedNotice && <span className="text-[#4ade80]">Saved</span>}
                <button
                  type="button"
                  onClick={() => setShowBorderAscii((v) => !v)}
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors ${
                    showBorderAscii
                      ? 'border-[#d99b26]/60 bg-[#d99b26]/15 text-[#f3cf82]'
                      : 'border-[#1e293b] bg-[#0d141d] text-[#8b9bb0] hover:text-[#e6edf3]'
                  }`}
                >
                  Border ASCII
                </button>
                {showBorderAscii && (
                  <button
                    type="button"
                    onClick={() => setBorderPad((p) => (p === 4 ? 8 : 4))}
                    className="px-1.5 py-0.5 rounded border border-[#1e293b] bg-[#0d141d] text-[11px] text-[#8b9bb0] hover:text-[#e6edf3]"
                    title="Toggle border ASCII depth"
                  >
                    {borderPad}t
                  </button>
                )}
              </div>
            </div>

            {showBorderAscii ? (
              <div
                className="flex-1 min-h-[180px] grid rounded-lg border border-[#1e293b] bg-[#090e14] overflow-hidden"
                style={{
                  gridTemplateColumns: `auto minmax(0, 1fr) auto`,
                  gridTemplateRows: `auto minmax(0, 1fr) auto`,
                }}
              >
                {/* North Row */}
                <pre
                  className={`${monoMetrics} select-none px-1.5 py-1 text-[#475569] bg-[#070b10] border-b border-r border-[#1e293b]/70 whitespace-pre overflow-hidden text-right`}
                  style={{ width: `calc(${sideColCh} + 14px)` }}
                  aria-hidden="true"
                >
                  {borderAscii.nw}
                </pre>
                <pre
                  ref={northRef}
                  className={`${monoMetrics} select-none px-2 py-1 text-[#7c8ea6] bg-[#090e14] border-b border-[#1e293b]/80 whitespace-pre overflow-hidden`}
                  aria-label="North bordering ASCII (read-only)"
                >
                  {borderAscii.n}
                </pre>
                <pre
                  className={`${monoMetrics} select-none px-1.5 py-1 text-[#475569] bg-[#070b10] border-b border-l border-[#1e293b]/70 whitespace-pre overflow-hidden`}
                  style={{ width: `calc(${sideColCh} + 14px)` }}
                  aria-hidden="true"
                >
                  {borderAscii.ne}
                </pre>

                {/* Middle Row: West gutter | Editable Center | East gutter */}
                <pre
                  ref={westRef}
                  className={`${monoMetrics} select-none px-1.5 py-2 text-[#7c8ea6] bg-[#090e14] border-r border-[#1e293b]/80 whitespace-pre overflow-hidden text-right`}
                  style={{ width: `calc(${sideColCh} + 14px)` }}
                  aria-label="West bordering ASCII (read-only)"
                >
                  {borderAscii.w}
                </pre>
                <textarea
                  ref={textareaRef}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setConfirmDiscard(false);
                  }}
                  onScroll={handleTextareaScroll}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  wrap="off"
                  className={`${monoMetrics} w-full h-full min-h-[120px] resize-none overflow-auto bg-[#0b1117] px-2 py-2 text-[#e6edf3] ring-1 ring-inset ring-[#d99b26]/70 focus:outline-none focus:ring-2 focus:ring-[#d99b26] whitespace-pre`}
                  aria-label="Room ASCII grid lines"
                />
                <pre
                  ref={eastRef}
                  className={`${monoMetrics} select-none px-1.5 py-2 text-[#7c8ea6] bg-[#090e14] border-l border-[#1e293b]/80 whitespace-pre overflow-hidden`}
                  style={{ width: `calc(${sideColCh} + 14px)` }}
                  aria-label="East bordering ASCII (read-only)"
                >
                  {borderAscii.e}
                </pre>

                {/* South Row */}
                <pre
                  className={`${monoMetrics} select-none px-1.5 py-1 text-[#475569] bg-[#070b10] border-t border-r border-[#1e293b]/70 whitespace-pre overflow-hidden text-right`}
                  style={{ width: `calc(${sideColCh} + 14px)` }}
                  aria-hidden="true"
                >
                  {borderAscii.sw}
                </pre>
                <pre
                  ref={southRef}
                  className={`${monoMetrics} select-none px-2 py-1 text-[#7c8ea6] bg-[#090e14] border-t border-[#1e293b]/80 whitespace-pre overflow-hidden`}
                  aria-label="South bordering ASCII (read-only)"
                >
                  {borderAscii.s}
                </pre>
                <pre
                  className={`${monoMetrics} select-none px-1.5 py-1 text-[#475569] bg-[#070b10] border-t border-l border-[#1e293b]/70 whitespace-pre overflow-hidden`}
                  style={{ width: `calc(${sideColCh} + 14px)` }}
                  aria-hidden="true"
                >
                  {borderAscii.se}
                </pre>
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setConfirmDiscard(false);
                }}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                wrap="off"
                className={`flex-1 min-h-[140px] w-full resize-none overflow-auto rounded-lg border border-[#1e293b] bg-[#0b1117] p-3 ${monoMetrics} text-[#e6edf3] focus:outline-none focus:border-[#d99b26] whitespace-pre`}
                aria-label="Room ASCII grid lines"
              />
            )}
          </div>

          {confirmDiscard && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-md border border-[#d99b26]/50 bg-[#d99b26]/10 text-xs text-[#f3cf82] shrink-0">
              <span>Discard unsaved edits?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="px-2.5 py-1 rounded hover:bg-white/10 text-[#e6edf3]"
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-2.5 py-1 rounded bg-[#d99b26] text-[#0b1117] font-semibold"
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-[#1e293b] bg-[#0d141d] shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[42px] lg:min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#141e2b] text-xs font-medium text-[#e6edf3] hover:bg-[#1b2838] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#4ade80]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            {isModified && (
              <button
                type="button"
                onClick={handleRevert}
                className="min-h-[42px] lg:min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#141e2b] text-xs font-medium text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1b2838] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Revert
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleApply}
            disabled={!isDirty && isModified}
            className="min-h-[42px] lg:min-h-[36px] px-5 rounded-md bg-[#d99b26] text-[#0b1117] text-xs font-semibold hover:bg-[#e5aa3b] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            Apply
          </button>
        </div>
      </aside>

      {pickerMode && (
        <ReplaceRoomPicker
          mode={pickerMode}
          roomTitle={room.title}
          drafts={drafts}
          onSelect={handlePickerSelect}
          onClose={() => setPickerMode(null)}
        />
      )}
    </div>
  );
}
