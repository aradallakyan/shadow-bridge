import type { IPlatformAdapter } from '@/platforms/core/IPlatformAdapter';
import type { InterstitialResult, RewardedAdResult } from '@/platforms/core/PlatformTypes';
import type { AnalyticsService } from './AnalyticsService';
import type { PauseManager } from './PauseManager';

export interface AdPolicy {
  /** Minimum seconds between two interstitials (also counted from session start). */
  interstitialCooldownSeconds: number;
  /** No interstitial before this many levels have been completed in the session's level order (the first levels stay ad-free). */
  adFreeLevels: number;
  /** At most one interstitial per this many completed levels. */
  levelsPerInterstitial: number;
  /** Give up on an ad that never starts / never finishes (SDK hang) after these many seconds. */
  startTimeoutSeconds: number;
  finishTimeoutSeconds: number;
}

export const DEFAULT_AD_POLICY: AdPolicy = {
  interstitialCooldownSeconds: 180,
  adFreeLevels: 3,
  levelsPerInterstitial: 4,
  startTimeoutSeconds: 20,
  finishTimeoutSeconds: 150,
};

export type InterstitialDecision = 'shown' | 'not-shown' | 'skipped';

export interface InterstitialContext {
  /** 0-based index of the level the player just completed. */
  completedLevelIndex: number;
  /** The tutorial is running or has not been completed yet. */
  tutorialActive: boolean;
}

export interface AdServiceDeps {
  adapter: IPlatformAdapter;
  pause: PauseManager;
  /** Mutes / unmutes all game audio while an ad is actually playing. */
  setAdAudioMuted(muted: boolean): void;
  adsEnabled: boolean;
  analytics?: AnalyticsService;
  policy?: Partial<AdPolicy>;
  now?: () => number;
}

/**
 * The single gate for advertisements. Enforces, independent of the platform:
 *  - ads only when the build enables them and the platform offers them;
 *  - one ad at a time (a second request while one runs is refused);
 *  - interstitials only at natural breaks, never during the first levels or the
 *    tutorial, at most one per N completed levels, and not within the cooldown;
 *  - no interstitial on a level transition where a rewarded ad was already watched;
 *  - the game pauses (ADVERTISEMENT) for the whole request and audio is muted
 *    while the ad plays, and both are always restored, even when the SDK fails;
 *  - a rewarded ad yields 'rewarded' only when the adapter confirmed completion.
 * Undo, restart and level progression never go through this service.
 */
export class AdService {
  private readonly policy: AdPolicy;
  private readonly now: () => number;
  private inFlight = false;
  private lastInterstitialAt: number;
  private levelsSinceInterstitial = 0;
  private rewardedThisLevel = false;

  constructor(private readonly deps: AdServiceDeps) {
    this.policy = { ...DEFAULT_AD_POLICY, ...deps.policy };
    this.now = deps.now ?? (() => Date.now());
    this.lastInterstitialAt = this.now();
  }

  get busy(): boolean {
    return this.inFlight;
  }

  get interstitialsAvailable(): boolean {
    return this.deps.adsEnabled && this.deps.adapter.capabilities.interstitialAds;
  }

  get rewardedAvailable(): boolean {
    return this.deps.adsEnabled && this.deps.adapter.capabilities.rewardedAds;
  }

  /** Call when a level starts (resets the per-level rewarded flag). */
  noteLevelStarted(): void {
    this.rewardedThisLevel = false;
  }

  /** Call once per completed level. */
  noteLevelCompleted(): void {
    this.levelsSinceInterstitial++;
  }

  /** Why an interstitial would not be shown right now, or null if it may be. */
  interstitialBlocker(ctx: InterstitialContext): string | null {
    if (!this.interstitialsAvailable) return 'ads-unavailable';
    if (this.inFlight) return 'ad-in-progress';
    if (ctx.tutorialActive) return 'tutorial';
    if (ctx.completedLevelIndex < this.policy.adFreeLevels) return 'early-level';
    if (this.levelsSinceInterstitial < this.policy.levelsPerInterstitial) return 'level-spacing';
    if (this.rewardedThisLevel) return 'rewarded-this-level';
    if (this.now() - this.lastInterstitialAt < this.policy.interstitialCooldownSeconds * 1000) return 'cooldown';
    return null;
  }

