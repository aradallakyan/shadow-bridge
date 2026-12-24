import type { BaseLevelDefinition } from '../puzzle/LevelValidator';
import { solve, type SolveResult } from '../puzzle/Solver';
import type { ActionOutcome } from './Rules';

/**
 * Pure, WebGL-free description of a game's rules. The playable game, the
 * solver, the level validator, the generator and the editor all consume
 * this single object, so rules are never duplicated.
 */
export interface GameLogic<L extends BaseLevelDefinition, S, A, E> {
  createInitialState(level: L): S;
  applyAction(level: L, state: S, action: A): ActionOutcome<S, E>;
  isVictory(level: L, state: S): boolean;
  /** Canonical serialization of everything that influences future behaviour. */
  serialize(state: S): string;
  /** All actions worth exploring from a state (used by the solver). */
  availableActions(level: L, state: S): A[];
  encodeAction(action: A): string;
  decodeAction(code: string): A;
  /** Optional admissible heuristic for A*. */
  heuristic?(level: L, state: S): number;
}

export interface ReplayResult<S> {
  ok: boolean;
  state: S;
  moves: number;
  error?: string;
}

/** Replays an encoded solution with the real rules. */
export function replaySolution<L extends BaseLevelDefinition, S, A, E>(
  logic: GameLogic<L, S, A, E>,
  level: L,
  solution: string,
): ReplayResult<S> {
  let state = logic.createInitialState(level);
  const codes = tokenizeSolution(solution);
  let moves = 0;
  for (const code of codes) {
    const action = logic.decodeAction(code);
    const outcome = logic.applyAction(level, state, action);
    if (outcome.kind !== 'moved') return { ok: false, state, moves, error: `action ${moves + 1} (${code}) was ${outcome.kind}` };
    state = outcome.state;
    moves++;
  }
  if (!logic.isVictory(level, state)) return { ok: false, state, moves, error: 'solution does not reach the goal' };
  return { ok: true, state, moves };
}

/** Solutions are sequences of action codes; multi-character codes are separated by spaces. */
export function tokenizeSolution(solution: string): string[] {
  const trimmed = solution.trim();
  if (!trimmed) return [];
  if (trimmed.includes(' ')) return trimmed.split(/\s+/);
  return trimmed.split('');
}

export function encodeSolution<A>(actions: A[], encode: (a: A) => string): string {
  const codes = actions.map(encode);
  return codes.some((c) => c.length > 1) ? codes.join(' ') : codes.join('');
}

export interface SolveOptions {
  maxNodes?: number;
  maxDepth?: number;
}

/** Solves a level from an arbitrary state using the shared BFS/A* engine. */
export function solveLevel<L extends BaseLevelDefinition, S, A, E>(
  logic: GameLogic<L, S, A, E>,
  level: L,
  from: S = logic.createInitialState(level),
  options: SolveOptions = {},
): SolveResult<A> {
  return solve<S, A>({
    initial: from,
    serialize: (s) => logic.serialize(s),
    isGoal: (s) => logic.isVictory(level, s),
    expand: (s) => {
      const out: Array<{ action: A; state: S }> = [];
      for (const action of logic.availableActions(level, s)) {
        const o = logic.applyAction(level, s, action);
        if (o.kind === 'moved') out.push({ action, state: o.state });
      }
      return out;
    },
    heuristic: logic.heuristic ? (s) => logic.heuristic!(level, s) : undefined,
    maxNodes: options.maxNodes ?? 300_000,
    maxDepth: options.maxDepth ?? 120,
  });
}

/** Worker protocol shared by every game's solver worker. */
export interface SolverRequest<L> {
  id: number;
  level: L;
  /** Encoded actions already applied to reach the current state. */
  applied: string;
  maxNodes?: number;
}

export interface SolverResponse {
  id: number;
  status: 'solved' | 'unsolvable' | 'budget' | 'error';
  solution: string;
  expanded: number;
  durationMs: number;
}

export function handleSolverRequest<L extends BaseLevelDefinition, S, A, E>(logic: GameLogic<L, S, A, E>, req: SolverRequest<L>): SolverResponse {
  try {
    let state = logic.createInitialState(req.level);
    for (const code of tokenizeSolution(req.applied)) {
      const o = logic.applyAction(req.level, state, logic.decodeAction(code));
      if (o.kind === 'moved') state = o.state;
    }
    const res = solveLevel(logic, req.level, state, { maxNodes: req.maxNodes ?? 250_000 });
    return {
      id: req.id,
      status: res.status,
      solution: encodeSolution(res.path, logic.encodeAction),
      expanded: res.stats.expanded,
      durationMs: res.stats.durationMs,
    };
  } catch (err) {
    console.error(err);
    return { id: req.id, status: 'error', solution: '', expanded: 0, durationMs: 0 };
  }
}
