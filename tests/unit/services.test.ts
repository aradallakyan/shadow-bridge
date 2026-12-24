import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseAdapter } from '@/platforms/core/BaseAdapter';
import { capabilities } from '@/platforms/core/PlatformCapabilities';
import { adsAllowed, readPlatformConfig } from '@/platforms/core/PlatformConfig';
import type { AdLifecycleHooks, InterstitialResult, RewardedAdResult } from '@/platforms/core/PlatformTypes';
import { AdService } from '@/services/AdService';
import { AnalyticsService, DevConsoleAnalyticsProvider, createAnalytics } from '@/services/AnalyticsService';
import { LifecycleService } from '@/services/LifecycleService';
import { PauseManager } from '@/services/PauseManager';

class FakeAdapter extends BaseAdapter {
  readonly name = 'web' as const;
  calls: string[] = [];
  rewarded: () => Promise<RewardedAdResult> = async () => 'rewarded';
  interstitial: () => Promise<InterstitialResult> = async () => 'completed';
  startAd = true;
  constructor() {
    super(readPlatformConfig({ VITE_PLATFORM: 'web' }));
    this.capabilities = capabilities({ interstitialAds: true, rewardedAds: true });
  }
  override gameplayStart(): void {
    this.calls.push('start');
  }
  override gameplayStop(): void {
    this.calls.push('stop');
  }
  override async showInterstitial(hooks: AdLifecycleHooks): Promise<InterstitialResult> {
    this.calls.push('interstitial');
    if (this.startAd) hooks.onAdStarted();
    return this.interstitial();
  }
  override async showRewardedAd(hooks: AdLifecycleHooks): Promise<RewardedAdResult> {
    this.calls.push('rewarded');
    if (this.startAd) hooks.onAdStarted();
    return this.rewarded();
  }
}

describe('PauseManager', () => {
  it('stays paused until every reason is cleared and ignores duplicates', () => {
    const p = new PauseManager();
    const seen: number[] = [];
    p.onChange((r) => seen.push(r.size));
    p.add('USER_PAUSE');
    p.add('ADVERTISEMENT');
    p.add('ADVERTISEMENT');
    expect(p.paused).toBe(true);
    expect(p.blocked).toBe(true);
    p.remove('ADVERTISEMENT');
    expect(p.paused).toBe(true);
    expect(p.blocked).toBe(false);
    p.remove('USER_PAUSE');
    p.remove('USER_PAUSE');
    expect(p.paused).toBe(false);
    expect(seen).toEqual([1, 2, 1, 0]);
  });
});

describe('LifecycleService', () => {
  it('sends gameplayStart/Stop only on real changes and stops during pauses', () => {
    const a = new FakeAdapter();
    const pause = new PauseManager();
    const l = new LifecycleService(a, pause);
    l.setPlaying(true);
    l.setPlaying(true);
    pause.add('ADVERTISEMENT');
    pause.add('USER_PAUSE');
    pause.remove('ADVERTISEMENT');
    pause.remove('USER_PAUSE');
    l.setPlaying(false);
    l.setPlaying(false);
    expect(a.calls).toEqual(['start', 'stop', 'start', 'stop']);
  });

  it('does not send gameplayStop when only the tab is hidden', () => {
    const a = new FakeAdapter();
    const pause = new PauseManager();
    const l = new LifecycleService(a, pause);
    l.setPlaying(true);
    pause.add('DOCUMENT_HIDDEN');
    pause.remove('DOCUMENT_HIDDEN');
    expect(a.calls).toEqual(['start']);
  });
});

