import { BaseAdapter, guard } from '../core/BaseAdapter';
import { capabilities } from '../core/PlatformCapabilities';
import type { PlatformConfig } from '../core/PlatformConfig';
import type { AdLifecycleHooks, InterstitialResult, RewardedAdResult } from '../core/PlatformTypes';

/**
 * GameDistribution HTML5 SDK.
 *
 * Checked against https://github.com/GameDistribution/GD-HTML5 (README + wiki pages
 * "SDK Implementation" and "Rewarded Ads", last edited 2021-2022) on 2026-12-21:
 *   window["GD_OPTIONS"] = { gameId, onEvent(event) { switch (event.name) ... } }
 *   then load https://html5.api.gamedistribution.com/main.min.js once (script id 'gamedistribution-jssdk')
 *   events: SDK_READY, SDK_ERROR, SDK_GAME_START (resume + unmute), SDK_GAME_PAUSE (pause + mute),
 *           SDK_REWARDED_WATCH_COMPLETE (give the reward here), AD_ERROR, ...
 *   gdsdk.showAd()                 interstitial; the SDK enforces the interval
 *   gdsdk.showAd('rewarded')       returns a promise; reject = no reward
 * UNVERIFIED (not stated in the docs read): whether showAd() without arguments returns a promise, and
 * whether SDK_REWARDED_WATCH_COMPLETE arrives before or after the showAd('rewarded') promise settles.
 * The adapter therefore grants a reward only when the completion event was received for the current
 * request, and treats every other outcome as "no reward".
 * The game id is the public "game hash" from the GameDistribution control panel (VITE_GD_GAME_ID).
 */
interface GdEvent {
  name: string;
  message?: string;
}

interface GdSdk {
  showAd(type?: string): Promise<unknown> | unknown;
  preloadAd?(type: string): Promise<unknown>;
}

declare global {
  interface Window {
    GD_OPTIONS?: { gameId: string; onEvent: (event: GdEvent) => void };
    gdsdk?: GdSdk;
  }
}

export const GD_SDK_URL = 'https://html5.api.gamedistribution.com/main.min.js';
const SCRIPT_ID = 'gamedistribution-jssdk';
const READY_TIMEOUT_MS = 8000;
/** If an interstitial request does not pause the game within this time, the SDK chose not to show one. */
const NO_AD_GRACE_MS = 3000;
/** After the rewarded promise settles, how long to wait for a late SDK_REWARDED_WATCH_COMPLETE. */
const REWARD_EVENT_GRACE_MS = 1000;

interface ActiveAd {
  hooks: AdLifecycleHooks;
  paused: boolean;
  rewarded: boolean;
  onEvent(name: string): void;
}

export class GameDistributionAdapter extends BaseAdapter {
  readonly name = 'gamedistribution' as const;
  private sdk: GdSdk | null = null;
  private active: ActiveAd | null = null;
  private readyWaiters: ((ok: boolean) => void)[] = [];

  constructor(
    config: PlatformConfig,
    private readonly env: { getSdk(): GdSdk | undefined; inject(src: string, id: string): void } = {
      getSdk: () => window.gdsdk,
      inject: (src, id) => {
        if (document.getElementById(id)) return;
        const s = document.createElement('script');
        s.id = id;
        s.src = src;
        s.async = true;
        document.head.appendChild(s);
      },
    },
  ) {
    super(config);
    this.sdkStatus = 'initializing';
  }

