import { EventEmitter } from '../utils/EventEmitter';
import type { Direction } from '../utils/Types';

export interface TouchEvents {
  swipe: Direction;
  tap: { x: number; y: number };
  [key: string]: unknown;
}

/**
 * Pointer based swipe / tap detection on the game board element.
 * Scrolling is prevented only while interacting with the board, never in menus.
 */
export class TouchManager extends EventEmitter<TouchEvents> {
  enabled = true;
  private start: { x: number; y: number; t: number; id: number } | null = null;
  private readonly threshold: number;

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.enabled || !e.isPrimary) return;
    this.start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (!this.start || e.pointerId !== this.start.id) return;
    const dx = e.clientX - this.start.x;
    const dy = e.clientY - this.start.y;
    if (Math.abs(dx) < this.threshold && Math.abs(dy) < this.threshold) return;
    const dir: Direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : dy > 0 ? 'south' : 'north';
    this.start = null;
    this.emit('swipe', dir);
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (!this.start || e.pointerId !== this.start.id) return;
    const dx = e.clientX - this.start.x;
    const dy = e.clientY - this.start.y;
    const dt = performance.now() - this.start.t;
    this.start = null;
    if (Math.hypot(dx, dy) < 12 && dt < 400) this.emit('tap', { x: e.clientX, y: e.clientY });
  };

  private readonly onCancel = (): void => {
    this.start = null;
  };

  private readonly preventTouchScroll = (e: TouchEvent): void => {
    if (this.enabled && e.cancelable) e.preventDefault();
  };

  constructor(
    private readonly element: HTMLElement,
    threshold = 24,
  ) {
    super();
    this.threshold = threshold;
    element.style.touchAction = 'none';
    element.addEventListener('pointerdown', this.onDown);
    element.addEventListener('pointermove', this.onMove);
    element.addEventListener('pointerup', this.onUp);
    element.addEventListener('pointercancel', this.onCancel);
    element.addEventListener('touchmove', this.preventTouchScroll, { passive: false });
  }

  dispose(): void {
    this.element.removeEventListener('pointerdown', this.onDown);
    this.element.removeEventListener('pointermove', this.onMove);
    this.element.removeEventListener('pointerup', this.onUp);
    this.element.removeEventListener('pointercancel', this.onCancel);
    this.element.removeEventListener('touchmove', this.preventTouchScroll);
    this.element.style.touchAction = '';
    this.removeAll();
  }
}
