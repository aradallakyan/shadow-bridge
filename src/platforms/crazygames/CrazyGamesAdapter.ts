import { LocalStorageAdapter, type StorageAdapter } from '@/core/storage/StorageManager';
import { BaseAdapter, guard } from '../core/BaseAdapter';
import { capabilities } from '../core/PlatformCapabilities';
import type { PlatformConfig } from '../core/PlatformConfig';
import type { AdLifecycleHooks, InterstitialResult, RewardedAdResult } from '../core/PlatformTypes';

/**
 * CrazyGames HTML5 SDK v3.
 *
 * Checked against https://docs.crazygames.com/ (sdk/intro, sdk/game, sdk/video-ads, sdk/data,
 * requirements/intro, requirements/technical, requirements/ads) on 2026-12-21:
 *   script  https://sdk.crazygames.com/crazygames-sdk-v3.js, loaded before the game code
 *   await window.CrazyGames.SDK.init()        SDK unusable until it resolves
 *   SDK.environment                           'uninitialized' | 'local' | 'crazygames' | 'disabled'
 *                                             ('disabled' on other domains: every call throws)
 *   SDK.game.loadingStart/loadingStop()       optional
 *   SDK.game.gameplayStart/gameplayStop()     on every play start/resume and every break
 *   SDK.game.settings.muteAudio + addSettingsChangeListener(fn)   must be respected (Full Launch)
 *   SDK.ad.requestAd('midgame'|'rewarded', { adStarted, adFinished, adError })
 *     adError codes: adsDisabled | unfilled | adblock | adCooldown | other
 *     rewarded: always pass adError, otherwise adFinished is called on failure
 *   SDK.data.getItem/setItem/removeItem       string values, 1 MB, throws dataModuleDisabled
 *                                             if Progress Save is not enabled in the submission
 *
 * Basic Launch: the SDK is optional and ads are not allowed (they are disabled by the portal).
 * This adapter never requests an ad unless the build is a Full Launch build with ads enabled.
 *
 * Not re-confirmed in the pages above (called only if the SDK exposes them): game.happytime().
 */
interface CrazySettings {
  muteAudio?: boolean;
}

interface CrazySdk {
  init(): Promise<void>;
  environment: string;
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    happytime?(): void;
    settings?: CrazySettings;
    addSettingsChangeListener?(fn: (settings: CrazySettings) => void): void;
    removeSettingsChangeListener?(fn: (settings: CrazySettings) => void): void;
  };
  ad: {
    requestAd(type: 'rewarded' | 'midgame', callbacks: { adStarted: () => void; adFinished: () => void; adError: (e: { code?: string; message?: string }) => void }): void;
  };
  data?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk };
  }
}

const INIT_TIMEOUT_MS = 10_000;

export class CrazyGamesAdapter extends BaseAdapter {
  readonly name = 'crazygames' as const;
  private sdk: CrazySdk | null = null;
  private readonly full: boolean;
  private loadingSent = false;
  private readonly onSettings = (s: CrazySettings): void => {
    this.platformMuted = Boolean(s?.muteAudio);
    this.muteListeners.emit(this.platformMuted);
  };

  constructor(config: PlatformConfig, private readonly getSdk: () => CrazySdk | undefined = () => window.CrazyGames?.SDK) {
    super(config);
    this.full = config.crazygamesLaunch === 'full';
    this.sdkStatus = config.crazygamesSdk ? 'initializing' : 'not-required';
  }

