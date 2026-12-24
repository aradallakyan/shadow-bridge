/**
 * Common result type for a game's pure `applyAction` function.
 *  - moved:   state advanced, `events` describe what happened for the view.
 *  - blocked: nothing happened (wall, invalid), no turn consumed.
 *  - failed:  the move is fatal (fall). The shell animates then restores.
 */
export type ActionOutcome<S, E> =
  | { kind: 'moved'; state: S; events: E[] }
  | { kind: 'blocked'; reason?: string }
  | { kind: 'failed'; events: E[]; reason?: string };

export function moved<S, E>(state: S, events: E[] = []): ActionOutcome<S, E> {
  return { kind: 'moved', state, events };
}
export function blocked<S, E>(reason?: string): ActionOutcome<S, E> {
  return { kind: 'blocked', reason };
}
export function failed<S, E>(events: E[] = [], reason?: string): ActionOutcome<S, E> {
  return { kind: 'failed', events, reason };
}

/** Star rating per spec: 3 within optimum, 2 within 150%, 1 otherwise. */
export function computeStars(moves: number, target: number): 1 | 2 | 3 {
  if (moves <= target) return 3;
  if (moves <= Math.ceil(target * 1.5)) return 2;
  return 1;
}