describe('AdService', () => {
  let now = 0;
  let a: FakeAdapter;
  let pause: PauseManager;
  let muted: boolean[];
  const make = (adsEnabled = true) => new AdService({ adapter: a, pause, adsEnabled, now: () => now, setAdAudioMuted: (m) => muted.push(m) });
  const ctx = (completedLevelIndex: number, tutorialActive = false) => ({ completedLevelIndex, tutorialActive });
  const complete = (s: AdService, n: number) => {
    for (let i = 0; i < n; i++) s.noteLevelCompleted();
  };

  beforeEach(() => {
    now = 0;
    a = new FakeAdapter();
    pause = new PauseManager();
    muted = [];
  });
  afterEach(() => vi.useRealTimers());

  it('showMidgameAd always continues, and plays an ad only after the cooldown', async () => {
    const s = make();
    let done = 0;
    expect(await s.showMidgameAd(() => done++)).toBe('skipped');
    expect(done).toBe(1);
    now += 181_000;
    expect(await s.showMidgameAd(() => done++)).toBe('shown');
    expect(done).toBe(2);
    expect(pause.blocked).toBe(false);
    const off = make(false);
    expect(await off.showMidgameAd(() => done++)).toBe('skipped');
    expect(done).toBe(3);
  });

  it('showRewardedAd grants the reward only for a completed ad', async () => {
    const s = make();
    const log: string[] = [];
    await s.showRewardedAd(() => log.push('reward'), (r) => log.push(r));
    a.rewarded = async () => 'cancelled';
    await s.showRewardedAd(() => log.push('reward'), (r) => log.push(r));
    expect(log).toEqual(['reward', 'rewarded', 'cancelled']);
    expect(pause.blocked).toBe(false);
  });

  it('never shows ads when the build disables them', async () => {
    const s = make(false);
    now = 10 * 60_000;
    complete(s, 10);
    expect(await s.maybeShowInterstitial(ctx(8))).toBe('skipped');
    expect(await s.showRewarded()).toBe('unavailable');
    expect(a.calls).toEqual([]);
  });

  it('keeps the first levels and the tutorial ad-free', async () => {
    const s = make();
    now = 10 * 60_000;
    complete(s, 10);
    expect(s.interstitialBlocker(ctx(0))).toBe('early-level');
    expect(s.interstitialBlocker(ctx(2))).toBe('early-level');
    expect(s.interstitialBlocker(ctx(5, true))).toBe('tutorial');
    expect(s.interstitialBlocker(ctx(3))).toBeNull();
  });

  it('enforces the 180 s cooldown (from session start) and one ad per 4 completed levels', async () => {
    const s = make();
    complete(s, 4);
    now = 179_000;
    expect(s.interstitialBlocker(ctx(5))).toBe('cooldown');
    now = 180_000;
    expect(await s.maybeShowInterstitial(ctx(5))).toBe('shown');
    complete(s, 3);
    now += 10 * 60_000;
    expect(s.interstitialBlocker(ctx(8))).toBe('level-spacing');
    complete(s, 1);
    expect(s.interstitialBlocker(ctx(9))).toBeNull();
    now += 1000;
    await s.maybeShowInterstitial(ctx(9));
    complete(s, 4);
    expect(s.interstitialBlocker(ctx(13))).toBe('cooldown');
  });

  it('counts an unfilled interstitial as a used opportunity', async () => {
    const s = make();
    a.interstitial = async () => 'unavailable';
    complete(s, 4);
    now = 200_000;
    expect(await s.maybeShowInterstitial(ctx(4))).toBe('not-shown');
    complete(s, 1);
    expect(s.interstitialBlocker(ctx(5))).toBe('level-spacing');
  });

  it('grants a reward only for a confirmed rewarded result', async () => {
    const s = make();
    for (const r of ['cancelled', 'unavailable', 'error'] as RewardedAdResult[]) {
      a.rewarded = async () => r;
      expect(await s.showRewarded()).toBe(r);
    }
    a.rewarded = async () => 'garbage' as RewardedAdResult;
    expect(await s.showRewarded()).toBe('error');
    a.rewarded = async () => {
      throw new Error('sdk exploded');
    };
    expect(await s.showRewarded()).toBe('error');
    a.rewarded = async () => 'rewarded';
    expect(await s.showRewarded()).toBe('rewarded');
  });

  it('pauses for the whole request, mutes only while the ad plays, and always restores', async () => {
    const s = make();
    let resolve!: (r: RewardedAdResult) => void;
    a.rewarded = () => new Promise((r) => (resolve = r));
    const p = s.showRewarded();
    expect(pause.has('ADVERTISEMENT')).toBe(true);
    expect(muted).toEqual([true]);
    resolve('cancelled');
    await p;
    expect(pause.paused).toBe(false);
    expect(muted).toEqual([true, false]);

    a.startAd = false;
    a.rewarded = async () => 'unavailable';
    await s.showRewarded();
    expect(muted).toEqual([true, false]); // no ad started: audio was never touched
  });

  it('refuses overlapping requests', async () => {
    const s = make();
    let resolve!: (r: RewardedAdResult) => void;
    a.rewarded = () => new Promise((r) => (resolve = r));
    const first = s.showRewarded();
    expect(s.busy).toBe(true);
    expect(await s.showRewarded()).toBe('unavailable');
    now = 10 * 60_000;
    complete(s, 10);
    expect(await s.maybeShowInterstitial(ctx(9))).toBe('skipped');
    resolve('rewarded');
    expect(await first).toBe('rewarded');
    expect(a.calls.filter((c) => c === 'rewarded')).toHaveLength(1);
  });

  it('recovers from an SDK that never answers', async () => {
    vi.useFakeTimers();
    const s = make();
    a.startAd = false;
    a.rewarded = () => new Promise(() => undefined);
    const p = s.showRewarded();
    await vi.advanceTimersByTimeAsync(21_000);
    expect(await p).toBe('error');
    expect(pause.paused).toBe(false);
    expect(s.busy).toBe(false);
  });

  it('recovers from an ad that started but never finishes, and unmutes', async () => {
    vi.useFakeTimers();
    const s = make();
    a.rewarded = () => new Promise(() => undefined); // onAdStarted fired, then silence
    const p = s.showRewarded();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.busy).toBe(true); // a long genuine ad is never cut short early
    await vi.advanceTimersByTimeAsync(100_000);
    expect(await p).toBe('error');
    expect(muted).toEqual([true, false]);
    expect(pause.paused).toBe(false);
  });

  it('does not combine a rewarded ad and an interstitial on the same level transition', async () => {
    const s = make();
    now = 10 * 60_000;
    complete(s, 8);
    s.noteLevelStarted();
    await s.showRewarded();
    expect(s.interstitialBlocker(ctx(8))).toBe('rewarded-this-level');
  });
});

