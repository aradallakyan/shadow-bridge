import type { BaseLevelDefinition } from '../puzzle/LevelValidator';
import type { GameLogic } from './GameLogic';

export interface PaletteEntry {
  token: string;
  label: string;
  color: string;
}

/**
 * WebGL-free bundle of a game's rules and content used by Node tooling
 * (validator, generator) and the development level editor.
 */
export interface GameToolkit<L extends BaseLevelDefinition = BaseLevelDefinition, S = unknown, A = unknown, E = unknown> {
  id: string;
  title: string;
  idPrefix: string;
  /** Path of the JSON level file relative to the repository root. */
  levelsPath: string;
  levels: L[];
  logic: GameLogic<L, S, A, E>;
  isTokenAllowed(token: string): boolean;
  requiredSingle: Array<{ token: string; label: string }>;
  /** Tile palette for the editor. */
  palette: PaletteEntry[];
  /** Token used for empty cells when resizing in the editor. */
  emptyToken: string;
  /** Human readable action names for solutions (code -> label). */
  actionLabels: Record<string, string>;
  /** Default extra fields for new levels created in the editor. */
  levelDefaults?: Record<string, unknown>;
  /** Optional procedural generation profile (see tools/level-generator). */
  generator?: GeneratorProfile;
}

/**
 * Describes how random boards are produced for a game. The generic generator
 * fills a board with weighted tokens, places one of each required token, and
 * keeps only solvable, sufficiently deep, de-duplicated results.
 */
export interface GeneratorProfile {
  /** Tokens and relative weights used to fill ordinary cells. */
  weights: Array<{ token: string; weight: number }>;
  /** Tokens placed exactly once (e.g. S, G, H). */
  singles: string[];
  /** Optional post-processing hook producing extra level fields (e.g. sun, ghostDelay). */
  decorate?(level: Record<string, unknown>, rng: () => number): void;
  /** Minimum optimal solution length by difficulty. */
  minMoves: Record<'easy' | 'medium' | 'hard', number>;
}
