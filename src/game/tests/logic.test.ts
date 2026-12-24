import { describe, expect, it } from 'vitest';
import { HistoryManager } from '@/core/puzzle/HistoryManager';
import type { Direction } from '@/core/utils/Types';
import { computeShadowMask, isShadowed, parseSbLevel, shadowCells } from '../logic/parseLevel';
import { rotateSun, shadowBridgeLogic as L, surfaceAt } from '../logic/ShadowBridgeLogic';
import type { SbLevel, SbState } from '../logic/types';

const lvl = (grid: string[][], sun?: Direction, id = 'sb-test'): SbLevel => ({ id, name: 'test', difficulty: 'easy', grid, targetMoves: 1, ...(sun ? { sun } : {}) });
const row = (s: string): string[] => s.trim().split(/\s+/);

function play(level: SbLevel, moves: string): { state: SbState; outcomes: string[] } {
  let state = L.createInitialState(level);
  const outcomes: string[] = [];
  for (const c of moves) {
    const o = L.applyAction(level, state, L.decodeAction(c));
    outcomes.push(o.kind);
    if (o.kind === 'moved') state = o.state;
  }
  return { state, outcomes };
}

describe('shadow projection', () => {
  it('extends away from the sun for exactly the pillar height', () => {
    // 7 wide, 1 high, pillar of height 2 in the middle.
    const pillars = [{ cell: { x: 3, z: 0 }, height: 2 }];
    const east = computeShadowMask(7, 1, pillars, 'east');
    expect(Array.from(east)).toEqual([0, 1, 1, 0, 0, 0, 0]); // sun from the east -> shadow to the west
    const west = computeShadowMask(7, 1, pillars, 'west');
    expect(Array.from(west)).toEqual([0, 0, 0, 0, 1, 1, 0]);
  });

  it('projects north/south along the column', () => {
    const pillars = [{ cell: { x: 0, z: 2 }, height: 1 }];
    expect(Array.from(computeShadowMask(1, 5, pillars, 'north'))).toEqual([0, 0, 0, 1, 0]); // sun from the north -> shadow south
    expect(Array.from(computeShadowMask(1, 5, pillars, 'south'))).toEqual([0, 1, 0, 0, 0]);
  });

  it('is clipped at the board edge', () => {
    const pillars = [{ cell: { x: 1, z: 0 }, height: 9 }];
    const mask = computeShadowMask(3, 1, pillars, 'east');
    expect(Array.from(mask)).toEqual([1, 0, 0]);
    const level = lvl([row('V P9 V'), row('S X G')]);
    expect(isShadowed(parseSbLevel(level), 'east', { x: -1, z: 0 })).toBe(false);
    expect(isShadowed(parseSbLevel(level), 'east', { x: 0, z: 0 })).toBe(true);
    expect(isShadowed(parseSbLevel(level), 'east', { x: 0, z: 1 })).toBe(false);
  });

  it('passes over walls, pillars and floors without being blocked', () => {
    const level = lvl([row('S V W V P1 V P4 G')]);
    const parsed = parseSbLevel(level);
    // Sun from the east: P4 at x=6 shadows x=5,4,3,2 (over the P1 and the wall).
    expect(shadowCells(parsed, 'east').map((c) => c.x).sort()).toEqual([2, 3, 4, 5]);
    expect(surfaceAt(level, 'east', { x: 5, z: 0 })).toBe('shadow');
    expect(surfaceAt(level, 'east', { x: 3, z: 0 })).toBe('shadow');
    expect(surfaceAt(level, 'east', { x: 2, z: 0 })).toBe('wall');
    expect(surfaceAt(level, 'east', { x: 1, z: 0 })).toBe('void');
  });

  it('allows overlapping shadows from several pillars', () => {
    const level = lvl([row('X P1 X'), row('P2 V V'), row('S X G')]);
    const parsed = parseSbLevel(level);
    // Sun from the north: P1 (1,0) shadows (1,1). Sun from the west: P2 (0,1) shadows (1,1),(2,1).
    expect(isShadowed(parsed, 'north', { x: 1, z: 1 })).toBe(true);
    expect(isShadowed(parsed, 'west', { x: 1, z: 1 })).toBe(true);
    expect(isShadowed(parsed, 'west', { x: 2, z: 1 })).toBe(true);
    expect(isShadowed(parsed, 'north', { x: 2, z: 1 })).toBe(false);
  });

  it('defaults the sun to the east and honours the level override', () => {
    const grid = [row('S V G')];
    expect(L.createInitialState(lvl(grid)).sun).toBe('east');
    expect(L.createInitialState(lvl(grid, 'south')).sun).toBe('south');
  });
});

