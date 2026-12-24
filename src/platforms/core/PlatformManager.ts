import type { StorageAdapter } from '@/core/storage/StorageManager';
import { AdService, type AdPolicy } from '@/services/AdService';
import { AnalyticsService, createAnalytics } from '@/services/AnalyticsService';
import { LifecycleService } from '@/services/LifecycleService';
import { PauseManager } from '@/services/PauseManager';
import type { IPlatformAdapter } from './IPlatformAdapter';
import type { PlatformCapabilities } from './PlatformCapabilities';
import { adsAllowed, type PlatformConfig } from './PlatformConfig';
import type { PlatformName, SdkStatus, Unsubscribe } from './PlatformTypes';

/** The part of the audio system the platform layer controls. */
export interface PlatformAudio {
  /** Silences everything (ads, platform pause, platform mute). */
  setAdMute(muted: boolean): void;
}

/**
 * Owns the build's single platform adapter and the services built on it.
 * The game only ever sees this object (GameContext.platform), never an SDK.
 */
export class PlatformManager {
  readonly pause = new PauseManager();
  readonly lifecycle: LifecycleService;
  readonly ads: AdService;
  readonly analytics: AnalyticsService;
  private audio: PlatformAudio | null = null;
  private adAudioMuted = false;
  private readonly offs: Unsubscribe[] = [];
  private initialized = false;

  constructor(
    readonly adapter: IPlatformAdapter,
    readonly config: PlatformConfig,
    opts: { analytics?: AnalyticsService; adPolicy?: Partial<AdPolicy>; now?: () => number } = {},
  ) {
    this.analytics = opts.analytics ?? createAnalytics({ dev: config.dev, enabled: config.analyticsEnabled });
    this.lifecycle = new LifecycleService(adapter, this.pause);
    this.ads = new AdService({
      adapter,
      pause: this.pause,
      adsEnabled: adsAllowed(config),
      analytics: this.analytics,
      policy: opts.adPolicy,
      now: opts.now,
      setAdAudioMuted: (muted) => {
        this.adAudioMuted = muted;
        this.applyMute();
      },
    });
  }

  get name(): PlatformName {
    return this.adapter.name;
  }
  get capabilities(): PlatformCapabilities {
    return this.adapter.capabilities;
  }
  get sdkStatus(): SdkStatus {
    return this.adapter.sdkStatus;
  }

  /** Initialises the SDK (never throws) and connects platform pause / mute signals. */
  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    try {
      await this.adapter.initialize();
    } catch (err) {
      console.warn('[platform] initialize failed; continuing without platform features', err);
    }
    this.offs.push(
      this.adapter.onPause(() => this.pause.add('PLATFORM_PAUSE')),
      this.adapter.onResume(() => this.pause.remove('PLATFORM_PAUSE')),
      this.adapter.onMuteChange(() => this.applyMute()),
      this.pause.onChange(() => this.applyMute()),
    );
    if (typeof document !== 'undefined') {
      const onVis = (): void => (document.hidden ? this.pause.add('DOCUMENT_HIDDEN') : this.pause.remove('DOCUMENT_HIDDEN'));
      document.addEventListener('visibilitychange', onVis);
      this.offs.push(() => document.removeEventListener('visibilitychange', onVis));
      onVis();
    }
  }

  /** Storage backend for the game's StorageManager. `knownKeys` must list every save key the game reads. */
  createStorage(knownKeys: readonly string[]): StorageAdapter {
    return this.adapter.createStorage(knownKeys);
  }

  attachAudio(audio: PlatformAudio): void {
    this.audio = audio;
    this.applyMute();
  }

  /** True while the platform requires silence (ad playing, platform pause, platform mute setting). */
  get forcedMute(): boolean {
    return this.adAudioMuted || this.pause.has('PLATFORM_PAUSE') || this.adapter.platformMuted;
  }

  loadingProgress(progress: number): void {
    this.adapter.loadingProgress(Math.max(0, Math.min(100, Math.round(progress))));
  }

  async loadingFinished(): Promise<void> {
    try {
      await this.adapter.loadingFinished();
    } catch (err) {
      console.warn('[platform] loadingFinished failed', err);
    }
    this.analytics.track('game_loaded', { platform: this.adapter.name });
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    this.lifecycle.dispose();
    this.adapter.dispose();
  }

  private applyMute(): void {
    this.audio?.setAdMute(this.forcedMute);
  }
}
