import type { Unsubscribe } from '@/platforms/core/PlatformTypes';

export type PauseReason = 'USER_PAUSE' | 'ADVERTISEMENT' | 'PLATFORM_PAUSE' | 'DOCUMENT_HIDDEN' | 'GAME_MODAL';

/** Reasons that freeze the world without the game's own pause menu (input off, animations held). */
export const BLOCKING_REASONS: readonly PauseReason[] = ['ADVERTISEMENT', 'PLATFORM_PAUSE', 'GAME_MODAL'];

/**
 * Independent pause reasons. The game is paused while ANY reason is active and
 * resumes only when every reason has been cleared, so e.g. an ad that ends while
 * the player has the pause menu open does not resume the game.
 * Adding or removing a reason twice is harmless (idempotent).
 */
export class PauseManager {
  private readonly reasons = new Set<PauseReason>();
  private readonly listeners = new Set<(reasons: ReadonlySet<PauseReason>) => void>();

  add(reason: PauseReason): void {
    if (this.reasons.has(reason)) return;
    this.reasons.add(reason);
    this.emit();
  }

  remove(reason: PauseReason): void {
    if (!this.reasons.delete(reason)) return;
    this.emit();
  }

  has(reason: PauseReason): boolean {
    return this.reasons.has(reason);
  }

  /** True while any reason is active. */
  get paused(): boolean {
    return this.reasons.size > 0;
  }

  /** True while the world must stand still regardless of the game's own pause menu. */
  get blocked(): boolean {
    return BLOCKING_REASONS.some((r) => this.reasons.has(r));
  }

  get active(): ReadonlySet<PauseReason> {
    return new Set(this.reasons);
  }

  onChange(fn: (reasons: ReadonlySet<PauseReason>) => void): Unsubscribe {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const snapshot = this.active;
    for (const fn of [...this.listeners]) fn(snapshot);
  }
}
