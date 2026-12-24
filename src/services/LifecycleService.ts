import type { IPlatformAdapter } from '@/platforms/core/IPlatformAdapter';
import type { Unsubscribe } from '@/platforms/core/PlatformTypes';
import type { PauseManager, PauseReason } from './PauseManager';

/**
 * Turns "the game wants to be playing" plus the active pause reasons into
 * gameplayStart / gameplayStop calls, sending each only when the state really
 * changes (no duplicate SDK events).
 *
 * DOCUMENT_HIDDEN does not count: CrazyGames asks games not to send gameplayStop
 * when the tab loses focus (the portal handles that), and the game already opens
 * its pause menu (USER_PAUSE) when the page is hidden.
 */
export class LifecycleService {
  private wantPlaying = false;
  private reported = false;
  private readonly off: Unsubscribe;

  constructor(
    private readonly adapter: IPlatformAdapter,
    private readonly pause: PauseManager,
  ) {
    this.off = pause.onChange(() => this.sync());
  }

  /** The game is (or is no longer) in active play: level running, no menu over it. */
  setPlaying(playing: boolean): void {
    this.wantPlaying = playing;
    this.sync();
  }

  get playing(): boolean {
    return this.reported;
  }

  happyMoment(): void {
    this.adapter.happyMoment();
  }

  reportProgress(percent: number): void {
    this.adapter.reportProgress(Math.round(Math.max(0, Math.min(100, percent))));
  }

  dispose(): void {
    this.off();
  }

  private sync(): void {
    const ignored: PauseReason = 'DOCUMENT_HIDDEN';
    const pausedBy = [...this.pause.active].filter((r) => r !== ignored);
    const should = this.wantPlaying && pausedBy.length === 0;
    if (should === this.reported) return;
    this.reported = should;
    if (should) this.adapter.gameplayStart();
    else this.adapter.gameplayStop();
  }
}
