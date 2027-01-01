/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ORION_BUILD_VERSION } from '../cartridges/orion/constants';
import {
  emptyDraftState,
  emptyGlyphOverrides,
  type AttachedInstanceRecord,
  type CardinalSide,
  type CustomRoomRecord,
  type GlyphLibraryEntry,
  type PaletteGroupKey,
  type WorldDraftState,
} from './draftStore';
import { getBaselineGridForKey } from './worldComposer';

export const DEFAULT_LIVE_REPO = 'x-krizn/minuteman-v-2';
export const DEFAULT_LIVE_BRANCH = 'main';
export const WORLD_DATA_PATH_PREFIX = 'src/cartridges/orion/database/world/';

const SKIP_WORLD_FILES = new Set([
  'biomes.ts',
  'area.ts',
  'region.ts',
  'topology.ts',
  'universe.ts',
  'templates.ts',
]);

export interface DataSummaryCounts {
  rooms: number;
  removed: number;
  routeTotals: number;
  customRooms: number;
  roomPositions: number;
  attachedInstances: number;
  glyphsModified: number;
  glyphsRemoved: number;
  totalEdits: number;
}

export interface WorldDataSnapshot {
  format: 'orion-world-editor-snapshot';
  schemaVersion: 3;
  appVersion: string;
  sourceRepo: string;
  exportedAt: string;
  summary: DataSummaryCounts;
  drafts: WorldDraftState;
}

export interface ParsedRoomEntry {
  key: string;
  filePath: string;
  grid: string[];
  status: 'unchanged' | 'changed' | 'unrecognized';
}

export interface ImportPreviewResult {
  kind: 'snapshot' | 'ts-rooms';
  sourceLabel: string;
  summary: DataSummaryCounts;
  drafts: WorldDraftState;
  roomsParsed?: number;
  roomsChanged?: number;
  roomsUnchanged?: number;
  roomsUnrecognized?: number;
  filesScanned?: number;
  changedKeys?: string[];
  warnings?: string[];
}

export interface FetchProgress {
  phase: 'tree' | 'files' | 'done';
  loaded: number;
  total: number;
  message: string;
}

export function summarizeDraftState(drafts: WorldDraftState): DataSummaryCounts {
  const rooms = Object.keys(drafts.rooms).length;
  const removed = Object.keys(drafts.removed).length;
  const routeTotals = Object.keys(drafts.routeTotals).length;
  const customRooms = Object.keys(drafts.customRooms).length;
  const roomPositions = Object.keys(drafts.roomPositions).length;
  const attachedInstances = Object.values(drafts.attachedInstances).reduce(
    (sum, list) => sum + list.length,
    0
  );
  const glyphsModified = Object.keys(drafts.glyphs.entries).length;
  const glyphsRemoved = Object.keys(drafts.glyphs.removed).length;
  return {
    rooms,
    removed,
    routeTotals,
    customRooms,
    roomPositions,
    attachedInstances,
    glyphsModified,
    glyphsRemoved,
    totalEdits:
      rooms +
      removed +
      routeTotals +
      customRooms +
      roomPositions +
      attachedInstances +
      glyphsModified +
      glyphsRemoved,
  };
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((line) => typeof line === 'string');
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isCardinalSide(v: unknown): v is CardinalSide {
  return v === 'N' || v === 'E' || v === 'S' || v === 'W';
}

function isPaletteGroup(v: unknown): v is PaletteGroupKey {
  return v === 'terrain' || v === 'walls' || v === 'props' || v === 'spawns';
}

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v);
}

