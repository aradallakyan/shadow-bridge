import { describe, expect, it } from 'vitest';
import { replaySolution, tokenizeSolution } from '@/core/game/GameLogic';
import { validateBaseLevels } from '@/core/puzzle/LevelValidator';
import { isDirection } from '@/core/puzzle/Directions';
import { solveShadowBridge } from '../solver';
import { shadowBridgeToolkit as kit } from '../toolkit';

describe('Shadow Bridge shipped levels', () => {
  it('has a large pack in three tiers with unique ids and valid schema', () => {
    expect(kit.levels.length).toBeGreaterThanOrEqual(150);
    for (const tier of ['easy', 'medium', 'hard']) expect(kit.levels.filter((l) => l.difficulty === tier).length, tier).toBeGreaterThanOrEqual(40);
    const issues = validateBaseLevels(kit.levels, kit);
    expect(issues).toEqual([]);
  });

  it('uses only valid sun directions and ascending difficulty tiers', () => {
    const order = ['tutorial', 'easy', 'medium', 'hard', 'expert'];
    let last = 0;
    for (const level of kit.levels) {
      if (level.sun !== undefined) expect(isDirection(level.sun), level.id).toBe(true);
      const tier = order.indexOf(level.difficulty);
      expect(tier, `${level.id} difficulty order`).toBeGreaterThanOrEqual(last);
      last = tier;
    }
    expect(kit.levels[0].tutorial?.enabled).toBe(true);
  });

  it('every level has a stored solution that replays to victory with the real rules', () => {
    for (const level of kit.levels) {
      expect(level.solution, `${level.id} has no solution`).toBeTruthy();
      const r = replaySolution(kit.logic, level, level.solution!);
      expect(r.ok, `${level.id}: ${r.error ?? ''}`).toBe(true);
      expect(r.moves).toBe(level.optimalMoves ?? level.targetMoves);
    }
  });

  it('the first level is solved by walking right across the shadow', () => {
    const r = replaySolution(kit.logic, kit.levels[0], 'RRRR');
    expect(r.ok).toBe(true);
  });

  it('every level beyond the first requires at least one sun rotation', () => {
    for (const level of kit.levels.slice(1)) {
      const codes = tokenizeSolution(level.solution!);
      expect(codes.some((c) => c === 'Q' || c === 'E'), `${level.id} should need a rotation`).toBe(true);
    }
  });

  it('solver agrees with the stored optimal move counts', () => {
    for (const level of kit.levels) {
      if (level.optimalMoves === undefined) continue;
      const res = solveShadowBridge(level, undefined, { maxNodes: 400_000 });
      expect(res.status, level.id).toBe('solved');
      expect(res.path.length, level.id).toBe(level.optimalMoves);
    }
  });
});
