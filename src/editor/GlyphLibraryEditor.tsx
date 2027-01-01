/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { GlyphLibraryEntry, GlyphLibraryOverrides, PaletteGroupKey } from './draftStore';
import {
  getBuiltInGlyphItem,
  getEffectiveGlyphList,
  getRemovedBuiltInGlyphs,
  isBuiltInGlyph,
  PALETTE_GROUP_LABELS,
  PALETTE_GROUP_ORDER,
  type ResolvedGlyphItem,
} from './palette';

interface GlyphLibraryEditorProps {
  glyphs: GlyphLibraryOverrides;
  onSaveGlyph: (entry: GlyphLibraryEntry, isNew: boolean) => void;
  onRemoveGlyph: (char: string) => void;
  onRestoreGlyph: (char: string) => void;
  onResetGlyph: (char: string) => void;
  onResetLibrary: () => void;
  onClose: () => void;
}

type FilterGroup = 'all' | PaletteGroupKey;

interface FormState {
  mode: 'edit' | 'new';
  char: string;
  label: string;
  shortHint: string;
  group: PaletteGroupKey;
  bg: string;
  fg: string;
  border: string;
  useBorder: boolean;
  quickInsert: boolean;
}

function normalizeHex(input: string, fallback: string): string {
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase();
  }
  return fallback;
}

function formFromItem(item: ResolvedGlyphItem): FormState {
  return {
    mode: 'edit',
    char: item.char,
    label: item.label,
    shortHint: item.shortHint ?? '',
    group: item.group,
    bg: normalizeHex(item.bg, '#262d3d'),
    fg: normalizeHex(item.fg, '#e2e8f0'),
    border: normalizeHex(item.border ?? '#475569', '#475569'),
    useBorder: Boolean(item.border),
    quickInsert: item.quickInsert,
  };
}

function emptyNewForm(): FormState {
  return {
    mode: 'new',
    char: '',
    label: '',
    shortHint: '',
    group: 'props',
    bg: '#1e2c3a',
    fg: '#7dd3fc',
    border: '#3b6a8c',
    useBorder: true,
    quickInsert: true,
  };
}