  /** Shows an interstitial at a natural break if every rule allows it. Never rejects. */
  async maybeShowInterstitial(ctx: InterstitialContext): Promise<InterstitialDecision> {
    const blocker = this.interstitialBlocker(ctx);
    if (blocker) return 'skipped';
    this.deps.analytics?.track('ad_requested', { type: 'interstitial' });
    const result = await this.run<InterstitialResult>('interstitial', (hooks) => this.deps.adapter.showInterstitial(hooks), 'error');
    // the opportunity is used up even when no ad filled, so the player is not asked again at the next level
    this.lastInterstitialAt = this.now();
    this.levelsSinceInterstitial = 0;
    this.deps.analytics?.track(result === 'completed' ? 'ad_completed' : 'ad_failed', { type: 'interstitial', result });
    return result === 'completed' ? 'shown' : 'not-shown';
  }

  /**
   * Plays a rewarded ad. The caller grants the reward ONLY when this resolves 'rewarded'.
   * Never rejects; an unavailable / failed / cancelled ad never yields 'rewarded'.
   */
  async showRewarded(): Promise<RewardedAdResult> {
    if (!this.rewardedAvailable) return 'unavailable';
    if (this.inFlight) return 'unavailable';
    this.deps.analytics?.track('ad_requested', { type: 'rewarded' });
    const raw = await this.run<RewardedAdResult>('rewarded', (hooks) => this.deps.adapter.showRewardedAd(hooks), 'error');
    const result: RewardedAdResult = raw === 'rewarded' || raw === 'cancelled' || raw === 'unavailable' ? raw : 'error';
    if (result === 'rewarded') {
      this.rewardedThisLevel = true;
      // a watched rewarded ad also restarts the interstitial clock (fewer ads for engaged players)
      this.lastInterstitialAt = this.now();
    }
    this.deps.analytics?.track(result === 'rewarded' ? 'ad_completed' : 'ad_failed', { type: 'rewarded', result });
    return result;
  }

  /**
   * Midgame ad at a break the player chose (next level, restart). `onComplete` runs exactly once,
   * after the ad finished or failed, or at once when no ad may run (no ads in this build, local
   * development without an SDK, cooldown not over). It does not run if another ad is on screen.
   */
  async showMidgameAd(onComplete?: () => void): Promise<InterstitialDecision> {
    if (this.inFlight) return 'skipped';
    let decision: InterstitialDecision = 'skipped';
    const cooledDown = this.now() - this.lastInterstitialAt >= this.policy.interstitialCooldownSeconds * 1000;
    if (this.interstitialsAvailable && cooledDown && !this.rewardedThisLevel) {
      this.deps.analytics?.track('ad_requested', { type: 'interstitial' });
      const result = await this.run<InterstitialResult>('interstitial', (hooks) => this.deps.adapter.showInterstitial(hooks), 'error');
      this.lastInterstitialAt = this.now();
      this.levelsSinceInterstitial = 0;
      this.deps.analytics?.track(result === 'completed' ? 'ad_completed' : 'ad_failed', { type: 'interstitial', result });
      decision = result === 'completed' ? 'shown' : 'not-shown';
    }
    onComplete?.();
    return decision;
  }

  /**
   * Rewarded ad with callbacks. `onReward` runs only when the SDK confirmed a fully watched ad
   * (adFinished); `onFinish` always runs afterwards with the outcome, once the game is resumed.
   */
  async showRewardedAd(onReward: () => void, onFinish?: (result: RewardedAdResult) => void): Promise<RewardedAdResult> {
    const result = await this.showRewarded();
    if (result === 'rewarded') onReward();
    onFinish?.(result);
    return result;
  }

  /** Single-flight runner: pause for the whole request, mute only while the ad plays, always restore. */
  private async run<T>(label: string, call: (hooks: { onAdStarted(): void }) => Promise<T>, onTimeout: T): Promise<T> {
    this.inFlight = true;
    const { pause, setAdAudioMuted } = this.deps;
    pause.add('ADVERTISEMENT');
    let started = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      let startedHook: () => void = () => undefined;
      const timeout = new Promise<T>((resolve) => {
        const arm = (seconds: number): void => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            console.warn(`[ads] ${label} ad timed out`);
            resolve(onTimeout);
          }, seconds * 1000);
        };
        arm(this.policy.startTimeoutSeconds);
        startedHook = () => arm(this.policy.finishTimeoutSeconds);
      });
      const hooks = {
        onAdStarted: (): void => {
          if (started) return;
          started = true;
          setAdAudioMuted(true);
          startedHook();
        },
      };
      let attempt: Promise<T>;
      try {
        attempt = call(hooks);
      } catch (err) {
        console.warn(`[ads] ${label} ad threw`, err);
        attempt = Promise.resolve(onTimeout);
      }
      return await Promise.race([attempt.catch(() => onTimeout), timeout]);
    } finally {
      clearTimeout(timer);
      if (started) setAdAudioMuted(false);
      pause.remove('ADVERTISEMENT');
      this.inFlight = false;
    }
  }
}
