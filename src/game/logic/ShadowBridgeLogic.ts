import type { GameLogic } from '@/core/game/GameLogic';
import { blocked, failed, moved, type ActionOutcome } from '@/core/game/Rules';
import { DIRECTION_LETTER, LETTER_DIRECTION, rotateClockwise, step } from '@/core/puzzle/Directions';
import { manhattan } from '@/core/puzzle/GridPosition';
import type { Cell, Direction } from '@/core/utils/Types';
import { isShadowed, parseSbLevel } from './parseLevel';
import type { SbAction, SbEvent, SbLevel, SbRotation, SbState } from './types';

/** Effective surface of a cell under a given sun direction. */
export type SbSurface = 'floor' | 'goal' | 'shadow' | 'void' | 'wall' | 'pillar' | 'outside';

export const ROTATION_CODE: Record<SbRotation, string> = { ccw: 'Q', cw: 'E' };
const CODE_ROTATION: Record<string, SbRotation> = { Q: 'ccw', E: 'cw' };
export const SUN_LETTER: Record<Direction, string> = { north: 'N', east: 'E', south: 'S', west: 'W' };

export function isRotation(action: SbAction): action is SbRotation {
  return action === 'ccw' || action === 'cw';
}

/** Q turns the sun counter-clockwise (E -> N -> W -> S), E clockwise (N -> E -> S -> W). */
export function rotateSun(sun: Direction, rotation: SbRotation): Direction {
  return rotateClockwise(sun, rotation === 'cw' ? 1 : -1);
}

export function surfaceAt(level: SbLevel, sun: Direction, cell: Cell): SbSurface {
  const parsed = parseSbLevel(level);
  const info = parsed.grid.get(cell);
  if (!info) return 'outside';
  switch (info.type) {
    case 'S':
    case 'F':
      return 'floor';
    case 'G':
      return 'goal';
    case 'W':
      return 'wall';
    case 'P':
      return 'pillar';
    case 'V':
      return isShadowed(parsed, sun, cell) ? 'shadow' : 'void';
    default:
      return 'outside';
  }
}

/** True when a cube may stand on the surface. */
export function isSolid(surface: SbSurface): boolean {
  return surface === 'floor' || surface === 'goal' || surface === 'shadow';
}

export const shadowBridgeLogic: GameLogic<SbLevel, SbState, SbAction, SbEvent> = {
  createInitialState(level) {
    const parsed = parseSbLevel(level);
    return { pos: parsed.start, sun: parsed.initialSun };
  },

  applyAction(level, state, action): ActionOutcome<SbState, SbEvent> {
    if (isRotation(action)) {
      const next = rotateSun(state.sun, action);
      const events: SbEvent[] = [{ type: 'rotate', from: state.sun, to: next, rotation: action }];
      const here = surfaceAt(level, next, state.pos);
      if (!isSolid(here)) return failed([...events, { type: 'collapse', cell: state.pos }], 'collapse');
      return moved({ pos: state.pos, sun: next }, events);
    }

    const from = state.pos;
    const to = step(from, action);
    const target = surfaceAt(level, state.sun, to);
    if (target === 'wall' || target === 'pillar') return blocked(target);
    if (!isSolid(target)) return failed([{ type: 'fall', from, to, dir: action }], target);
    const events: SbEvent[] = [{ type: 'roll', from, to, dir: action }];
    if (target === 'goal') events.push({ type: 'goal', cell: to });
    return moved({ pos: to, sun: state.sun }, events);
  },

  isVictory(level, state) {
    const g = parseSbLevel(level).goal;
    return state.pos.x === g.x && state.pos.z === g.z;
  },

  serialize(state) {
    return `${state.pos.x},${state.pos.z}|${SUN_LETTER[state.sun]}`;
  },

  availableActions() {
    return ['north', 'east', 'south', 'west', 'ccw', 'cw'];
  },

  encodeAction: (a) => (isRotation(a) ? ROTATION_CODE[a] : DIRECTION_LETTER[a]),
  decodeAction: (c) => {
    const r = CODE_ROTATION[c];
    if (r) return r;
    const d = LETTER_DIRECTION[c];
    if (!d) throw new Error(`Unknown Shadow Bridge action "${c}"`);
    return d;
  },

  /** Rotations move nothing, so the manhattan distance never overestimates. */
  heuristic(level, state) {
    return manhattan(state.pos, parseSbLevel(level).goal);
  },
};
