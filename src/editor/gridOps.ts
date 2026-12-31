/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ENEMY_ROLE_SET } from './palette';
import type { CellCoord, GridClipboard, GridSelectionRect, ResizeAnchor } from './types';

export function getGridDimensions(grid: string[]): { cols: number; rows: number } {
  const rows = grid.length;
  let cols = 0;
  for (const r of grid) {
    if (r.length > cols) cols = r.length;
  }
  return { cols, rows };
}

export function normalizeGrid(grid: string[], fillChar = '.'): string[] {
  const { cols } = getGridDimensions(grid);
  if (cols === 0) return grid.slice();
  return grid.map((r) => (r.length < cols ? r + fillChar.repeat(cols - r.length) : r));
}

export function setCell(grid: string[], col: number, row: number, char: string): string[] {
  if (row < 0 || row >= grid.length) return grid;
  const line = grid[row];
  if (col < 0 || col >= line.length) return grid;
  if (line[col] === char) return grid;
  const next = grid.slice();
  next[row] = line.slice(0, col) + char + line.slice(col + 1);
  return next;
}

export function applyBrush(
  grid: string[],
  col: number,
  row: number,
  char: string,
  brushSize: number
): string[] {
  const size = Math.max(1, Math.min(5, Math.floor(brushSize)));
  const half = Math.floor(size / 2);
  const startC = col - half;
  const startR = row - half;
  let changed = false;
  const next = grid.slice();

  for (let r = startR; r < startR + size; r++) {
    if (r < 0 || r >= next.length) continue;
    const line = next[r];
    let updated: string[] | null = null;
    for (let c = startC; c < startC + size; c++) {
      if (c < 0 || c >= line.length) continue;
      if (line[c] !== char) {
        if (!updated) updated = line.split('');
        updated[c] = char;
        changed = true;
      }
    }
    if (updated) next[r] = updated.join('');
  }
  return changed ? next : grid;
}

