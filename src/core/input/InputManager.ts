import { EventEmitter } from '../utils/EventEmitter';
import type { Direction } from '../utils/Types';
import { KeyboardManager, type KeyAction } from './KeyboardManager';
import { TouchManager } from './TouchManager';

export interface InputEvents {
  move: Direction;
  action: KeyAction;
  tap: { x: number; y: number };
  [key: string]: unknown;
}

/**
 * Unifies keyboard, swipe and on-screen controls into logical commands.
 *
 * Only one logical move is dispatched at a time. While the game is busy
 * (animating) at most `bufferSize` moves are buffered so input feels
 * responsive without allowing accidental double moves.
 */
export class InputManager extends EventEmitter<InputEvents> {
  private keyboard: KeyboardManager;
  private touch: TouchManager;
  private buffer: Direction[] = [];
  private busy = false;
  private _enabled = true;

  constructor(
    boardElement: HTMLElement,
    private readonly bufferSize = 1,
  ) {
    super();
    this.keyboard = new KeyboardManager(window);
    this.touch = new TouchManager(boardElement);
    this.keyboard.on('move', (d) => this.queueMove(d));
    this.keyboard.on('action', (a) => this.emit('action', a));
    this.touch.on('swipe', (d) => this.queueMove(d));
    this.touch.on('tap', (p) => this.emit('tap', p));
  }

  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(v: boolean) {
    this._enabled = v;
    this.keyboard.enabled = v;
    this.touch.enabled = v;
    if (!v) this.buffer = [];
  }

  /** Called by on-screen d-pad buttons. */
  pressDirection(dir: Direction): void {
    this.queueMove(dir);
  }

  pressAction(action: KeyAction): void {
    if (this._enabled) this.emit('action', action);
  }

  /** Game reports it is animating; moves are buffered until `setBusy(false)`. */
  setBusy(busy: boolean): void {
    this.busy = busy;
    if (!busy) this.flush();
  }

  clearBuffer(): void {
    this.buffer = [];
  }

  dispose(): void {
    this.keyboard.dispose();
    this.touch.dispose();
    this.removeAll();
  }

  private queueMove(dir: Direction): void {
    if (!this._enabled) return;
    if (this.busy) {
      if (this.buffer.length < this.bufferSize) this.buffer.push(dir);
      return;
    }
    this.busy = true; // the game must call setBusy(false) when the move resolves
    this.emit('move', dir);
  }

  private flush(): void {
    if (this.busy) return;
    const next = this.buffer.shift();
    if (next) {
      this.busy = true;
      this.emit('move', next);
    }
  }
}