describe('sun rotation', () => {
  it('Q is counter-clockwise, E is clockwise', () => {
    expect(rotateSun('north', 'cw')).toBe('east');
    expect(rotateSun('east', 'cw')).toBe('south');
    expect(rotateSun('south', 'cw')).toBe('west');
    expect(rotateSun('west', 'cw')).toBe('north');
    expect(rotateSun('north', 'ccw')).toBe('west');
    expect(rotateSun('east', 'ccw')).toBe('north');
  });

  it('wraps around after four turns and encodes as Q / E', () => {
    const level = lvl([row('S F G')]);
    expect(play(level, 'EEEE').state.sun).toBe('east');
    expect(play(level, 'QQQQ').state.sun).toBe('east');
    expect(play(level, 'QE').state.sun).toBe('east');
    expect(L.encodeAction('ccw')).toBe('Q');
    expect(L.encodeAction('cw')).toBe('E');
    expect(L.decodeAction('Q')).toBe('ccw');
    expect(L.decodeAction('E')).toBe('cw');
    expect(() => L.decodeAction('Z')).toThrow();
  });

  it('each rotation counts as a move and changes the serialized state', () => {
    const level = lvl([row('S F G')]);
    const s0 = L.createInitialState(level);
    const o = L.applyAction(level, s0, 'cw');
    expect(o.kind).toBe('moved');
    if (o.kind === 'moved') {
      expect(o.state.pos).toEqual(s0.pos);
      expect(L.serialize(o.state)).not.toBe(L.serialize(s0));
      expect(o.events[0]).toEqual({ type: 'rotate', from: 'east', to: 'south', rotation: 'cw' });
    }
  });

  it('rotating the sun swings the shadow to the other side', () => {
    const level = lvl([row('V P2 V V'), row('S X X G')], 'east');
    const parsed = parseSbLevel(level);
    expect(isShadowed(parsed, 'east', { x: 0, z: 0 })).toBe(true);
    expect(isShadowed(parsed, 'east', { x: 2, z: 0 })).toBe(false);
    expect(isShadowed(parsed, 'west', { x: 0, z: 0 })).toBe(false);
    expect(isShadowed(parsed, 'west', { x: 2, z: 0 })).toBe(true);
    expect(isShadowed(parsed, 'west', { x: 3, z: 0 })).toBe(true);
  });
});

describe('movement', () => {
  it('walks across a shadowed void and wins on the goal', () => {
    const level = lvl([row('X X P1 X X'), row('S F V F G')], 'north');
    const { state, outcomes } = play(level, 'RRRR');
    expect(outcomes).toEqual(['moved', 'moved', 'moved', 'moved']);
    expect(L.isVictory(level, state)).toBe(true);
  });

  it('falls into an unshadowed void', () => {
    const level = lvl([row('X X P1 X X'), row('S F V F G')], 'east');
    const { outcomes } = play(level, 'RR');
    expect(outcomes).toEqual(['moved', 'failed']);
    const o = L.applyAction(level, play(level, 'R').state, 'east');
    expect(o.kind).toBe('failed');
    if (o.kind === 'failed') expect(o.events[0]).toMatchObject({ type: 'fall', dir: 'east' });
  });

  it('falls when leaving the board or stepping on X, even if a shadow would land there', () => {
    const level = lvl([row('S X G'), row('X P3 X')], 'south');
    // Sun from the south: P3 shadows (1,0) which is X -> still deadly.
    expect(isShadowed(parseSbLevel(level), 'south', { x: 1, z: 0 })).toBe(true);
    expect(surfaceAt(level, 'south', { x: 1, z: 0 })).toBe('outside');
    const s0 = L.createInitialState(level);
    expect(L.applyAction(level, s0, 'east').kind).toBe('failed');
    expect(L.applyAction(level, s0, 'west').kind).toBe('failed');
    expect(L.applyAction(level, s0, 'north').kind).toBe('failed');
  });

  it('blocks moves into walls and pillars without consuming a turn', () => {
    const level = lvl([row('S W G'), row('F P2 F')]);
    const s0 = L.createInitialState(level);
    expect(L.applyAction(level, s0, 'east')).toMatchObject({ kind: 'blocked', reason: 'wall' });
    const below = play(level, 'D').state;
    expect(L.applyAction(level, below, 'east')).toMatchObject({ kind: 'blocked', reason: 'pillar' });
    expect(L.serialize(below)).toBe('0,1|E');
  });

  it('solves a route that needs a mid-route rotation', () => {
    // Sun must be turned north before the void can be crossed.
    const level = lvl([row('X X P1 P1 X'), row('S F V V G')]);
    expect(play(level, 'RRRRR').outcomes[1]).toBe('failed');
    const { state, outcomes } = play(level, 'RQRRR');
    expect(outcomes.every((o) => o === 'moved')).toBe(true);
    expect(L.isVictory(level, state)).toBe(true);
  });
});