  override async initialize(): Promise<void> {
    if (!this.config.crazygamesSdk) return; // Basic Launch without the optional SDK
    const sdk = this.getSdk();
    if (!sdk) {
      console.warn('[CrazyGames] SDK not found (blocked or not loaded); the game runs without platform features');
      this.sdkStatus = 'absent';
      return;
    }
    try {
      const ok = await Promise.race([sdk.init().then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), INIT_TIMEOUT_MS))]);
      if (!ok || sdk.environment === 'disabled' || sdk.environment === 'uninitialized') {
        console.warn(`[CrazyGames] SDK not usable here (environment: ${sdk.environment}); continuing without it`);
        this.sdkStatus = 'absent';
        return;
      }
    } catch (err) {
      console.warn('[CrazyGames] SDK init failed; continuing without it', err);
      this.sdkStatus = 'failed';
      return;
    }
    this.sdk = sdk;
    this.sdkStatus = 'ready';
    const ads = this.full && this.config.adsEnabled;
    this.capabilities = capabilities({
      interstitialAds: ads,
      rewardedAds: ads,
      cloudSave: this.full && Boolean(sdk.data),
      platformMute: true,
    });
    this.platformMuted = guard('settings', () => Boolean(sdk.game.settings?.muteAudio), false);
    guard('addSettingsChangeListener', () => sdk.game.addSettingsChangeListener?.(this.onSettings), undefined);
  }

  /** The SDK has no progress value: the first progress report sends loadingStart. */
  override loadingProgress(_progress: number): void {
    if (this.loadingSent || !this.sdk) return;
    this.loadingSent = true;
    guard('loadingStart', () => this.sdk?.game.loadingStart(), undefined);
  }

  override async loadingFinished(): Promise<void> {
    if (this.loadingSent) guard('loadingStop', () => this.sdk?.game.loadingStop(), undefined);
  }
  override gameplayStart(): void {
    guard('gameplayStart', () => this.sdk?.game.gameplayStart(), undefined);
  }
  override gameplayStop(): void {
    guard('gameplayStop', () => this.sdk?.game.gameplayStop(), undefined);
  }
  override happyMoment(): void {
    guard('happytime', () => this.sdk?.game.happytime?.(), undefined);
  }

  override async showInterstitial(hooks: AdLifecycleHooks): Promise<InterstitialResult> {
    if (!this.sdk || !this.capabilities.interstitialAds) return 'unavailable';
    const r = await this.request('midgame', hooks);
    return r.ok ? 'completed' : r.code === 'other' ? 'error' : 'unavailable';
  }

  override async showRewardedAd(hooks: AdLifecycleHooks): Promise<RewardedAdResult> {
    if (!this.sdk || !this.capabilities.rewardedAds) return 'unavailable';
    const r = await this.request('rewarded', hooks);
    if (r.ok) return 'rewarded';
    if (r.started) return 'cancelled';
    return r.code === 'other' ? 'error' : 'unavailable';
  }

  override createStorage(knownKeys: readonly string[]): StorageAdapter {
    const data = this.sdk?.data;
    const local = new LocalStorageAdapter();
    if (!this.full || !data || !this.capabilities.cloudSave) return super.createStorage(knownKeys);
    const storage = new CrazyDataStorage(data, local, knownKeys);
    this.useStorage(storage);
    return storage;
  }

  override dispose(): void {
    guard('removeSettingsChangeListener', () => this.sdk?.game.removeSettingsChangeListener?.(this.onSettings), undefined);
    this.sdk = null;
    super.dispose();
  }

  private request(type: 'midgame' | 'rewarded', hooks: AdLifecycleHooks): Promise<{ ok: boolean; started: boolean; code?: string }> {
    return new Promise((resolve) => {
      let started = false;
      let settled = false;
      const done = (ok: boolean, code?: string): void => {
        if (settled) return;
        settled = true;
        resolve({ ok, started, code });
      };
      try {
        this.sdk!.ad.requestAd(type, {
          adStarted: () => {
            started = true;
            hooks.onAdStarted();
          },
          adFinished: () => done(true),
          adError: (e) => done(false, e?.code ?? 'other'),
        });
      } catch (err) {
        console.warn('[CrazyGames] requestAd threw', err);
        done(false, 'other');
      }
    });
  }
}

/**
 * The game's unified save helper on CrazyGames (Full Launch, "Progress Save" enabled).
 * Progress, stars, unlocked levels and settings all go through it:
 *   read   SDK.data.getItem, falling back to the localStorage copy when the cloud has nothing
 *   write  SDK.data.setItem and a mirror in localStorage
 * Existing saves of returning players are copied once from localStorage for the game's known
 * keys. Every SDK call is guarded: if the data module throws (e.g. dataModuleDisabled) the
 * helper keeps working on localStorage alone, and a missing value is always a clean `null`,
 * so a new player simply starts at level 1.
 */
export class CrazyDataStorage implements StorageAdapter {
  private broken = false;

  constructor(
    private readonly data: NonNullable<CrazySdk['data']>,
    private readonly local: StorageAdapter,
    knownKeys: readonly string[],
  ) {
    for (const key of knownKeys) {
      try {
        if (typeof this.data.getItem(key) === 'string') continue;
        const existing = this.local.getItem(key);
        if (existing !== null) this.data.setItem(key, existing);
      } catch (err) {
        this.fail(err);
        break;
      }
    }
  }

  getItem(key: string): string | null {
    if (!this.broken) {
      try {
        const value: unknown = this.data.getItem(key);
        if (typeof value === 'string') return value;
      } catch (err) {
        this.fail(err);
      }
    }
    return this.local.getItem(key);
  }
  setItem(key: string, value: string): void {
    this.local.setItem(key, value);
    if (this.broken) return;
    try {
      this.data.setItem(key, value);
    } catch (err) {
      this.fail(err);
    }
  }
  removeItem(key: string): void {
    this.local.removeItem(key);
    if (this.broken) return;
    try {
      this.data.removeItem(key);
    } catch (err) {
      this.fail(err);
    }
  }

  private fail(err: unknown): void {
    if (!this.broken) console.warn('[CrazyGames] data module unavailable, using localStorage', err);
    this.broken = true;
  }
}