export function normalizeDraftState(raw: unknown): WorldDraftState {
  const base = emptyDraftState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const parsed = raw as Record<string, unknown>;

  if (parsed.rooms && typeof parsed.rooms === 'object') {
    for (const [k, v] of Object.entries(parsed.rooms as Record<string, unknown>)) {
      if (isStringArray(v) && v.length > 0) base.rooms[k] = v;
    }
  }
  if (parsed.removed && typeof parsed.removed === 'object') {
    for (const [k, v] of Object.entries(parsed.removed as Record<string, unknown>)) {
      if (v === true) base.removed[k] = true;
    }
  }
  if (parsed.routeTotals && typeof parsed.routeTotals === 'object') {
    for (const [k, v] of Object.entries(parsed.routeTotals as Record<string, unknown>)) {
      if (isFiniteNum(v) && v >= 0 && v <= 8) base.routeTotals[k] = Math.round(v);
    }
  }
  if (parsed.customRooms && typeof parsed.customRooms === 'object') {
    for (const [k, v] of Object.entries(parsed.customRooms as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const r = v as Record<string, unknown>;
      if (
        typeof r.key === 'string' &&
        typeof r.title === 'string' &&
        (r.layer === 'overworld' || r.layer === 'dungeons') &&
        isFiniteNum(r.x) &&
        isFiniteNum(r.y) &&
        isStringArray(r.grid)
      ) {
        const cleanRoom: CustomRoomRecord = {
          key: r.key,
          title: r.title,
          regionLabel: typeof r.regionLabel === 'string' ? r.regionLabel : 'Custom Room',
          layer: r.layer,
          x: Math.round(r.x),
          y: Math.round(r.y),
          grid: r.grid,
        };
        base.customRooms[k] = cleanRoom;
      }
    }
  }
  if (parsed.roomPositions && typeof parsed.roomPositions === 'object') {
    for (const [k, v] of Object.entries(parsed.roomPositions as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const p = v as Record<string, unknown>;
      if (isFiniteNum(p.x) && isFiniteNum(p.y)) {
        base.roomPositions[k] = { x: Math.round(p.x), y: Math.round(p.y) };
      }
    }
  }
  if (parsed.attachedInstances && typeof parsed.attachedInstances === 'object') {
    for (const [pk, list] of Object.entries(parsed.attachedInstances as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const clean: AttachedInstanceRecord[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const inst = item as Record<string, unknown>;
        if (
          typeof inst.id === 'string' &&
          typeof inst.targetKey === 'string' &&
          typeof inst.title === 'string' &&
          (inst.kind === 'instance' || inst.kind === 'dungeon' || inst.kind === 'room') &&
          isCardinalSide(inst.side)
        ) {
          clean.push({
            id: inst.id,
            parentKey: pk,
            targetKey: inst.targetKey,
            title: inst.title,
            kind: inst.kind,
            side: inst.side,
            triggerChar:
              typeof inst.triggerChar === 'string' && inst.triggerChar ? inst.triggerChar[0] : '@',
            offsetX: isFiniteNum(inst.offsetX) ? Math.round(inst.offsetX) : undefined,
            offsetY: isFiniteNum(inst.offsetY) ? Math.round(inst.offsetY) : undefined,
          });
        }
      }
      if (clean.length > 0) base.attachedInstances[pk] = clean;
    }
  }
  if (parsed.glyphs && typeof parsed.glyphs === 'object') {
    const gObj = parsed.glyphs as Record<string, unknown>;
    const cleanGlyphs = emptyGlyphOverrides();
    if (gObj.entries && typeof gObj.entries === 'object') {
      for (const [ch, val] of Object.entries(gObj.entries as Record<string, unknown>)) {
        if (ch.length !== 1 || ch === '\n' || ch === '\r') continue;
        if (!val || typeof val !== 'object') continue;
        const e = val as Record<string, unknown>;
        if (
          typeof e.label === 'string' &&
          isPaletteGroup(e.group) &&
          isHexColor(e.bg) &&
          isHexColor(e.fg)
        ) {
          const entry: GlyphLibraryEntry = {
            char: ch,
            label: e.label,
            group: e.group,
            bg: e.bg,
            fg: e.fg,
            border: isHexColor(e.border) ? e.border : undefined,
            shortHint: typeof e.shortHint === 'string' ? e.shortHint : undefined,
            quickInsert: typeof e.quickInsert === 'boolean' ? e.quickInsert : undefined,
          };
          cleanGlyphs.entries[ch] = entry;
        }
      }
    }
    if (gObj.removed && typeof gObj.removed === 'object') {
      for (const [ch, flag] of Object.entries(gObj.removed as Record<string, unknown>)) {
        if (ch.length === 1 && flag === true) {
          cleanGlyphs.removed[ch] = true;
        }
      }
    }
    base.glyphs = cleanGlyphs;
  }

  return base;
}

export function mergeDraftStates(current: WorldDraftState, incoming: WorldDraftState): WorldDraftState {
  const nextRemoved = { ...current.removed, ...incoming.removed };
  const nextGlyphRemoved = { ...current.glyphs.removed, ...incoming.glyphs.removed };
  for (const ch of Object.keys(incoming.glyphs.entries)) {
    delete nextGlyphRemoved[ch];
  }

  const nextInstances: Record<string, AttachedInstanceRecord[]> = { ...current.attachedInstances };
  for (const [pk, list] of Object.entries(incoming.attachedInstances)) {
    const existing = nextInstances[pk] ?? [];
    const byId = new Map(existing.map((item) => [item.id, item]));
    for (const item of list) byId.set(item.id, item);
    nextInstances[pk] = Array.from(byId.values());
  }

  return {
    rooms: { ...current.rooms, ...incoming.rooms },
    removed: nextRemoved,
    routeTotals: { ...current.routeTotals, ...incoming.routeTotals },
    customRooms: { ...current.customRooms, ...incoming.customRooms },
    roomPositions: { ...current.roomPositions, ...incoming.roomPositions },
    attachedInstances: nextInstances,
    glyphs: {
      entries: { ...current.glyphs.entries, ...incoming.glyphs.entries },
      removed: nextGlyphRemoved,
    },
  };
}

export function buildSnapshot(
  drafts: WorldDraftState,
  sourceRepo = DEFAULT_LIVE_REPO
): WorldDataSnapshot {
  return {
    format: 'orion-world-editor-snapshot',
    schemaVersion: 3,
    appVersion: ORION_BUILD_VERSION,
    sourceRepo,
    exportedAt: new Date().toISOString(),
    summary: summarizeDraftState(drafts),
    drafts,
  };
}

export function parseSnapshotJson(rawText: string, sourceLabel: string): ImportPreviewResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`Could not parse JSON in ${sourceLabel}.`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${sourceLabel} does not contain a valid JSON object.`);
  }
  const obj = parsed as Record<string, unknown>;
  const rawDrafts = obj.drafts && typeof obj.drafts === 'object' ? obj.drafts : obj;
  const drafts = normalizeDraftState(rawDrafts);
  return {
    kind: 'snapshot',
    sourceLabel,
    summary: summarizeDraftState(drafts),
    drafts,
  };
}

function unescapeJsString(raw: string): string {
  return raw
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function gridsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Safely extracts `RoomDefinition` ASCII `grid` string arrays from TypeScript map source files
 * without executing code. Matches `coord: '...'` (or `id: '...'`) followed by `grid: [ ... ]`.
 */
export function parseRoomsFromTypeScript(source: string, filePath: string): ParsedRoomEntry[] {
  const results: ParsedRoomEntry[] = [];
  const blockRegex = /export\s+const\s+\w+\s*:\s*RoomDefinition\s*=\s*\{/g;
  const starts: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(source)) !== null) {
    starts.push(match.index);
  }

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1] : source.length;
    const chunk = source.slice(start, end);

    const coordMatch = chunk.match(/\bcoord\s*:\s*['"]([^'"]+)['"]/);
    const idMatch = chunk.match(/\bid\s*:\s*['"]([^'"]+)['"]/);
    const key = coordMatch?.[1] ?? idMatch?.[1];
    if (!key) continue;

    const gridIdx = chunk.search(/\bgrid\s*:\s*\[/);
    if (gridIdx === -1) continue;
    const openBracket = chunk.indexOf('[', gridIdx);
    const closeBracket = chunk.indexOf(']', openBracket);
    if (openBracket === -1 || closeBracket === -1) continue;

    const arrayBody = chunk.slice(openBracket + 1, closeBracket);
    const lines: string[] = [];
    const strRegex = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"/g;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = strRegex.exec(arrayBody)) !== null) {
      const value = sMatch[1] !== undefined ? sMatch[1] : (sMatch[2] ?? '');
      lines.push(unescapeJsString(value));
    }
    if (lines.length === 0) continue;

    const baseline = getBaselineGridForKey(key);
    let status: ParsedRoomEntry['status'] = 'unrecognized';
    if (baseline && baseline.length > 0 && !(baseline.length === 1 && baseline[0] === '.')) {
      status = gridsEqual(baseline, lines) ? 'unchanged' : 'changed';
    } else if (baseline && gridsEqual(baseline, lines)) {
      status = 'unchanged';
    }

    results.push({ key, filePath, grid: lines, status });
  }

  return results;
}

export function buildPreviewFromParsedRooms(
  entries: ParsedRoomEntry[],
  sourceLabel: string,
  filesScanned: number,
  warnings: string[] = []
): ImportPreviewResult {
  const drafts = emptyDraftState();
  let roomsChanged = 0;
  let roomsUnchanged = 0;
  let roomsUnrecognized = 0;
  const changedKeys: string[] = [];

  for (const entry of entries) {
    if (entry.status === 'unchanged') {
      roomsUnchanged++;
    } else if (entry.status === 'changed') {
      roomsChanged++;
      drafts.rooms[entry.key] = entry.grid;
      changedKeys.push(entry.key);
    } else {
      roomsUnrecognized++;
    }
  }

  return {
    kind: 'ts-rooms',
    sourceLabel,
    summary: summarizeDraftState(drafts),
    drafts,
    roomsParsed: entries.length,
    roomsChanged,
    roomsUnchanged,
    roomsUnrecognized,
    filesScanned,
    changedKeys,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

export function parseRepoSlug(input: string): { owner: string; repo: string } | null {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
  return { owner, repo };
}

/**
 * Read-only fetch of public world map TypeScript files from GitHub.
 * Never writes or pushes back to GitHub.
 */
export async function fetchRoomsFromGitHubRepo(
  repoInput: string,
  branchInput: string,
  onProgress?: (p: FetchProgress) => void
): Promise<ImportPreviewResult> {
  const parsedRepo = parseRepoSlug(repoInput);
  if (!parsedRepo) {
    throw new Error('Enter a valid GitHub repo like x-krizn/minuteman-v-2.');
  }
  const branch = branchInput.trim() || DEFAULT_LIVE_BRANCH;
  const slug = `${parsedRepo.owner}/${parsedRepo.repo}`;

  onProgress?.({
    phase: 'tree',
    loaded: 0,
    total: 0,
    message: `Reading file tree from ${slug} (${branch})…`,
  });

  const treeUrl = `https://api.github.com/repos/${parsedRepo.owner}/${parsedRepo.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const treeRes = await fetch(treeUrl, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (!treeRes.ok) {
    if (treeRes.status === 404) {
      throw new Error(
        `Repository ${slug} (branch '${branch}') was not found or is private. You can import local files instead.`
      );
    }
    if (treeRes.status === 403 || treeRes.status === 429) {
      throw new Error(
        'GitHub API rate limit reached. Try again later or import the map files from your local repo.'
      );
    }
    throw new Error(`GitHub returned HTTP ${treeRes.status} while reading ${slug}.`);
  }

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path?: string; type?: string }>;
  };
  const targetPaths = (treeData.tree ?? [])
    .filter((item) => {
      if (item.type !== 'blob' || !item.path) return false;
      if (!item.path.startsWith(WORLD_DATA_PATH_PREFIX) || !item.path.endsWith('.ts')) return false;
      const fileName = item.path.split('/').pop() ?? '';
      return !SKIP_WORLD_FILES.has(fileName);
    })
    .map((item) => item.path as string);

  if (targetPaths.length === 0) {
    throw new Error(`No world data files found under ${WORLD_DATA_PATH_PREFIX} in ${slug}.`);
  }

  const allEntries: ParsedRoomEntry[] = [];
  const warnings: string[] = [];
  let loaded = 0;
  const total = targetPaths.length;
  const concurrency = 6;

  onProgress?.({
    phase: 'files',
    loaded: 0,
    total,
    message: `Scanning 0 / ${total} world files…`,
  });

  for (let i = 0; i < targetPaths.length; i += concurrency) {
    const batch = targetPaths.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (filePath) => {
        const rawUrl = `https://raw.githubusercontent.com/${parsedRepo.owner}/${parsedRepo.repo}/${encodeURIComponent(branch)}/${filePath}`;
        try {
          const res = await fetch(rawUrl);
          if (!res.ok) {
            warnings.push(`Skipped ${filePath} (HTTP ${res.status})`);
            return [];
          }
          const source = await res.text();
          return parseRoomsFromTypeScript(source, filePath);
        } catch {
          warnings.push(`Network error reading ${filePath}`);
          return [];
        }
      })
    );
    for (const chunk of results) {
      allEntries.push(...chunk);
    }
    loaded += batch.length;
    onProgress?.({
      phase: 'files',
      loaded,
      total,
      message: `Scanning ${loaded} / ${total} world files…`,
    });
  }

  onProgress?.({
    phase: 'done',
    loaded: total,
    total,
    message: `Finished scanning ${total} files (${allEntries.length} rooms found).`,
  });

  return buildPreviewFromParsedRooms(allEntries, `${slug}@${branch}`, total, warnings);
}