  override async initialize(): Promise<void> {
    const gameId = this.config.gdGameId;
    if (!gameId) {
      console.error('[GameDistribution] VITE_GD_GAME_ID is not configured: the SDK is not loaded and no ads will show. This build must not be released.');
      this.sdkStatus = 'absent';
      return;
    }
    window.GD_OPTIONS = { gameId, onEvent: (e) => this.handleEvent(e) };
    const ready = new Promise<boolean>((resolve) => {
      this.readyWaiters.push(resolve);
      setTimeout(() => resolve(false), READY_TIMEOUT_MS);
    });
    try {
      this.env.inject(GD_SDK_URL, SCRIPT_ID);
    } catch (err) {
      console.warn('[GameDistribution] could not inject the SDK', err);
    }
    const ok = await ready;
    const sdk = this.env.getSdk();
    if (!ok || !sdk || typeof sdk.showAd !== 'function') {
      console.warn('[GameDistribution] SDK not ready (blocked, offline or timed out); continuing without ads');
      this.sdkStatus = sdk ? 'failed' : 'absent';
      return;
    }
    this.sdk = sdk;
    this.sdkStatus = 'ready';
    const ads = this.config.adsEnabled;
    this.capabilities = capabilities({ interstitialAds: ads, rewardedAds: ads });
    if (ads) guard('preloadAd', () => void this.sdk?.preloadAd?.('rewarded')?.catch(() => undefined), undefined);
  }

  override async showInterstitial(hooks: AdLifecycleHooks): Promise<InterstitialResult> {
    if (!this.sdk || !this.capabilities.interstitialAds || this.active) return 'unavailable';
    return new Promise<InterstitialResult>((resolve) => {
      let done = false;
      const finish = (r: InterstitialResult): void => {
        if (done) return;
        done = true;
        clearTimeout(grace);
        this.active = null;
        resolve(r);
      };
      const grace = setTimeout(() => {
        if (!this.active?.paused) finish('completed'); // the SDK decided not to show an ad now
      }, NO_AD_GRACE_MS);
      this.active = {
        hooks,
        paused: false,
        rewarded: false,
        onEvent: (name) => {
          if (name === 'SDK_GAME_START') finish('completed');
          else if (name === 'AD_ERROR' || name === 'SDK_ERROR') finish('error');
        },
      };
      try {
        const p = this.sdk!.showAd();
        if (p && typeof (p as Promise<unknown>).then === 'function') {
          (p as Promise<unknown>).then(
            () => finish('completed'),
            () => finish('unavailable'),
          );
        }
      } catch (err) {
        console.warn('[GameDistribution] showAd failed', err);
        finish('error');
      }
    });
  }

  override async showRewardedAd(hooks: AdLifecycleHooks): Promise<RewardedAdResult> {
    if (!this.sdk || !this.capabilities.rewardedAds || this.active) return 'unavailable';
    const ad: ActiveAd = { hooks, paused: false, rewarded: false, onEvent: () => undefined };
    this.active = ad;
    try {
      const p = this.sdk.showAd('rewarded');
      await Promise.resolve(p);
      if (!ad.rewarded) await new Promise((r) => setTimeout(r, REWARD_EVENT_GRACE_MS));
      if (ad.rewarded) return 'rewarded';
      return ad.paused ? 'cancelled' : 'unavailable';
    } catch (err) {
      // documented: "An error catched. Please don't give reward here."
      console.warn('[GameDistribution] rewarded ad not shown', err);
      return ad.paused ? 'cancelled' : 'unavailable';
    } finally {
      this.active = null;
    }
  }

  override dispose(): void {
    this.sdk = null;
    this.active = null;
    super.dispose();
  }

  /** Exposed for tests: the SDK calls this through GD_OPTIONS.onEvent. */
  handleEvent(event: GdEvent): void {
    const name = event?.name;
    switch (name) {
      case 'SDK_READY':
        for (const r of this.readyWaiters.splice(0)) r(true);
        break;
      case 'SDK_ERROR':
        for (const r of this.readyWaiters.splice(0)) r(false);
        break;
      case 'SDK_GAME_PAUSE':
        // mandatory: pause and mute. Also covers ads the SDK starts by itself.
        if (this.active && !this.active.paused) {
          this.active.paused = true;
          this.active.hooks.onAdStarted();
        }
        this.pauseListeners.emit();
        break;
      case 'SDK_GAME_START':
        this.resumeListeners.emit();
        break;
      case 'SDK_REWARDED_WATCH_COMPLETE':
        if (this.active) this.active.rewarded = true;
        break;
      default:
        break;
    }
    if (name) this.active?.onEvent(name);
  }
}
