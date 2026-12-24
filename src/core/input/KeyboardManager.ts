import { EventEmitter } from '../utils/EventEmitter';
import type { Direction } from '../utils/Types';

export type KeyAction = 'undo' | 'restart' | 'hint' | 'pause' | 'confirm' | 'secondaryLeft' | 'secondaryRight' | 'mode' | 'wait';

export interface KeyboardEvents {
  move: Direction;
  action: KeyAction;
  [key: string]: unknown;
}

const MOVE_KEYS: Record<string, Direction> = {
  ArrowUp: 'north',
  ArrowDown: 'south',
  ArrowLeft: 'west',
  ArrowRight: 'east',
  KeyW: 'north',
  KeyS: 'south',
  KeyA: 'west',
  KeyD: 'east',
};

const ACTION_KEYS: Record<string, KeyAction> = {
  KeyZ: 'undo',
  KeyR: 'restart',
  KeyH: 'hint',
  Escape: 'pause',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  KeyQ: 'secondaryLeft',
  KeyE: 'secondaryRight',
  KeyT: 'mode',
  Space: 'wait',
};

/** Translates keyboard events into logical game commands. */
export class KeyboardManager extends EventEmitter<KeyboardEvents> {
  enabled = true;
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const dir = MOVE_KEYS[e.code];
    if (dir) {
      e.preventDefault();
      if (!e.repeat) this.emit('move', dir);
      return;
    }
    const action = ACTION_KEYS[e.code];
    if (action) {
      if (action !== 'confirm') e.preventDefault();
      if (!e.repeat) this.emit('action', action);
    }
  };

  constructor(private readonly target: Window | HTMLElement = window) {
    super();
    this.target.addEventListener('keydown', this.onKeyDown as EventListener);
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown as EventListener);
    this.removeAll();
  }
}