export async function parseLocalFiles(fileList: FileList | File[]): Promise<ImportPreviewResult> {
  const files = Array.from(fileList);
  if (files.length === 0) {
    throw new Error('Select at least one .json snapshot or .ts world map file.');
  }

  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.json')) {
    const text = await files[0].text();
    return parseSnapshotJson(text, files[0].name);
  }

  const tsFiles = files.filter((f) => f.name.toLowerCase().endsWith('.ts'));
  if (tsFiles.length === 0) {
    const jsonFile = files.find((f) => f.name.toLowerCase().endsWith('.json'));
    if (jsonFile) {
      const text = await jsonFile.text();
      return parseSnapshotJson(text, jsonFile.name);
    }
    throw new Error('Unsupported file type. Drop a .json snapshot or .ts world map file.');
  }

  const allEntries: ParsedRoomEntry[] = [];
  for (const file of tsFiles) {
    const source = await file.text();
    allEntries.push(...parseRoomsFromTypeScript(source, file.name));
  }

  if (allEntries.length === 0) {
    throw new Error(
      `No RoomDefinition ASCII grids found in ${tsFiles.length} selected TypeScript file(s).`
    );
  }

  return buildPreviewFromParsedRooms(
    allEntries,
    tsFiles.length === 1 ? tsFiles[0].name : `${tsFiles.length} local .ts files`,
    tsFiles.length
  );
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function downloadSnapshotJson(drafts: WorldDraftState, sourceRepo = DEFAULT_LIVE_REPO): string {
  const filename = `orion-world-data-v${ORION_BUILD_VERSION}-${dateStamp()}.json`;
  const snapshot = buildSnapshot(drafts, sourceRepo);
  triggerDownload(filename, JSON.stringify(snapshot, null, 2), 'application/json');
  return filename;
}

