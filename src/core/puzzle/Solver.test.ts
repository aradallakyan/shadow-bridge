import { describe, expect, it } from 'vitest';
import { solve } from './Solver';

interface S {
  x: number;
}
const problem = (goal: number, maxNodes?: number) => ({
  initial: { x: 0 } as S,
  serialize: (s: S) => String(s.x),
  isGoal: (s: S) => s.x === goal,
  expand: (s: S) => [
    { action: '+1', state: { x: s.x + 1 } },
    { action: '-1', state: { x: s.x - 1 } },
    { action: '+3', state: { x: s.x + 3 } },
  ],
  maxNodes,
});

describe('generic solver', () => {
  it('finds a shortest path with BFS', () => {
    const r = solve(problem(7));
    expect(r.status).toBe('solved');
    expect(r.path.length).toBe(3); // +3 +3 +1
  });
  it('reports budget exhaustion rather than unsolvable', () => {
    const r = solve(problem(10_000, 50));
    expect(r.status).toBe('budget');
  });
  it('proves unsolvable when the space is exhausted', () => {
    const r = solve({
      initial: { x: 0 },
      serialize: (s: S) => String(s.x),
      isGoal: (s: S) => s.x === 5,
      expand: (s: S) => (s.x < 3 ? [{ action: '+1', state: { x: s.x + 1 } }] : []),
    });
    expect(r.status).toBe('unsolvable');
  });
  it('A* with an admissible heuristic returns an optimal path', () => {
    const r = solve({ ...problem(20), heuristic: (s: S) => Math.ceil(Math.abs(20 - s.x) / 3) });
    expect(r.status).toBe('solved');
    expect(r.path.length).toBe(8); // 3+3+3+3+3+3+1+1
  });
});
