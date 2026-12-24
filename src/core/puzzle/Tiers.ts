import type { Difficulty } from '../utils/Types';

/** The three groups the player picks from. Tutorials open the easy group; expert closes the hard one. */
export type Tier = 'easy' | 'medium' | 'hard';
export const TIERS: readonly Tier[] = ['easy', 'medium', 'hard'];
export const TIER_LABEL: Record<Tier, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function tierOf(difficulty: Difficulty): Tier {
  if (difficulty === 'medium') return 'medium';
  if (difficulty === 'hard' || difficulty === 'expert') return 'hard';
  return 'easy';
}

/** Ids of the first level of every tier: these are playable from the start. */
export function tierEntryIds(levels: ReadonlyArray<{ id: string; difficulty: Difficulty }>): string[] {
  const out: string[] = [];
  const seen = new Set<Tier>();
  for (const l of levels) {
    const t = tierOf(l.difficulty);
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(l.id);
  }
  return out;
}