export function downloadPatchJson(drafts: WorldDraftState, sourceRepo = DEFAULT_LIVE_REPO): string {
  const filename = `orion-world-patch-v${ORION_BUILD_VERSION}-${dateStamp()}.json`;
  const payload = {
    format: 'orion-world-editor-patch',
    appVersion: ORION_BUILD_VERSION,
    targetRepo: sourceRepo,
    exportedAt: new Date().toISOString(),
    summary: summarizeDraftState(drafts),
    changes: drafts,
  };
  triggerDownload(filename, JSON.stringify(payload, null, 2), 'application/json');
  return filename;
}

export function downloadPatchMarkdown(
  drafts: WorldDraftState,
  sourceRepo = DEFAULT_LIVE_REPO
): string {
  const filename = `orion-world-patch-v${ORION_BUILD_VERSION}-${dateStamp()}.md`;
  const summary = summarizeDraftState(drafts);
  const out: string[] = [
    `# Orion World Editor Patch (v${ORION_BUILD_VERSION})`,
    '',
    `- **Target repo**: \`${sourceRepo}\``,
    `- **Exported**: ${new Date().toISOString()}`,
    `- **Total edits**: ${summary.totalEdits}`,
    '',
  ];

  const roomKeys = Object.keys(drafts.rooms);
  if (roomKeys.length > 0) {
    out.push(`## Modified Rooms (${roomKeys.length})`, '');
    for (const key of roomKeys) {
      out.push(`### \`${key}\``, '```ts', 'grid: [');
      for (const line of drafts.rooms[key]) {
        out.push(`  '${line.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`);
      }
      out.push('],', '```', '');
    }
  }

  const customKeys = Object.keys(drafts.customRooms);
  if (customKeys.length > 0) {
    out.push(`## Added Custom Rooms (${customKeys.length})`, '');
    for (const key of customKeys) {
      const r = drafts.customRooms[key];
      out.push(`### ${r.title} (\`${r.key}\`) — ${r.layer} @ (${r.x}, ${r.y})`);
      out.push('```ts', 'grid: [');
      for (const line of r.grid) {
        out.push(`  '${line.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`);
      }
      out.push('],', '```', '');
    }
  }

  const removedKeys = Object.keys(drafts.removed);
  if (removedKeys.length > 0) {
    out.push(`## Removed Rooms (${removedKeys.length})`, '');
    for (const key of removedKeys) out.push(`- \`${key}\``);
    out.push('');
  }

  const routeKeys = Object.keys(drafts.routeTotals);
  if (routeKeys.length > 0) {
    out.push(`## Route Count Overrides (${routeKeys.length})`, '');
    for (const key of routeKeys) out.push(`- \`${key}\`: **${drafts.routeTotals[key]}**`);
    out.push('');
  }

  const posKeys = Object.keys(drafts.roomPositions);
  if (posKeys.length > 0) {
    out.push(`## Repositioned Rooms (${posKeys.length})`, '');
    for (const key of posKeys) {
      const p = drafts.roomPositions[key];
      out.push(`- \`${key}\`: (${p.x}, ${p.y})`);
    }
    out.push('');
  }

  const attachEntries = Object.entries(drafts.attachedInstances);
  if (attachEntries.length > 0) {
    out.push('## Attached Instances', '');
    for (const [parentKey, list] of attachEntries) {
      for (const inst of list) {
        out.push(
          `- \`${parentKey}\` → **${inst.title}** (\`${inst.targetKey}\`, side \`${inst.side}\`, trigger \`${inst.triggerChar}\`)`
        );
      }
    }
    out.push('');
  }

  const glyphKeys = Object.keys(drafts.glyphs.entries);
  const glyphRemoved = Object.keys(drafts.glyphs.removed);
  if (glyphKeys.length > 0 || glyphRemoved.length > 0) {
    out.push('## ASCII Glyph Library Changes', '');
    for (const ch of glyphKeys) {
      const g = drafts.glyphs.entries[ch];
      out.push(
        `- \`${g.char}\` — **${g.label}** (${g.group}, bg \`${g.bg}\`, fg \`${g.fg}\`${g.border ? `, border \`${g.border}\`` : ''})`
      );
    }
    for (const ch of glyphRemoved) {
      out.push(`- Removed built-in glyph \`${ch}\``);
    }
    out.push('');
  }

  if (summary.totalEdits === 0) {
    out.push('_No local edits recorded yet._', '');
  }

  triggerDownload(filename, out.join('\n'), 'text/markdown;charset=utf-8');
  return filename;
}
