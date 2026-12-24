import { BaseAdapter, guard } from '../core/BaseAdapter';
import { capabilities } from '../core/PlatformCapabilities';
import type { PlatformConfig } from '../core/PlatformConfig';
import type { AdLifecycleHooks, InterstitialResult, RewardedAdResult } from '../core/PlatformTypes';

/**
 * Poki HTML5 SDK v2.
 *
 * Checked against https://developers.poki.com/guide/sdk-html5 on 2026-12-21:
 *   <script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"> in <head>
 *   PokiSDK.init(): Promise           on rejection, load the game anyway
 *   PokiSDK.gameLoadingFinished()     when loading has finished
 *   PokiSDK.gameplayStart() / gameplayStop()   level start / unpause, and level end / pause / menu
 *   PokiSDK.commercialBreak(beforeAd?): Promise          not every call shows an ad (Poki decides)
 *   PokiSDK.rewardedBreak(beforeAd?): Promise<boolean>   true = shown, give the reward
 *     The callback is where audio is paused. The page does not state exactly when it fires;
 *     this adapter treats it as "the ad is starting".
 * Requirements, ads and audio sub-pages were not available to verify; see docs/SDK_INTEGRATION.md.
 * Poki review / approval is a separate business process; this build does not assume it.
 */
interface PokiSdk {
  init(): Promise<unknown>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(beforeAd?: () => void): Promise<unknown>;
  rewardedBreak(beforeAd?: () => void): Promise<boolean>;
}

declare global {
  interface Window {
    PokiSDK?: PokiSdk;
  }
}

export class PokiAdapter extends BaseAdapter {
  readonly name = 'poki' as const;
  private sdk: PokiSdk | null = null;

  constructor(config: PlatformConfig, private readonly getSdk: () => PokiSdk | undefined = () => window.PokiSDK) {
    super(config);
    this.sdkStatus = 'initializing';
  }

  override async initialize(): Promise<void> {
    const sdk = this.getSdk();
    if (!sdk) {
      console.warn('[Poki] SDK not found (blocked or not loaded); the game runs without platform features');
      this.sdkStatus = 'absent';
      return;
    }
    try {
      await sdk.init();
    } catch (err) {
      // documented: "something went wrong, load your game anyway"; the SDK object stays usable for lifecycle calls
      console.warn('[Poki] init rejected; continuing', err);
    }
    this.sdk = sdk;
    this.sdkStatus = 'ready';
    const ads = this.config.adsEnabled;
    this.capabilities = capabilities({ interstitialAds: ads, rewardedAds: ads });
  }

  override async loadingFinished(): Promise<void> {
    guard('gameLoadingFinished', () => this.sdk?.gameLoadingFinished(), undefined);
  }
  override gameplayStart(): void {
    guard('gameplayStart', () => this.sdk?.gameplayStart(), undefined);
  }
  override gameplayStop(): void {
    guard('gameplayStop', () => this.sdk?.gameplayStop(), undefined);
  }

  override async showInterstitial(hooks: AdLifecycleHooks): Promise<InterstitialResult> {
    if (!this.sdk || !this.capabilities.interstitialAds) return 'unavailable';
    try {
      await this.sdk.commercialBreak(() => hooks.onAdStarted());
      return 'completed';
    } catch (err) {
      console.warn('[Poki] commercialBreak failed', err);
      return 'error';
    }
  }

  override async showRewardedAd(hooks: AdLifecycleHooks): Promise<RewardedAdResult> {
    if (!this.sdk || !this.capabilities.rewardedAds) return 'unavailable';
    let started = false;
    try {
      const success = await this.sdk.rewardedBreak(() => {
        started = true;
        hooks.onAdStarted();
      });
      if (success === true) return 'rewarded';
      return started ? 'cancelled' : 'unavailable';
    } catch (err) {
      console.warn('[Poki] rewardedBreak failed', err);
      return 'error';
    }
  }

  override dispose(): void {
    this.sdk = null;
    super.dispose();
  }
}
