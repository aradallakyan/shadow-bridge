import type { Difficulty } from '../utils/Types';

/** Fields shared by every game's level definition. Games extend this. */
export interface BaseLevelDefinition {
  id: string;
  name: string;
  difficulty: Difficulty;
  grid: string[][];
  tutorial?: { enabled: boolean; message: string };
  /** Verified optimal move count (only set when proven by the solver). */
  optimalMoves?: number;
  /** Designer-approved target when the optimum is not proven. */
  targetMoves?: number;
  /** Verified solution encoded as a sequence of action letters. */
  solution?: string;
}

export interface ValidationIssue {
  levelId: string;
  message: string;
}

export const DIFFICULTIES: readonly Difficulty[] = ['tutorial', 'easy', 'medium', 'hard', 'expert'];

/**
 * Validates structural properties common to all games. Game-specific checks
 * (allowed tokens, start/goal counts) are passed in as options.
 */
export function validateBaseLevels(
  levels: readonly BaseLevelDefinition[],
  options: {
    idPrefix: string;
    isTokenAllowed: (token: string) => boolean;
    requiredSingle: Array<{ token: string; label: string }>;
  },
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  for (const level of levels) {
    const id = level.id ?? '<missing id>';
    const push = (message: string): void => {
      issues.push({ levelId: id, message });
    };
    if (!level.id || !level.id.startsWith(options.idPrefix)) push(`id must start with "${options.idPrefix}"`);
    if (seen.has(id)) push('duplicate id');
    seen.add(id);
    if (!level.name) push('missing name');
    if (!DIFFICULTIES.includes(level.difficulty)) push(`invalid difficulty "${level.difficulty}"`);
    if (!Array.isArray(level.grid) || level.grid.length === 0) {
      push('grid must be a non-empty array');
      continue;
    }
    const width = level.grid[0].length;
    const counts = new Map<string, number>();
    level.grid.forEach((row, z) => {
      if (row.length !== width) push(`row ${z} has width ${row.length}, expected ${width}`);
      row.forEach((token, x) => {
        if (!options.isTokenAllowed(token)) push(`invalid token "${token}" at (${x},${z})`);
        const t = token.charAt(0);
        counts.set(t, (counts.get(t) ?? 0) + 1);
      });
    });
    for (const req of options.requiredSingle) {
      const n = counts.get(req.token) ?? 0;
      if (n !== 1) push(`expected exactly one ${req.label} (${req.token}), found ${n}`);
    }
    if (level.optimalMoves !== undefined && (!Number.isInteger(level.optimalMoves) || level.optimalMoves <= 0)) {
      push('optimalMoves must be a positive integer');
    }
    if (level.optimalMoves === undefined && level.targetMoves === undefined) push('level needs optimalMoves or targetMoves');
  }
  return issues;
}
