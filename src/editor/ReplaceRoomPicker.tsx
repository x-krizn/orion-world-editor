/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { Grid3X3, Search, X } from 'lucide-react';
import type { CardinalSide, WorldDraftState } from './draftStore';
import {
  getInstanceCatalog,
  getTemplateCatalog,
  type InstanceCatalogEntry,
  type TemplateCatalogEntry,
} from './worldComposer';

export type PickerMode = 'replace' | 'adjacent' | 'instance';

export interface PickerSelectionResult {
  key: string;
  title: string;
  grid: string[];
  side: CardinalSide;
  kind?: InstanceCatalogEntry['kind'];
  triggerChar?: string;
}

interface ReplaceRoomPickerProps {
  mode?: PickerMode;
  roomTitle: string;
  drafts: WorldDraftState;
  defaultSide?: CardinalSide;
  onSelect: (result: PickerSelectionResult) => void;
  onClose: () => void;
}

type CategoryFilter = string;

const TEMPLATE_CATEGORIES: TemplateCatalogEntry['category'][] = [
  'Global Templates',
  'Bog Chunks',
  'Stair Prefabs',
  'Authored Rooms',
];

const INSTANCE_CATEGORIES: InstanceCatalogEntry['category'][] = [
  'Isolated Instances',
  'Dungeon Entrances',
  'Global Templates',
  'Authored Rooms',
];

const BLANK_FILL_CHARS = ['#', '.', ',', ':', ';'] as const;
const SIDES: CardinalSide[] = ['N', 'E', 'S', 'W'];
const TRIGGER_CHARS = ['@', '=', 'Q', 'G', '!'] as const;

