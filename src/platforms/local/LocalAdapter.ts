import { BaseAdapter, Listeners } from '../core/BaseAdapter';
import { capabilities } from '../core/PlatformCapabilities';
import type { PlatformConfig } from '../core/PlatformConfig';
import type { AdLifecycleHooks, InterstitialResult, RewardedAdResult, Unsubscribe } from '../core/PlatformTypes';

export type SimulatedRewardedOutcome = RewardedAdResult | 'hang';
export type SimulatedInterstitialOutcome = InterstitialResult | 'hang';

/**
 * DEVELOPMENT ONLY. Simulates a platform SDK so ad, pause and mute flows can be
 * exercised locally. Every ad is a visible "SIMULATED AD" overlay; nothing is
 * contacted. The build scripts refuse to produce a production build for this
 * platform and validation fails if this code appears in a release bundle.
 */
export class LocalAdapter extends BaseAdapter {
  readonly name = 'local' as const;
  readonly sim = {
    rewarded: 'rewarded' as SimulatedRewardedOutcome,
    interstitial: 'completed' as SimulatedInterstitialOutcome,
    adSeconds: 1.5,
  };
  readonly events: string[] = [];
  private readonly logListeners = new Listeners<[string]>();

  constructor(config: PlatformConfig) {
    super(config);
    this.sdkStatus = 'mock';
    this.capabilities = capabilities({ interstitialAds: true, rewardedAds: true, fullscreen: true, platformMute: true });
  }

  onLog(fn: (line: string) => void): Unsubscribe {
    return this.logListeners.add(fn);
  }

  override async initialize(): Promise<void> {
    this.log('init (mock SDK)');
  }
  override loadingProgress(progress: number): void {
    this.log(`loadingProgress ${progress}`);
  }
  override async loadingFinished(): Promise<void> {
    this.log('loadingFinished');
  }
  override gameplayStart(): void {
    this.log('gameplayStart');
  }
  override gameplayStop(): void {
    this.log('gameplayStop');
  }
  override happyMoment(): void {
    this.log('happyMoment');
  }
  override reportProgress(percent: number): void {
    this.log(`progress ${percent}%`);
  }

  override async showInterstitial(hooks: AdLifecycleHooks): Promise<InterstitialResult> {
    const outcome = this.sim.interstitial;
    this.log(`interstitial requested -> ${outcome}`);
    if (outcome === 'unavailable' || outcome === 'error') return outcome;
    await this.fakeAd('Interstitial', hooks, outcome === 'hang');
    return 'completed';
  }

  override async showRewardedAd(hooks: AdLifecycleHooks): Promise<RewardedAdResult> {
    const outcome = this.sim.rewarded;
    this.log(`rewarded requested -> ${outcome}`);
    if (outcome === 'unavailable' || outcome === 'error') return outcome;
    await this.fakeAd('Rewarded', hooks, outcome === 'hang', outcome === 'cancelled' ? 0.5 : 1);
    return outcome === 'hang' ? 'error' : outcome;
  }

  simulatePause(): void {
    this.log('platform pause');
    this.pauseListeners.emit();
  }
  simulateResume(): void {
    this.log('platform resume');
    this.resumeListeners.emit();
  }
  setPlatformMuted(muted: boolean): void {
    this.platformMuted = muted;
    this.log(`platform mute ${muted}`);
    this.muteListeners.emit(muted);
  }

  private log(line: string): void {
    this.events.push(line);
    if (this.events.length > 100) this.events.shift();
    this.logListeners.emit(line);
  }

  /**
   * hang = the SDK never answers and the ad never starts (AdService must recover after its
   * start timeout). Otherwise the ad starts at once and ends after `adSeconds * fraction`.
   */
  private fakeAd(kind: string, hooks: AdLifecycleHooks, hang: boolean, fraction = 1): Promise<void> {
    if (!hang) hooks.onAdStarted();
    const overlay = document.createElement('div');
    overlay.className = 'sb-sim-ad';
    overlay.setAttribute('role', 'dialog');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:rgba(10,8,20,.92);color:#fbbf24;font:600 20px system-ui;text-align:center';
    overlay.textContent = `SIMULATED ${kind.toUpperCase()} AD - development only${hang ? ' (SDK not answering: the game must recover by itself in ~20 s)' : ''}`;
    if (hang) overlay.style.pointerEvents = 'none';
    document.body.appendChild(overlay);
    return new Promise((resolve) => {
      if (hang) {
        // never resolves: AdService's start timeout must restore the game
        setTimeout(() => overlay.remove(), 20_000);
        return;
      }
      setTimeout(() => {
        overlay.remove();
        resolve();
      }, this.sim.adSeconds * 1000 * fraction);
    });
  }
}
