import { describe, expect, it } from 'vitest';
import { Grid, parseToken } from './Grid';
import { directionFromDelta, OPPOSITE, rotateClockwise, step } from './Directions';
import { validateBaseLevels } from './LevelValidator';

describe('Grid and directions', () => {
  it('indexes cells as grid[z][x] and reports bounds', () => {
    const g = new Grid([
      ['S', 'F'],
      ['V', 'G'],
    ]);
    expect(g.width).toBe(2);
    expect(g.height).toBe(2);
    expect(g.get({ x: 1, z: 0 })).toBe('F');
    expect(g.get({ x: 0, z: 1 })).toBe('V');
    expect(g.get({ x: 2, z: 0 })).toBeUndefined();
    expect(g.find((v) => v === 'G')).toEqual({ x: 1, z: 1 });
  });
  it('parses multi-character tokens', () => {
    expect(parseToken('P3')).toEqual({ type: 'P', arg: 3 });
    expect(parseToken('D')).toEqual({ type: 'D', arg: null });
  });
  it('steps and rotates directions consistently', () => {
    expect(step({ x: 0, z: 0 }, 'north')).toEqual({ x: 0, z: -1 });
    expect(step({ x: 0, z: 0 }, 'east')).toEqual({ x: 1, z: 0 });
    expect(rotateClockwise('north')).toBe('east');
    expect(rotateClockwise('north', -1)).toBe('west');
    expect(OPPOSITE.east).toBe('west');
    expect(directionFromDelta(0, 1)).toBe('south');
  });
});

describe('LevelValidator', () => {
  it('flags duplicate ids, bad tokens, ragged rows and missing singles', () => {
    const issues = validateBaseLevels(
      [
        { id: 'x-1', name: 'a', difficulty: 'easy', grid: [['S', 'G']], optimalMoves: 1 },
        { id: 'x-1', name: 'b', difficulty: 'easy', grid: [['S', 'Q'], ['F']], targetMoves: 2 },
      ],
      { idPrefix: 'x-', isTokenAllowed: (t) => /^[SGF]$/.test(t), requiredSingle: [{ token: 'S', label: 'start' }, { token: 'G', label: 'goal' }] },
    );
    const messages = issues.map((i) => i.message);
    expect(messages.some((m) => m.includes('duplicate id'))).toBe(true);
    expect(messages.some((m) => m.includes('invalid token "Q"'))).toBe(true);
    expect(messages.some((m) => m.includes('width'))).toBe(true);
    expect(messages.some((m) => m.includes('exactly one goal'))).toBe(true);
  });
});