export function ReplaceRoomPicker({
  mode = 'replace',
  roomTitle,
  drafts,
  defaultSide = 'E',
  onSelect,
  onClose,
}: ReplaceRoomPickerProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [side, setSide] = useState<CardinalSide>(defaultSide);
  const [customTitle, setCustomTitle] = useState('');
  const [triggerChar, setTriggerChar] = useState<(typeof TRIGGER_CHARS)[number]>('@');
  const [blankCols, setBlankCols] = useState(16);
  const [blankRows, setBlankRows] = useState(12);
  const [blankFill, setBlankFill] = useState<(typeof BLANK_FILL_CHARS)[number]>('.');

  const isInstanceMode = mode === 'instance';

  const categories = useMemo(
    () => ['All', ...(isInstanceMode ? INSTANCE_CATEGORIES : TEMPLATE_CATEGORIES)],
    [isInstanceMode]
  );

  const catalog = useMemo(() => {
    if (isInstanceMode) return getInstanceCatalog(drafts);
    return getTemplateCatalog(drafts);
  }, [drafts, isInstanceMode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((entry) => {
      if (category !== 'All' && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.subtitle.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.key.toLowerCase().includes(q)
      );
    });
  }, [catalog, category, query]);

  const handleCreateBlank = () => {
    const cols = Math.max(4, Math.min(60, Math.round(blankCols) || 16));
    const rows = Math.max(4, Math.min(60, Math.round(blankRows) || 12));
    const line = blankFill.repeat(cols);
    const grid = Array.from({ length: rows }, () => line);
    const title = customTitle.trim() || `Blank Room (${cols}×${rows})`;
    onSelect({
      key: `custom:${Date.now()}`,
      title,
      grid,
      side,
      kind: 'room',
      triggerChar,
    });
  };

  const heading =
    mode === 'adjacent'
      ? 'Add Adjacent Room'
      : mode === 'instance'
        ? 'Attach Instance'
        : 'Replace Room';

  const subtitle =
    mode === 'adjacent'
      ? `Place a new room flush against `
      : mode === 'instance'
        ? `Link an isolated instance, dungeon entrance, or room to `
        : `Choose a template or blank grid for `;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex flex-col w-full max-w-2xl max-h-[88dvh] rounded-lg border border-[#1e293b] bg-[#111923] text-[#e6edf3] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`${heading} for ${roomTitle}`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-[#1e293b] shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#e6edf3] truncate">{heading}</h3>
            <p className="mt-0.5 text-xs text-[#8b9bb0] truncate">
              {subtitle}
              <span className="text-[#cbd5e1]">{roomTitle}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1 flex items-center justify-center rounded-md text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1a2533] transition-colors shrink-0"
            aria-label="Close picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Placement direction / title / trigger bar for adjacent & instance modes */}
        {(mode === 'adjacent' || mode === 'instance') && (
          <div className="px-4 py-2.5 border-b border-[#1e293b] bg-[#0f1620] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[#8b9bb0]">Side</span>
              <div className="inline-flex items-center p-0.5 rounded border border-[#1e293b] bg-[#0b1117]">
                {SIDES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSide(s)}
                    className={`w-7 h-6 rounded text-xs font-semibold transition-colors ${
                      side === s
                        ? mode === 'instance'
                          ? 'bg-[#a78bfa] text-[#0b1117]'
                          : 'bg-[#4ade80] text-[#0b1117]'
                        : 'text-[#8b9bb0] hover:text-[#e6edf3]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {mode === 'adjacent' && (
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Optional room name…"
                className="flex-1 min-w-[160px] max-w-[260px] px-2.5 py-1 rounded border border-[#1e293b] bg-[#0b1117] text-xs text-[#e6edf3] placeholder-[#64748b] focus:outline-none focus:border-[#4ade80]"
              />
            )}

            {mode === 'instance' && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-[#8b9bb0]">Trigger</span>
                <div className="flex items-center gap-1">
                  {TRIGGER_CHARS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setTriggerChar(ch)}
                      className={`w-7 h-6 rounded border font-mono text-xs font-normal transition-colors ${
                        triggerChar === ch
                          ? 'border-[#a78bfa] bg-[#a78bfa]/20 text-[#c4b5fd]'
                          : 'border-[#1e293b] bg-[#0b1117] text-[#8b9bb0] hover:text-[#e6edf3]'
                      }`}
                      title={`Trigger symbol '${ch}'`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Blank room builder (available in replace & adjacent modes) */}
        {!isInstanceMode && (
          <div className="px-4 py-3 border-b border-[#1e293b] bg-[#0d141d] shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#cbd5e1]">
                <Grid3X3 className="w-3.5 h-3.5 text-[#d99b26]" />
                <span>Blank Room</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-[#8b9bb0]">
                  <span>Cols</span>
                  <input
                    type="number"
                    min={4}
                    max={60}
                    value={blankCols}
                    onChange={(e) => setBlankCols(Number(e.target.value))}
                    className="w-14 px-2 py-1 rounded border border-[#1e293b] bg-[#0b1117] text-[#e6edf3] tabular-nums focus:outline-none focus:border-[#d99b26]"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 text-[#8b9bb0]">
                  <span>Rows</span>
                  <input
                    type="number"
                    min={4}
                    max={60}
                    value={blankRows}
                    onChange={(e) => setBlankRows(Number(e.target.value))}
                    className="w-14 px-2 py-1 rounded border border-[#1e293b] bg-[#0b1117] text-[#e6edf3] tabular-nums focus:outline-none focus:border-[#d99b26]"
                  />
                </label>

                <div className="flex items-center gap-1">
                  {BLANK_FILL_CHARS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setBlankFill(ch)}
                      className={`w-7 h-7 rounded border font-mono text-sm font-normal transition-colors ${
                        blankFill === ch
                          ? 'border-[#d99b26] bg-[#d99b26]/20 text-[#d99b26]'
                          : 'border-[#1e293b] bg-[#141e2b] text-[#cbd5e1] hover:border-[#475569]'
                      }`}
                      title={`Fill with '${ch}'`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleCreateBlank}
                  className="min-h-[30px] px-3 rounded-md bg-[#d99b26] text-[#0b1117] font-semibold hover:bg-[#e5aa3b] transition-colors whitespace-nowrap"
                >
                  Create Blank
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Search & category filters */}
        <div className="px-4 py-2.5 border-b border-[#1e293b] space-y-2 shrink-0">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-[#1e293b] bg-[#0b1117]">
            <Search className="w-3.5 h-3.5 text-[#8b9bb0] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isInstanceMode
                  ? 'Search isolated instances, dungeons, or rooms…'
                  : 'Search templates, bog chunks, stairs, or rooms…'
              }
              className="flex-1 min-w-0 bg-transparent text-xs text-[#e6edf3] placeholder-[#64748b] focus:outline-none"
              autoFocus
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? isInstanceMode
                      ? 'bg-[#a78bfa] text-[#0b1117]'
                      : 'bg-[#d99b26] text-[#0b1117]'
                    : 'bg-[#0b1117] text-[#8b9bb0] border border-[#1e293b] hover:text-[#e6edf3]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Catalog list */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1e293b]/60">
          {filtered.map((entry) => {
            const previewLines = entry.grid.slice(0, 6).map((l) => l.slice(0, 22));
            const kind = 'kind' in entry ? entry.kind : 'room';
            return (
              <button
                key={`${entry.category}:${entry.key}`}
                type="button"
                onClick={() =>
                  onSelect({
                    key: entry.key,
                    title: customTitle.trim() || entry.title,
                    grid: [...entry.grid],
                    side,
                    kind,
                    triggerChar,
                  })
                }
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#1a2533] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#e6edf3] truncate">{entry.title}</div>
                  <div className="mt-0.5 text-[11px] text-[#8b9bb0] tabular-nums truncate">
                    {entry.category} · {entry.subtitle}
                  </div>
                </div>
                <pre className="hidden sm:block shrink-0 px-2 py-1 rounded border border-[#1e293b] bg-[#0b1117] font-mono text-[9px] leading-[1.05] text-[#8b9bb0] overflow-hidden select-none">
                  {previewLines.join('\n')}
                </pre>
              </button>
            );
          })}

          {filtered.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-[#8b9bb0]">No matching entries found.</p>
          )}
        </div>
      </div>
    </div>
  );
}
