/**
 * Generic breadth-first solver shared by every game.
 *
 * Games supply pure functions over their own immutable state; the solver never
 * re-implements rules. Search is bounded by node and depth budgets and the
 * result distinguishes "solved", "unsolvable" (search space exhausted) and
 * "budget" (budget exceeded - NOT a proof of unsolvability).
 */
export type SolveStatus = 'solved' | 'unsolvable' | 'budget';

export interface SolverProblem<S, A> {
  initial: S;
  /** Canonical, collision-free serialization of all state that affects future behaviour. */
  serialize(state: S): string;
  isGoal(state: S): boolean;
  /** Successor states. Terminal failure states (e.g. falling) should not be returned. */
  expand(state: S): Array<{ action: A; state: S }>;
  /** Optional admissible heuristic; when provided the search becomes A*. */
  heuristic?(state: S): number;
  maxNodes?: number;
  maxDepth?: number;
}

export interface SolverStats {
  expanded: number;
  visited: number;
  maxDepthReached: number;
  durationMs: number;
}

export interface SolveResult<A> {
  status: SolveStatus;
  /** Actions from the initial state to a goal state (only when solved). */
  path: A[];
  stats: SolverStats;
}

interface Node<S, A> {
  state: S;
  depth: number;
  parent: Node<S, A> | null;
  action: A | null;
  f: number;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function solve<S, A>(problem: SolverProblem<S, A>): SolveResult<A> {
  const maxNodes = problem.maxNodes ?? 200_000;
  const maxDepth = problem.maxDepth ?? 200;
  const start = now();
  const h = problem.heuristic;

  const root: Node<S, A> = { state: problem.initial, depth: 0, parent: null, action: null, f: h ? h(problem.initial) : 0 };
  const visited = new Map<string, number>();
  visited.set(problem.serialize(root.state), 0);

  // BFS uses a plain FIFO; A* uses a binary heap ordered by f = g + h.
  const queue = new MinQueue<Node<S, A>>(Boolean(h));
  queue.push(root, root.f);

  let expanded = 0;
  let maxDepthReached = 0;
  let budgetHit = false;

  while (queue.size > 0) {
    const node = queue.pop()!;
    if (problem.isGoal(node.state)) {
      return { status: 'solved', path: reconstruct(node), stats: stats(expanded, visited.size, maxDepthReached, start) };
    }
    if (expanded >= maxNodes) {
      budgetHit = true;
      break;
    }
    expanded++;
    if (node.depth >= maxDepth) {
      budgetHit = true;
      continue;
    }
    for (const { action, state } of problem.expand(node.state)) {
      const key = problem.serialize(state);
      const depth = node.depth + 1;
      const prev = visited.get(key);
      if (prev !== undefined && prev <= depth) continue;
      visited.set(key, depth);
      if (depth > maxDepthReached) maxDepthReached = depth;
      const child: Node<S, A> = { state, depth, parent: node, action, f: depth + (h ? h(state) : 0) };
      queue.push(child, child.f);
    }
  }

  return { status: budgetHit ? 'budget' : 'unsolvable', path: [], stats: stats(expanded, visited.size, maxDepthReached, start) };
}

function stats(expanded: number, visited: number, maxDepthReached: number, start: number): SolverStats {
  return { expanded, visited, maxDepthReached, durationMs: Math.round((now() - start) * 10) / 10 };
}

function reconstruct<S, A>(node: Node<S, A>): A[] {
  const path: A[] = [];
  let n: Node<S, A> | null = node;
  while (n && n.action !== null) {
    path.push(n.action);
    n = n.parent;
  }
  return path.reverse();
}

/** FIFO queue or binary min-heap depending on mode. */
class MinQueue<T> {
  private items: Array<{ item: T; p: number }> = [];
  private head = 0;
  constructor(private readonly heap: boolean) {}

  get size(): number {
    return this.items.length - this.head;
  }

  push(item: T, p: number): void {
    if (!this.heap) {
      this.items.push({ item, p });
      return;
    }
    this.items.push({ item, p });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].p <= this.items[i].p) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }

  pop(): T | undefined {
    if (!this.heap) {
      if (this.head >= this.items.length) return undefined;
      const v = this.items[this.head++].item;
      if (this.head > 4096 && this.head * 2 > this.items.length) {
        this.items = this.items.slice(this.head);
        this.head = 0;
      }
      return v;
    }
    if (this.items.length === 0) return undefined;
    const top = this.items[0].item;
    const last = this.items.pop()!;
    if (this.items.length) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.items.length && this.items[l].p < this.items[m].p) m = l;
        if (r < this.items.length && this.items[r].p < this.items[m].p) m = r;
        if (m === i) break;
        [this.items[m], this.items[i]] = [this.items[i], this.items[m]];
        i = m;
      }
    }
    return top;
  }
}