export function getLineCells(a: CellCoord, b: CellCoord): CellCoord[] {
  const cells: CellCoord[] = [];
  let x0 = a.col;
  let y0 = a.row;
  const x1 = b.col;
  const y1 = b.row;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    cells.push({ col: x0, row: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return cells;
}

export function applyLine(
  grid: string[],
  a: CellCoord,
  b: CellCoord,
  char: string,
  brushSize: number
): string[] {
  let next = grid;
  for (const pt of getLineCells(a, b)) {
    next = applyBrush(next, pt.col, pt.row, char, brushSize);
  }
  return next;
}

export function normalizeRect(a: CellCoord, b: CellCoord): GridSelectionRect {
  return {
    x0: Math.min(a.col, b.col),
    y0: Math.min(a.row, b.row),
    x1: Math.max(a.col, b.col),
    y1: Math.max(a.row, b.row),
  };
}

export function applyRect(
  grid: string[],
  a: CellCoord,
  b: CellCoord,
  char: string,
  filled = true
): string[] {
  const { x0, y0, x1, y1 } = normalizeRect(a, b);
  const rows = grid.length;
  if (rows === 0) return grid;
  const next = grid.slice();
  let changed = false;

  for (let r = Math.max(0, y0); r <= Math.min(rows - 1, y1); r++) {
    const line = next[r];
    let chars: string[] | null = null;
    for (let c = Math.max(0, x0); c <= Math.min(line.length - 1, x1); c++) {
      const onEdge = r === y0 || r === y1 || c === x0 || c === x1;
      if (!filled && !onEdge) continue;
      if (line[c] !== char) {
        if (!chars) chars = line.split('');
        chars[c] = char;
        changed = true;
      }
    }
    if (chars) next[r] = chars.join('');
  }
  return changed ? next : grid;
}

export function floodFill(
  grid: string[],
  col: number,
  row: number,
  newChar: string
): string[] {
  if (row < 0 || row >= grid.length) return grid;
  if (col < 0 || col >= grid[row].length) return grid;
  const target = grid[row][col];
  if (target === newChar) return grid;

  const matrix = grid.map((r) => r.split(''));
  const stack: Array<[number, number]> = [[col, row]];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const [cx, cy] = stack.pop()!;
    const key = `${cx},${cy}`;
    if (visited.has(key)) continue;
    if (cy < 0 || cy >= matrix.length) continue;
    if (cx < 0 || cx >= matrix[cy].length) continue;
    if (matrix[cy][cx] !== target) continue;

    visited.add(key);
    matrix[cy][cx] = newChar;
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }

  return matrix.map((r) => r.join(''));
}

export function copyGridRect(grid: string[], rect: GridSelectionRect): GridClipboard {
  const rows: string[] = [];
  const x0 = Math.max(0, rect.x0);
  const y0 = Math.max(0, rect.y0);
  const x1 = rect.x1;
  const y1 = Math.min(grid.length - 1, rect.y1);
  for (let r = y0; r <= y1; r++) {
    rows.push(grid[r].slice(x0, x1 + 1));
  }
  return {
    width: Math.max(0, x1 - x0 + 1),
    height: rows.length,
    rows,
  };
}

export function stampGridRows(
  grid: string[],
  originCol: number,
  originRow: number,
  stampRows: string[],
  options?: { mirrorX?: boolean; transparentChar?: string }
): string[] {
  const next = grid.slice();
  let changed = false;

  for (let dr = 0; dr < stampRows.length; dr++) {
    const r = originRow + dr;
    if (r < 0 || r >= next.length) continue;
    const rawStamp = stampRows[dr];
    const src = options?.mirrorX ? rawStamp.split('').reverse().join('') : rawStamp;
    const line = next[r];
    let chars: string[] | null = null;
    for (let dc = 0; dc < src.length; dc++) {
      const c = originCol + dc;
      if (c < 0 || c >= line.length) continue;
      const ch = src[dc];
      if (options?.transparentChar && ch === options.transparentChar) continue;
      if (line[c] !== ch) {
        if (!chars) chars = line.split('');
        chars[c] = ch;
        changed = true;
      }
    }
    if (chars) next[r] = chars.join('');
  }
  return changed ? next : grid;
}

export function resizeGrid(
  grid: string[],
  targetCols: number,
  targetRows: number,
  anchor: ResizeAnchor,
  fillChar = '.'
): string[] {
  const cols = Math.max(4, Math.min(80, Math.floor(targetCols)));
  const rows = Math.max(4, Math.min(60, Math.floor(targetRows)));
  const { cols: srcCols, rows: srcRows } = getGridDimensions(grid);
  const pad = fillChar.length > 0 ? fillChar[0] : '.';

  let offsetX = 0;
  if (anchor.includes('right')) offsetX = cols - srcCols;
  else if (!anchor.includes('left')) offsetX = Math.floor((cols - srcCols) / 2);

  let offsetY = 0;
  if (anchor.includes('bottom')) offsetY = rows - srcRows;
  else if (!anchor.includes('top')) offsetY = Math.floor((rows - srcRows) / 2);

  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    const srcR = r - offsetY;
    const lineChars: string[] = [];
    for (let c = 0; c < cols; c++) {
      const srcC = c - offsetX;
      if (srcR >= 0 && srcR < srcRows && srcC >= 0 && srcC < (grid[srcR]?.length ?? 0)) {
        lineChars.push(grid[srcR][srcC]);
      } else {
        lineChars.push(pad);
      }
    }
    out.push(lineChars.join(''));
  }
  return out;
}

export function parseRawAscii(raw: string): { grid: string[]; error?: string } {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l, i, arr) => !(i === arr.length - 1 && l === ''));

  if (lines.length === 0) {
    return { grid: [], error: 'Grid cannot be empty.' };
  }
  const expected = lines[0].length;
  if (expected === 0) {
    return { grid: [], error: 'Rows cannot be empty.' };
  }
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].length !== expected) {
      return {
        grid: lines,
        error: `Row ${i} has length ${lines[i].length}, expected ${expected}.`,
      };
    }
  }
  return { grid: lines };
}

/**
 * Computes reading-order occurrence index for every enemy role token in a room grid.
 * Matches Orion's `resolveRoomEnemyTypeAtChar(char, ctx, occurrenceIndex)` contract.
 */
export function computeSpawnOccurrences(grid: string[]): Map<string, number> {
  const counts: Record<string, number> = {};
  const map = new Map<string, number>();
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ENEMY_ROLE_SET.has(ch)) {
        const idx = counts[ch] ?? 0;
        counts[ch] = idx + 1;
        map.set(`${c},${r}`, idx);
      }
    }
  }
  return map;
}

/**
 * Checks if a border cell is walkable (used for doorway seam overlay markers).
 */
export function isBorderOpening(
  char: string,
  solidCheck: (ch: string) => boolean
): boolean {
  return !solidCheck(char) && char !== '_';
}
