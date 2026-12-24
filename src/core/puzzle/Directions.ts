import type { Cell, Direction } from '../utils/Types';

export const DIRECTIONS: readonly Direction[] = ['north', 'east', 'south', 'west'];

/** Grid delta for each direction. North is -z (away from the camera / up the screen). */
export const DIRECTION_DELTA: Record<Direction, Cell> = {
  north: { x: 0, z: -1 },
  south: { x: 0, z: 1 },
  east: { x: 1, z: 0 },
  west: { x: -1, z: 0 },
};

export const OPPOSITE: Record<Direction, Direction> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
};

export function rotateClockwise(dir: Direction, steps = 1): Direction {
  const i = DIRECTIONS.indexOf(dir);
  return DIRECTIONS[(((i + steps) % 4) + 4) % 4];
}

export function step(cell: Cell, dir: Direction, distance = 1): Cell {
  const d = DIRECTION_DELTA[dir];
  return { x: cell.x + d.x * distance, z: cell.z + d.z * distance };
}

export function directionFromDelta(dx: number, dz: number): Direction | null {
  if (dx === 0 && dz === -1) return 'north';
  if (dx === 0 && dz === 1) return 'south';
  if (dx === 1 && dz === 0) return 'east';
  if (dx === -1 && dz === 0) return 'west';
  return null;
}

export function isDirection(value: unknown): value is Direction {
  return typeof value === 'string' && (DIRECTIONS as readonly string[]).includes(value);
}

/** Single-letter encodings used by stored solutions. */
export const DIRECTION_LETTER: Record<Direction, string> = { north: 'U', south: 'D', east: 'R', west: 'L' };
export const LETTER_DIRECTION: Record<string, Direction> = { U: 'north', D: 'south', R: 'east', L: 'west' };