describe('PlatformConfig', () => {
  it('only allows ads where the launch configuration permits them', () => {
    expect(adsAllowed(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_ENABLE_ADS: 'true' }))).toBe(false);
    expect(adsAllowed(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_ENABLE_ADS: 'true', VITE_CRAZYGAMES_LAUNCH: 'full' }))).toBe(true);
    expect(adsAllowed(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_LAUNCH: 'full' }))).toBe(false);
    expect(adsAllowed(readPlatformConfig({ VITE_PLATFORM: 'itch', VITE_ENABLE_ADS: 'true' }))).toBe(false);
    expect(adsAllowed(readPlatformConfig({ VITE_PLATFORM: 'poki', VITE_ENABLE_ADS: 'true' }))).toBe(true);
    expect(readPlatformConfig({}).platform).toBe('local');
    expect(readPlatformConfig({ VITE_PLATFORM: 'evil' }).platform).toBe('local');
    expect(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_LAUNCH: 'full' }).crazygamesSdk).toBe(true);
  });
});

describe('AnalyticsService', () => {
  it('is a no-op in production and never throws', () => {
    expect(createAnalytics({ dev: false, enabled: true }).providerName).toBe('noop');
    expect(createAnalytics({ dev: true, enabled: false }).providerName).toBe('noop');
    expect(createAnalytics({ dev: true, enabled: true }).providerName).toBe('dev-console');
    const broken = new AnalyticsService({
      name: 'broken',
      track: () => {
        throw new Error('x');
      },
    });
    expect(() => broken.track('level_started', { level: 'a' })).not.toThrow();
    const dev = new DevConsoleAnalyticsProvider();
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    new AnalyticsService(dev).track('hint_used', { level: 'x' });
    expect(dev.log).toEqual([{ event: 'hint_used', params: { level: 'x' } }]);
  });
});
