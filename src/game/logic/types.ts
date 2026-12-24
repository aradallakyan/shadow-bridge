import type { BaseLevelDefinition } from '@/core/puzzle/LevelValidator';
import type { Cell, Direction } from '@/core/utils/Types';

/**
 * Grid tokens:
 *  S start (solid)   F floor (solid)   V void (walkable only while shadowed)
 *  G goal (solid)    W wall (blocks, casts no shadow)
 *  P<n> pillar of height n (blocks, shadows n cells away from the sun)
 *  X outside the board (never walkable)
 */
export type SbToken = 'S' | 'F' | 'V' | 'G' | 'W' | 'P' | 'X';
export const SB_TOKENS: readonly SbToken[] = ['S', 'F', 'V', 'G', 'W', 'P', 'X'];

export interface SbLevel extends BaseLevelDefinition {
  /** Direction the sunlight comes FROM. Shadows extend the opposite way. Default: 'east'. */
  sun?: Direction;
}

/** 'ccw' = Q (counter-clockwise), 'cw' = E (clockwise). */
export type SbRotation = 'ccw' | 'cw';
export type SbAction = Direction | SbRotation;

/** Immutable logical state: where the cube stands and where the light comes from. */
export interface SbState {
  pos: Cell;
  sun: Direction;
}

export type SbEvent =
  | { type: 'roll'; from: Cell; to: Cell; dir: Direction }
  | { type: 'fall'; from: Cell; to: Cell; dir: Direction }
  | { type: 'rotate'; from: Direction; to: Direction; rotation: SbRotation }
  /** The shadow under the player vanished after a rotation; the player falls in place. */
  | { type: 'collapse'; cell: Cell }
  | { type: 'goal'; cell: Cell };
