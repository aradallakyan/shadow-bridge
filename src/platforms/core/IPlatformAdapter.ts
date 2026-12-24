import type { StorageAdapter } from '@/core/storage/StorageManager';
import type { PlatformCapabilities } from './PlatformCapabilities';
import type { AdLifecycleHooks, InterstitialResult, PlatformName, RewardedAdResult, SdkStatus, Unsubscribe } from './PlatformTypes';

/**
 * One platform integration. Exactly one adapter is compiled into a build
 * ('@platform' resolves to src/platforms/<platform>/index.ts), and nothing in
 * the game talks to it directly: the game uses PlatformManager and the services.
 *
 * Adapters only translate. Policy (when an ad may run, cooldowns, single-flight,
 * timeouts, pausing, muting) lives in AdService / PauseManager / LifecycleService.
 */
export interface IPlatformAdapter {
  readonly name: PlatformName;
  /** Current capabilities; final once initialize() has resolved. */
  readonly capabilities: PlatformCapabilities;
  readonly sdkStatus: SdkStatus;

  /** Initialises the SDK. Never rejects: a missing or failing SDK leaves the game playable without platform features. */
  initialize(): Promise<void>;

  /** 0-100, only increasing. */
  loadingProgress(progress: number): void;
  loadingFinished(): Promise<void>;

  /** Called by LifecycleService only, which removes duplicate calls. */
  gameplayStart(): void;
  gameplayStop(): void;
  /** A moment of success (level complete); optional on most platforms. */
  happyMoment(): void;
  /** Overall completion 0-100 where the platform supports it. */
  reportProgress(percent: number): void;

  /** Plays an interstitial. Resolves once, after the ad or at once if none can play. Never rejects. */
  showInterstitial(hooks: AdLifecycleHooks): Promise<InterstitialResult>;
  /** Plays a rewarded ad. Resolves 'rewarded' only when the SDK confirmed a completed view. Never rejects. */
  showRewardedAd(hooks: AdLifecycleHooks): Promise<RewardedAdResult>;

  /** The platform asks the game to pause / resume (GamePix pause/resume, GameDistribution SDK_GAME_PAUSE/START...). */
  onPause(callback: () => void): Unsubscribe;
  onResume(callback: () => void): Unsubscribe;
  /** The platform's own mute setting (CrazyGames muteAudio). Fires with the current value on change. */
  onMuteChange(callback: (muted: boolean) => void): Unsubscribe;
  readonly platformMuted: boolean;

  /**
   * Synchronous key/value storage the game's StorageManager uses. `knownKeys` lists every key the game
   * reads, so adapters can migrate existing saves (and GamePix requires reading known keys only).
   */
  createStorage(knownKeys: readonly string[]): StorageAdapter;
  getStorage(key: string): Promise<string | null>;
  setStorage(key: string, value: string): Promise<void>;
  removeStorage(key: string): Promise<void>;

  dispose(): void;
}
