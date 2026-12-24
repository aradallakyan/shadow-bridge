import type { Cell } from '../utils/Types';

/**
 * Immutable rectangular grid of string tokens. Tokens may be multi-character
 * (e.g. "P3" = pillar of height 3, "D1" = door on channel 1).
 */
export class Grid<T = string> {
  readonly width: number;
  readonly height: number;
  private readonly cells: readonly T[];

  constructor(rows: readonly (readonly T[])[]) {
    this.height = rows.length;
    this.width = rows.length ? Math.max(...rows.map((r) => r.length)) : 0;
    const cells: T[] = [];
    for (let z = 0; z < this.height; z++) {
      for (let x = 0; x < this.width; x++) cells.push(rows[z][x]);
    }
    this.cells = cells;
  }

  inBounds(c: Cell): boolean {
    return c.x >= 0 && c.z >= 0 && c.x < this.width && c.z < this.height;
  }

  get(c: Cell): T | undefined {
    return this.inBounds(c) ? this.cells[c.z * this.width + c.x] : undefined;
  }

  *entries(): IterableIterator<{ cell: Cell; value: T }> {
    for (let z = 0; z < this.height; z++) {
      for (let x = 0; x < this.width; x++) yield { cell: { x, z }, value: this.cells[z * this.width + x] };
    }
  }

  find(predicate: (value: T, cell: Cell) => boolean): Cell | null {
    for (const { cell, value } of this.entries()) if (predicate(value, cell)) return cell;
    return null;
  }

  findAll(predicate: (value: T, cell: Cell) => boolean): Cell[] {
    const out: Cell[] = [];
    for (const { cell, value } of this.entries()) if (predicate(value, cell)) out.push(cell);
    return out;
  }

  toRows(): T[][] {
    const rows: T[][] = [];
    for (let z = 0; z < this.height; z++) rows.push(this.cells.slice(z * this.width, (z + 1) * this.width) as T[]);
    return rows;
  }
}

/** Parses a token like "P3" or "D1" into { type: 'P', arg: 3 }. */
export function parseToken(token: string): { type: string; arg: number | null } {
  const m = /^([A-Za-z])(\d*)$/.exec(token.trim());
  if (!m) return { type: token.trim().charAt(0) || 'X', arg: null };
  return { type: m[1], arg: m[2] === '' ? null : Number(m[2]) };
}