describe('disappearing support', () => {
  const level = lvl([row('X P1 X X'), row('S V F G')], 'north');

  it('rotating the sun while standing on a shadow that vanishes is fatal', () => {
    const onShadow = play(level, 'R').state;
    expect(surfaceAt(level, onShadow.sun, onShadow.pos)).toBe('shadow');
    const o = L.applyAction(level, onShadow, 'cw');
    expect(o.kind).toBe('failed');
    if (o.kind === 'failed') {
      expect(o.reason).toBe('collapse');
      expect(o.events.map((e) => e.type)).toEqual(['rotate', 'collapse']);
    }
    expect(L.applyAction(level, onShadow, 'ccw').kind).toBe('failed');
  });

  it('rotating on solid floor is always safe', () => {
    const onFloor = play(level, 'RR').state;
    expect(L.applyAction(level, onFloor, 'cw').kind).toBe('moved');
    expect(L.applyAction(level, onFloor, 'ccw').kind).toBe('moved');
  });

  it('rotating on an overlap that stays shadowed is safe', () => {
    // (1,1) is shadowed by P1 (1,0) under a north sun and by P2 (3,1) under an east sun.
    const overlap = lvl([row('X P1 X X'), row('S V F P2'), row('X G X X')], 'north');
    const onOverlap = play(overlap, 'R').state;
    const toEast = L.applyAction(overlap, onOverlap, 'cw');
    expect(toEast.kind).toBe('moved');
    const toWest = L.applyAction(overlap, onOverlap, 'ccw');
    expect(toWest.kind).toBe('failed');
  });
});

describe('solver support', () => {
  it('exposes the six actions and an admissible heuristic', () => {
    const level = lvl([row('S F F G')]);
    const s0 = L.createInitialState(level);
    expect(L.availableActions(level, s0)).toEqual(['north', 'east', 'south', 'west', 'ccw', 'cw']);
    expect(L.heuristic!(level, s0)).toBe(3);
    // Heuristic never exceeds the true cost: three moves right.
    expect(play(level, 'RRR').outcomes).toEqual(['moved', 'moved', 'moved']);
  });
});

describe('undo and restart', () => {
  it('undo restores position and sun direction through HistoryManager', () => {
    const level = lvl([row('X X P1 P1 X'), row('S F V V G')]);
    const history = new HistoryManager(L.createInitialState(level));
    for (const c of 'RQRR') {
      const o = L.applyAction(level, history.current, L.decodeAction(c));
      if (o.kind === 'moved') history.push(o.state);
    }
    expect(history.current.pos).toEqual({ x: 3, z: 1 });
    expect(history.current.sun).toBe('north');
    history.undo();
    history.undo();
    expect(L.serialize(history.current)).toBe(L.serialize(play(level, 'RQ').state));
    expect(history.current.sun).toBe('north');
    history.undo();
    expect(history.current.sun).toBe('east');
    expect(history.current.pos).toEqual({ x: 1, z: 1 });
    while (history.undo());
    expect(L.serialize(history.current)).toBe(L.serialize(L.createInitialState(level)));
  });

  it('restart yields the initial state', () => {
    const level = lvl([row('S F G')], 'south');
    const h = new HistoryManager(play(level, 'RE').state);
    expect(h.current.sun).toBe('west');
    h.reset(L.createInitialState(level));
    expect(h.current.sun).toBe('south');
    expect(h.current.pos).toEqual({ x: 0, z: 0 });
    expect(h.canUndo).toBe(false);
  });
});
