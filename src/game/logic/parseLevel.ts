import { Grid, parseToken } from '@/core/puzzle/Grid';
import { DIRECTIONS, OPPOSITE, step } from '@/core/puzzle/Directions';
import type { Cell, Direction } from '@/core/utils/Types';
import type { SbLevel } from './types';

export interface SbCellInfo {
  type: string;
  /** Pillar height (0 for everything else). */
  height: number;
}

export interface SbPillar {
  cell: Cell;
  height: number;
}

export interface ParsedSbLevel {
  grid: Grid<SbCellInfo>;
  start: Cell;
  goal: Cell;
  pillars: SbPillar[];
  width: number;
  height: number;
  initialSun: Direction;
  /** One deterministic shadow mask per sun direction (1 = shadowed), indexed z * width + x. */
  shadows: Record<Direction, Uint8Array>;
}

export const DEFAULT_SUN: Direction = 'east';

const cache = new WeakMap<SbLevel, ParsedSbLevel>();

/**
 * Logical shadow projection. A pillar at `c` with height `n` shadows the cells
 * c + k * opposite(sun) for k = 1..n. Shadows pass over walls, pillars and
 * floors (overlaps are allowed) and are clipped at the board edge.
 */
export function computeShadowMask(width: number, height: number, pillars: readonly SbPillar[], sun: Direction): Uint8Array {
  const mask = new Uint8Array(width * height);
  const away = OPPOSITE[sun];
  for (const p of pillars) {
    for (let k = 1; k <= p.height; k++) {
      const c = step(p.cell, away, k);
      if (c.x < 0 || c.z < 0 || c.x >= width || c.z >= height) break;
      mask[c.z * width + c.x] = 1;
    }
  }
  return mask;
}

/** Parses (and memoises) the static structure of a level, including all four shadow masks. */
export function parseSbLevel(level: SbLevel): ParsedSbLevel {
  const hit = cache.get(level);
  if (hit) return hit;
  let start: Cell | null = null;
  let goal: Cell | null = null;
  const pillars: SbPillar[] = [];
  const rows = level.grid.map((row, z) =>
    row.map((token, x) => {
      const { type, arg } = parseToken(token);
      const info: SbCellInfo = { type, height: 0 };
      if (type === 'P') {
        info.height = Math.max(1, Math.min(9, arg ?? 1));
        pillars.push({ cell: { x, z }, height: info.height });
      }
      if (type === 'S') start = { x, z };
      if (type === 'G') goal = { x, z };
      return info;
    }),
  );
  if (!start || !goal) throw new Error(`Level ${level.id}: missing start or goal`);
  const grid = new Grid(rows);
  const shadows = {} as Record<Direction, Uint8Array>;
  for (const d of DIRECTIONS) shadows[d] = computeShadowMask(grid.width, grid.height, pillars, d);
  const parsed: ParsedSbLevel = {
    grid,
    start,
    goal,
    pillars,
    width: grid.width,
    height: grid.height,
    initialSun: level.sun ?? DEFAULT_SUN,
    shadows,
  };
  cache.set(level, parsed);
  return parsed;
}

export function isShadowed(parsed: ParsedSbLevel, sun: Direction, cell: Cell): boolean {
  if (!parsed.grid.inBounds(cell)) return false;
  return parsed.shadows[sun][cell.z * parsed.width + cell.x] === 1;
}

/** All in-board cells covered by at least one shadow for the given sun. */
export function shadowCells(parsed: ParsedSbLevel, sun: Direction): Cell[] {
  const out: Cell[] = [];
  const mask = parsed.shadows[sun];
  for (let z = 0; z < parsed.height; z++) for (let x = 0; x < parsed.width; x++) if (mask[z * parsed.width + x]) out.push({ x, z });
  return out;
}