export function GlyphLibraryEditor({
  glyphs,
  onSaveGlyph,
  onRemoveGlyph,
  onRestoreGlyph,
  onResetGlyph,
  onResetLibrary,
  onClose,
}: GlyphLibraryEditorProps) {
  const allGlyphs = useMemo(() => getEffectiveGlyphList(glyphs), [glyphs]);
  const removedGlyphs = useMemo(() => getRemovedBuiltInGlyphs(glyphs), [glyphs]);

  const [filterGroup, setFilterGroup] = useState<FilterGroup>('all');
  const [query, setQuery] = useState('');
  const [selectedChar, setSelectedChar] = useState<string | null>(() => allGlyphs[0]?.char ?? null);
  const [form, setForm] = useState<FormState>(() =>
    allGlyphs[0] ? formFromItem(allGlyphs[0]) : emptyNewForm()
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const selectedItem = useMemo(
    () => (selectedChar ? allGlyphs.find((g) => g.char === selectedChar) ?? null : null),
    [allGlyphs, selectedChar]
  );

  const filteredGlyphs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allGlyphs.filter((g) => {
      if (filterGroup !== 'all' && g.group !== filterGroup) return false;
      if (!q) return true;
      return (
        g.char.toLowerCase().includes(q) ||
        g.label.toLowerCase().includes(q) ||
        (g.shortHint ?? '').toLowerCase().includes(q)
      );
    });
  }, [allGlyphs, filterGroup, query]);

  const customOrModifiedCount =
    Object.keys(glyphs.entries).length + Object.keys(glyphs.removed).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmResetAll) {
          setConfirmResetAll(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmResetAll, onClose]);

  const selectGlyph = (item: ResolvedGlyphItem) => {
    setSelectedChar(item.char);
    setForm(formFromItem(item));
    setErrorMsg(null);
    setSavedNotice(false);
  };

  const handleStartNew = () => {
    setSelectedChar(null);
    setForm(emptyNewForm());
    setErrorMsg(null);
    setSavedNotice(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawChar = form.char;
    if (!rawChar || rawChar.length !== 1 || rawChar === '\n' || rawChar === '\r' || rawChar === ' ') {
      setErrorMsg('Enter a single printable character (spaces and newlines are reserved).');
      return;
    }
    const cleanLabel = form.label.trim();
    if (!cleanLabel) {
      setErrorMsg('Enter a name for this glyph.');
      return;
    }
    if (form.mode === 'new' && allGlyphs.some((g) => g.char === rawChar)) {
      setErrorMsg(`Glyph '${rawChar}' already exists. Select it from the list to modify it.`);
      return;
    }

    const entry: GlyphLibraryEntry = {
      char: rawChar,
      label: cleanLabel,
      group: form.group,
      bg: normalizeHex(form.bg, '#262d3d'),
      fg: normalizeHex(form.fg, '#e2e8f0'),
      border: form.useBorder ? normalizeHex(form.border, '#475569') : undefined,
      shortHint: form.shortHint.trim() || undefined,
      quickInsert: form.quickInsert,
    };

    onSaveGlyph(entry, form.mode === 'new');
    setSelectedChar(rawChar);
    setForm({ ...form, mode: 'edit', bg: entry.bg, fg: entry.fg, border: entry.border ?? form.border });
    setErrorMsg(null);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1600);
  };

  const handleRemove = () => {
    if (form.mode !== 'edit' || !selectedChar) return;
    const removed = selectedChar;
    onRemoveGlyph(removed);
    const nextList = allGlyphs.filter((g) => g.char !== removed);
    if (nextList.length > 0) {
      selectGlyph(nextList[0]);
    } else {
      handleStartNew();
    }
  };

  const handleResetOne = () => {
    if (!selectedChar || !isBuiltInGlyph(selectedChar)) return;
    onResetGlyph(selectedChar);
    const base = getBuiltInGlyphItem(selectedChar);
    if (base) {
      setForm(formFromItem(base));
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1600);
    }
  };

  const handleRestoreOne = (char: string) => {
    onRestoreGlyph(char);
    const base = getBuiltInGlyphItem(char);
    if (base) {
      setSelectedChar(base.char);
      setForm(formFromItem(base));
    }
  };

  const handleConfirmResetAll = () => {
    onResetLibrary();
    setConfirmResetAll(false);
    const fallback = getBuiltInGlyphItem('.') ?? allGlyphs[0];
    if (fallback) {
      setSelectedChar(fallback.char);
      setForm(formFromItem(fallback));
    }
  };

  const previewBg = normalizeHex(form.bg, '#262d3d');
  const previewFg = normalizeHex(form.fg, '#e2e8f0');
  const previewBorder = form.useBorder ? normalizeHex(form.border, '#475569') : 'transparent';
  const previewChar = form.char || '?';

  const groupTabs: Array<{ id: FilterGroup; label: string }> = [
    { id: 'all', label: 'All' },
    ...PALETTE_GROUP_ORDER.map((id) => ({ id, label: PALETTE_GROUP_LABELS[id] })),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[1px] p-0 sm:p-4"
      onClick={onClose}
    >
      <section
        className="flex flex-col w-full h-full sm:w-[920px] sm:max-w-[96vw] sm:h-[680px] sm:max-h-[90dvh] bg-[#111923] sm:border border-[#1e293b] sm:rounded-xl text-[#e6edf3] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="ASCII Glyph Library Editor"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#1e293b] bg-[#0d141d] shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-tight text-[#e6edf3]">
              ASCII Glyph Library
            </h2>
            <p className="mt-0.5 text-xs text-[#8b9bb0] tabular-nums">
              {allGlyphs.length} active glyphs
              {customOrModifiedCount > 0 ? ` · ${customOrModifiedCount} customized` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleStartNew}
              className="min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-md bg-[#d99b26] text-[#0b1117] text-xs font-semibold hover:bg-[#e5aa3b] transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Glyph</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] -mr-1 flex items-center justify-center rounded-md text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1a2533] transition-colors"
              aria-label="Close glyph library"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main 2-column body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left: Search, filters & glyph list */}
          <div className="w-full md:w-[340px] lg:w-[380px] h-[44%] md:h-full flex flex-col border-b md:border-b-0 md:border-r border-[#1e293b] bg-[#0b1117] shrink-0 min-h-0">
            <div className="px-3 pt-2.5 pb-2 space-y-2 border-b border-[#1e293b] shrink-0">
              <div className="flex items-center gap-2 px-2.5 h-8 rounded-md border border-[#1e293b] bg-[#111923]">
                <Search className="w-3.5 h-3.5 text-[#8b9bb0] shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search symbol or name…"
                  className="flex-1 min-w-0 bg-transparent text-xs text-[#e6edf3] placeholder-[#64748b] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-[#8b9bb0] hover:text-[#e6edf3]"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {groupTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterGroup(tab.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      filterGroup === tab.id
                        ? 'bg-[#1e293b] text-[#e6edf3]'
                        : 'text-[#8b9bb0] hover:text-[#e6edf3]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1e293b]/50">
              {filteredGlyphs.map((item) => {
                const isActive = form.mode === 'edit' && selectedChar === item.char;
                return (
                  <button
                    key={item.char}
                    type="button"
                    onClick={() => selectGlyph(item)}
                    className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
                      isActive ? 'bg-[#172130] ring-1 ring-inset ring-[#d99b26]/60' : 'hover:bg-[#111923]'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded flex items-center justify-center font-mono text-base leading-none shrink-0 border"
                      style={{
                        backgroundColor: item.bg,
                        color: item.fg,
                        borderColor: item.border ?? 'rgba(255,255,255,0.08)',
                      }}
                    >
                      {item.char}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-[#e6edf3] truncate">
                          {item.label}
                        </span>
                        {item.source === 'custom' && (
                          <span className="text-[10px] font-medium text-[#4ade80] shrink-0">
                            Custom
                          </span>
                        )}
                        {item.source === 'modified' && (
                          <span className="text-[10px] font-medium text-[#d99b26] shrink-0">
                            Edited
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#8b9bb0] truncate">
                        {PALETTE_GROUP_LABELS[item.group]}
                        {item.shortHint ? ` · ${item.shortHint}` : ''}
                        {item.quickInsert ? ' · Bar' : ''}
                      </div>
                    </div>
                  </button>
                );
              })}

              {filteredGlyphs.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-[#8b9bb0]">
                  No matching glyphs.
                </p>
              )}

              {removedGlyphs.length > 0 && !query.trim() && (
                <div className="bg-[#0d141d]">
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#f87171]">
                    Removed Built-Ins ({removedGlyphs.length})
                  </div>
                  <div className="divide-y divide-[#1e293b]/50">
                    {removedGlyphs.map((item) => (
                      <div
                        key={`removed:${item.char}`}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded flex items-center justify-center font-mono text-sm leading-none shrink-0 opacity-60 border"
                            style={{
                              backgroundColor: item.bg,
                              color: item.fg,
                              borderColor: item.border ?? 'rgba(255,255,255,0.08)',
                            }}
                          >
                            {item.char}
                          </span>
                          <span className="text-xs text-[#cbd5e1] truncate">{item.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreOne(item.char)}
                          className="min-h-[26px] px-2 inline-flex items-center gap-1 rounded border border-[#1e293b] bg-[#141e2b] text-[11px] font-medium text-[#e6edf3] hover:border-[#d99b26] hover:text-[#d99b26] transition-colors shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Add / Modify glyph form */}
          <form
            onSubmit={handleSubmit}
            className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#111923]"
          >
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {/* Preview banner */}
              <div className="flex items-center gap-4 p-3 rounded-lg border border-[#1e293b] bg-[#0b1117]">
                <div
                  className="w-14 h-14 rounded-md flex items-center justify-center font-mono text-3xl leading-none border-2 shrink-0"
                  style={{
                    backgroundColor: previewBg,
                    color: previewFg,
                    borderColor: previewBorder,
                  }}
                >
                  {previewChar}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-sm font-semibold text-[#e6edf3] truncate">
                    {form.mode === 'new'
                      ? form.label.trim() || 'New Glyph'
                      : form.label.trim() || selectedItem?.label || 'Edit Glyph'}
                  </div>
                  {/* Tiny context strip */}
                  <div className="flex items-center gap-0.5 font-mono text-sm leading-none">
                    {['#', '.', '.', previewChar, '.', '.'].map((c, idx) => (
                      <span
                        key={idx}
                        className="w-6 h-6 flex items-center justify-center border"
                        style={
                          idx === 3
                            ? {
                                backgroundColor: previewBg,
                                color: previewFg,
                                borderColor: previewBorder,
                              }
                            : c === '#'
                              ? {
                                  backgroundColor: '#2d3748',
                                  color: '#a0aec0',
                                  borderColor: '#3f4e63',
                                }
                              : {
                                  backgroundColor: '#261e18',
                                  color: '#9c8369',
                                  borderColor: 'rgba(255,255,255,0.04)',
                                }
                        }
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="px-3 py-2 rounded-md border border-[#f87171]/50 bg-[#3d1519]/60 text-xs text-[#fca5a5]">
                  {errorMsg}
                </div>
              )}

              {/* Char + Group row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#8b9bb0]">Character</span>
                  <input
                    type="text"
                    maxLength={1}
                    value={form.char}
                    disabled={form.mode === 'edit'}
                    onChange={(e) => {
                      const val = e.target.value.slice(-1);
                      setForm((prev) => ({ ...prev, char: val }));
                      setErrorMsg(null);
                    }}
                    placeholder="e.g. $"
                    className="w-full h-9 px-3 rounded-md border border-[#1e293b] bg-[#0b1117] font-mono text-base text-[#e6edf3] placeholder-[#475569] focus:outline-none focus:border-[#d99b26] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-medium text-[#8b9bb0]">Category</span>
                  <select
                    value={form.group}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, group: e.target.value as PaletteGroupKey }))
                    }
                    className="w-full h-9 px-2.5 rounded-md border border-[#1e293b] bg-[#0b1117] text-xs text-[#e6edf3] focus:outline-none focus:border-[#d99b26]"
                  >
                    {PALETTE_GROUP_ORDER.map((id) => (
                      <option key={id} value={id}>
                        {PALETTE_GROUP_LABELS[id]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Label + Hint row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#8b9bb0]">Label</span>
                  <input
                    type="text"
                    value={form.label}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, label: e.target.value }));
                      setErrorMsg(null);
                    }}
                    placeholder="e.g. Brazier"
                    className="w-full h-9 px-3 rounded-md border border-[#1e293b] bg-[#0b1117] text-xs text-[#e6edf3] placeholder-[#475569] focus:outline-none focus:border-[#d99b26]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#8b9bb0]">Short Hint</span>
                  <input
                    type="text"
                    value={form.shortHint}
                    onChange={(e) => setForm((prev) => ({ ...prev, shortHint: e.target.value }))}
                    placeholder="e.g. Light, Solid, Loot"
                    className="w-full h-9 px-3 rounded-md border border-[#1e293b] bg-[#0b1117] text-xs text-[#e6edf3] placeholder-[#475569] focus:outline-none focus:border-[#d99b26]"
                  />
                </label>
              </div>

              {/* Colors */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#8b9bb0]">Background</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={previewBg}
                      onChange={(e) => setForm((prev) => ({ ...prev, bg: e.target.value }))}
                      className="w-9 h-9 rounded border border-[#1e293b] bg-[#0b1117] p-0.5 cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={form.bg}
                      onChange={(e) => setForm((prev) => ({ ...prev, bg: e.target.value }))}
                      className="w-full h-9 px-2 rounded-md border border-[#1e293b] bg-[#0b1117] font-mono text-xs text-[#e6edf3] focus:outline-none focus:border-[#d99b26]"
                    />
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#8b9bb0]">Glyph Color</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={previewFg}
                      onChange={(e) => setForm((prev) => ({ ...prev, fg: e.target.value }))}
                      className="w-9 h-9 rounded border border-[#1e293b] bg-[#0b1117] p-0.5 cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={form.fg}
                      onChange={(e) => setForm((prev) => ({ ...prev, fg: e.target.value }))}
                      className="w-full h-9 px-2 rounded-md border border-[#1e293b] bg-[#0b1117] font-mono text-xs text-[#e6edf3] focus:outline-none focus:border-[#d99b26]"
                    />
                  </div>
                </label>

                <div className="space-y-1">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#8b9bb0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.useBorder}
                      onChange={(e) => setForm((prev) => ({ ...prev, useBorder: e.target.checked }))}
                      className="accent-[#d99b26]"
                    />
                    <span>Border Color</span>
                  </label>
                  <div className={`flex items-center gap-1.5 ${form.useBorder ? '' : 'opacity-40'}`}>
                    <input
                      type="color"
                      value={normalizeHex(form.border, '#475569')}
                      disabled={!form.useBorder}
                      onChange={(e) => setForm((prev) => ({ ...prev, border: e.target.value }))}
                      className="w-9 h-9 rounded border border-[#1e293b] bg-[#0b1117] p-0.5 cursor-pointer shrink-0 disabled:cursor-not-allowed"
                    />
                    <input
                      type="text"
                      value={form.border}
                      disabled={!form.useBorder}
                      onChange={(e) => setForm((prev) => ({ ...prev, border: e.target.value }))}
                      className="w-full h-9 px-2 rounded-md border border-[#1e293b] bg-[#0b1117] font-mono text-xs text-[#e6edf3] focus:outline-none focus:border-[#d99b26] disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              {/* Quick-insert bar toggle */}
              <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-md border border-[#1e293b] bg-[#0b1117] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.quickInsert}
                  onChange={(e) => setForm((prev) => ({ ...prev, quickInsert: e.target.checked }))}
                  className="accent-[#d99b26] w-4 h-4"
                />
                <div>
                  <div className="text-xs font-medium text-[#e6edf3]">
                    Show in editor map glyphs bar
                  </div>
                  <div className="text-[11px] text-[#8b9bb0]">
                    Display this glyph in the quick-insert strip inside the ASCII editor
                  </div>
                </div>
              </label>

              {confirmResetAll && (
                <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-md border border-[#d99b26]/50 bg-[#d99b26]/10 text-xs text-[#f3cf82]">
                  <span>Reset all glyph customizations back to defaults?</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmResetAll(false)}
                      className="px-2 py-1 rounded hover:bg-white/10 text-[#e6edf3]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmResetAll}
                      className="px-2.5 py-1 rounded bg-[#d99b26] text-[#0b1117] font-semibold"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Form footer actions */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-[#1e293b] bg-[#0d141d] shrink-0">
              <div className="flex items-center gap-1.5">
                {form.mode === 'edit' && selectedChar && (
                  <button
                    type="button"
                    onClick={handleRemove}
                    className="min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#141e2b] text-xs font-medium text-[#f87171] hover:bg-[#3d1519]/60 hover:border-[#f87171]/50 transition-colors"
                    title={
                      isBuiltInGlyph(selectedChar)
                        ? 'Hide built-in glyph (can be restored)'
                        : 'Delete custom glyph'
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Remove</span>
                  </button>
                )}
                {form.mode === 'edit' &&
                  selectedItem?.source === 'modified' &&
                  selectedChar && (
                    <button
                      type="button"
                      onClick={handleResetOne}
                      className="min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#141e2b] text-xs font-medium text-[#cbd5e1] hover:border-[#d99b26]/70 transition-colors"
                      title="Restore this glyph to its built-in defaults"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Default</span>
                    </button>
                  )}
                {customOrModifiedCount > 0 && !confirmResetAll && (
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(true)}
                    className="min-h-[36px] px-2.5 rounded-md text-xs text-[#8b9bb0] hover:text-[#e6edf3] hover:bg-[#1a2533] transition-colors"
                  >
                    Reset all
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#4ade80]">
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </span>
                )}
                <button
                  type="submit"
                  className="min-h-[36px] px-4 rounded-md bg-[#d99b26] text-[#0b1117] text-xs font-semibold hover:bg-[#e5aa3b] transition-colors"
                >
                  {form.mode === 'new' ? 'Add Glyph' : 'Save Glyph'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
