import { BaseAdapter, guard } from '../core/BaseAdapter';
import { capabilities } from '../core/PlatformCapabilities';
import type { PlatformConfig } from '../core/PlatformConfig';
import type { AdLifecycleHooks, InterstitialResult, RewardedAdResult } from '../core/PlatformTypes';

/**
 * GamePix JavaScript SDK v3, "new lifecycle" (manual) mode.
 *
 * Checked against https://partners.gamepix.com/sdk/doc/javascript and
 * https://partners.gamepix.com/guidelines/submission on 2026-12-21:
 *   window.GamePixConfig = { lifecycle: 'manual' } before
 *   <script src="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js">, both before the game bundle
 *   GamePix.lifecycle.loading(0..100)          only increasing; ignored after loaded()
 *   GamePix.lifecycle.loaded(): Promise        required; resolves even without a Player
 *   GamePix.lifecycle.gameStart(): boolean     required; when real gameplay starts (true the first time)
 *   GamePix.ads.interstitial() / ads.reward(): Promise<{ success: boolean; message?: string }>
 *     only after loaded(); a second call cancels the first; reward only when success === true
 *   GamePix.events.on('pause' | 'resume', fn)  required handlers, may fire repeatedly (idempotent)
 *   GamePix.happyMoment(type?)                 optional, after loaded()
 *   Storage: plain localStorage, synchronised by the SDK; read known keys only (no enumeration);
 *            nothing written before the SDK loads is kept.
 * The modern API has no gameplay-stop call; pauses are handled through the pause/resume events.
 */
interface GamePixAdResult {
  success: boolean;
  message?: string;
}

interface GamePixSdk {
  lifecycle?: {
    loading?(percentage: number): unknown;
    loaded?(): Promise<unknown>;
    gameStart?(): boolean;
  };
  ads?: {
    interstitial?(): Promise<GamePixAdResult>;
    reward?(): Promise<GamePixAdResult>;
  };
  events?: {
    on?(name: 'pause' | 'resume', fn: () => void): (() => void) | void;
    off?(name: 'pause' | 'resume', fn: () => void): void;
  };
  happyMoment?(type?: string): void;
}

declare global {
  interface Window {
    GamePix?: GamePixSdk;
    GamePixConfig?: { lifecycle?: string };
  }
}

export class GamePixAdapter extends BaseAdapter {
  readonly name = 'gamepix' as const;
  private sdk: GamePixSdk | null = null;
  private loaded = false;
  private started = false;
  private lastProgress = -1;
  private readonly onPauseEvent = (): void => this.pauseListeners.emit();
  private readonly onResumeEvent = (): void => this.resumeListeners.emit();

  constructor(config: PlatformConfig, private readonly getSdk: () => GamePixSdk | undefined = () => window.GamePix) {
    super(config);
    this.sdkStatus = 'initializing';
  }

  override async initialize(): Promise<void> {
    const sdk = this.getSdk();
    if (!sdk || !sdk.lifecycle) {
      console.warn('[GamePix] SDK not found (blocked or not loaded); the game runs without platform features');
      this.sdkStatus = 'absent';
      return;
    }
    this.sdk = sdk;
    this.sdkStatus = 'ready';
    guard('events.on', () => {
      sdk.events?.on?.('pause', this.onPauseEvent);
      sdk.events?.on?.('resume', this.onResumeEvent);
    }, undefined);
    const ads = this.config.adsEnabled;
    this.capabilities = capabilities({
      interstitialAds: ads && typeof sdk.ads?.interstitial === 'function',
      rewardedAds: ads && typeof sdk.ads?.reward === 'function',
    });
  }

  override loadingProgress(progress: number): void {
    if (!this.sdk || this.loaded || progress <= this.lastProgress) return;
    this.lastProgress = progress;
    guard('lifecycle.loading', () => this.sdk?.lifecycle?.loading?.(progress), undefined);
  }

  override async loadingFinished(): Promise<void> {
    if (!this.sdk || this.loaded) return;
    try {
      await this.sdk.lifecycle?.loaded?.();
    } catch (err) {
      console.warn('[GamePix] lifecycle.loaded failed', err);
    }
    this.loaded = true;
  }

  override gameplayStart(): void {
    // gameStart marks the first real gameplay; later starts are reported by the resume flow only
    if (!this.sdk || !this.loaded || this.started) return;
    this.started = true;
    guard('lifecycle.gameStart', () => this.sdk?.lifecycle?.gameStart?.(), undefined);
  }

  override happyMoment(): void {
    if (!this.loaded) return;
    guard('happyMoment', () => this.sdk?.happyMoment?.('level_complete'), undefined);
  }

  override async showInterstitial(hooks: AdLifecycleHooks): Promise<InterstitialResult> {
    const fn = this.sdk?.ads?.interstitial;
    if (!this.sdk || !this.loaded || !this.capabilities.interstitialAds || !fn) return 'unavailable';
    const r = await this.call(() => fn.call(this.sdk!.ads), hooks);
    return r === null ? 'error' : r.success ? 'completed' : 'unavailable';
  }

  override async showRewardedAd(hooks: AdLifecycleHooks): Promise<RewardedAdResult> {
    const fn = this.sdk?.ads?.reward;
    if (!this.sdk || !this.loaded || !this.capabilities.rewardedAds || !fn) return 'unavailable';
    const r = await this.call(() => fn.call(this.sdk!.ads), hooks);
    if (r === null) return 'error';
    // the SDK reports closed-early, no-fill and error alike as success: false: never reward those
    return r.success === true ? 'rewarded' : 'cancelled';
  }

  override dispose(): void {
    guard('events.off', () => {
      this.sdk?.events?.off?.('pause', this.onPauseEvent);
      this.sdk?.events?.off?.('resume', this.onResumeEvent);
    }, undefined);
    this.sdk = null;
    super.dispose();
  }

  /**
   * The SDK pauses the game through its 'pause' / 'resume' events while an ad runs
   * and exposes no separate "ad started" callback, so audio is muted from the
   * moment the request is made.
   */
  private async call(fn: () => Promise<GamePixAdResult>, hooks: AdLifecycleHooks): Promise<GamePixAdResult | null> {
    hooks.onAdStarted();
    try {
      const r = await fn();
      return r && typeof r === 'object' ? r : null;
    } catch (err) {
      console.warn('[GamePix] ad request failed', err);
      return null;
    }
  }
}
