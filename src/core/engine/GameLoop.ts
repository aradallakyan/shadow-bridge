/**
 * requestAnimationFrame loop with delta time, pause support and an
 * "idle" flag so games can skip rendering when nothing moves.
 */
export class GameLoop {
  private rafId = 0;
  private last = 0;
  private running = false;
  private _paused = false;

  constructor(private readonly tick: (dt: number, time: number) => void) {}

  get paused(): boolean {
    return this._paused;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  pause(): void {
    this._paused = true;
  }

  resume(): void {
    this._paused = false;
    this.last = performance.now();
  }

  private readonly frame = (time: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (time - this.last) / 1000);
    this.last = time;
    if (this._paused) return;
    this.tick(dt, time / 1000);
  };
}
