/**
 * Undo history of immutable state snapshots. States must be treated as
 * immutable values; the manager never mutates them.
 */
export class HistoryManager<S> {
  private stack: S[] = [];

  constructor(initial: S, private readonly limit = 500) {
    this.stack.push(initial);
  }

  get current(): S {
    return this.stack[this.stack.length - 1];
  }

  get length(): number {
    return this.stack.length;
  }

  get canUndo(): boolean {
    return this.stack.length > 1;
  }

  push(state: S): void {
    this.stack.push(state);
    if (this.stack.length > this.limit) this.stack.splice(1, this.stack.length - this.limit);
  }

  undo(): S | null {
    if (!this.canUndo) return null;
    this.stack.pop();
    return this.current;
  }

  reset(initial: S): void {
    this.stack = [initial];
  }
}
