// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorageAdapter } from '@/core/storage/StorageManager';
import { readPlatformConfig } from '@/platforms/core/PlatformConfig';
import { CrazyDataStorage, CrazyGamesAdapter } from '@/platforms/crazygames/CrazyGamesAdapter';
import { GameDistributionAdapter, GD_SDK_URL } from '@/platforms/gamedistribution/GameDistributionAdapter';
import { GamePixAdapter } from '@/platforms/gamepix/GamePixAdapter';
import { LocalAdapter } from '@/platforms/local/LocalAdapter';
import { PokiAdapter } from '@/platforms/poki/PokiAdapter';

const hooks = () => {
  const h = { started: 0, onAdStarted: () => void h.started++ };
  return h;
};

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// ---------------------------------------------------------------- CrazyGames
type Cb = { adStarted: () => void; adFinished: () => void; adError: (e: { code: string }) => void };
function fakeCrazy(env = 'crazygames') {
  const calls: string[] = [];
  let settingsListener: ((s: { muteAudio?: boolean }) => void) | null = null;
  const data = new Map<string, string>();
  const sdk = {
    environment: 'uninitialized',
    async init() {
      calls.push('init');
      sdk.environment = env;
    },
    game: {
      loadingStart: () => calls.push('loadingStart'),
      loadingStop: () => calls.push('loadingStop'),
      gameplayStart: () => calls.push('gameplayStart'),
      gameplayStop: () => calls.push('gameplayStop'),
      settings: { muteAudio: false },
      addSettingsChangeListener: (fn: (s: { muteAudio?: boolean }) => void) => (settingsListener = fn),
    },
    ad: {
      next: (cb: Cb) => cb.adFinished(),
      requestAd(type: string, cb: Cb) {
        calls.push(`ad:${type}`);
        sdk.ad.next(cb);
      },
    },
    data: {
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  };
  return { sdk, calls, data, mute: (m: boolean) => settingsListener?.({ muteAudio: m }) };
}

describe('CrazyGamesAdapter', () => {
  it('Basic Launch without the optional SDK never touches the SDK and has no ads', async () => {
    const f = fakeCrazy();
    const a = new CrazyGamesAdapter(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_ENABLE_ADS: 'true' }), () => f.sdk as never);
    await a.initialize();
    a.gameplayStart();
    expect(await a.showRewardedAd(hooks())).toBe('unavailable');
    expect(f.calls).toEqual([]);
    expect(a.capabilities.rewardedAds).toBe(false);
  });

  it('Basic Launch with the optional SDK sends gameplay events but no ads', async () => {
    const f = fakeCrazy();
    const a = new CrazyGamesAdapter(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_SDK: 'true', VITE_ENABLE_ADS: 'true' }), () => f.sdk as never);
    await a.initialize();
    a.gameplayStart();
    expect(await a.showInterstitial(hooks())).toBe('unavailable');
    expect(f.calls).toEqual(['init', 'gameplayStart']);
  });

  it('Full Launch maps ad callbacks; adError never yields a reward', async () => {
    const f = fakeCrazy();
    const a = new CrazyGamesAdapter(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_LAUNCH: 'full', VITE_ENABLE_ADS: 'true' }), () => f.sdk as never);
    await a.initialize();
    expect(a.capabilities).toMatchObject({ rewardedAds: true, interstitialAds: true, cloudSave: true });
    f.sdk.ad.next = (cb) => {
      cb.adStarted();
      cb.adFinished();
    };
    const h = hooks();
    expect(await a.showRewardedAd(h)).toBe('rewarded');
    expect(h.started).toBe(1);
    f.sdk.ad.next = (cb) => cb.adError({ code: 'unfilled' });
    expect(await a.showRewardedAd(hooks())).toBe('unavailable');
    f.sdk.ad.next = (cb) => cb.adError({ code: 'adblock' });
    expect(await a.showRewardedAd(hooks())).toBe('unavailable');
    f.sdk.ad.next = (cb) => {
      cb.adStarted();
      cb.adError({ code: 'other' });
    };
    expect(await a.showRewardedAd(hooks())).toBe('cancelled');
    f.sdk.ad.next = (cb) => cb.adError({ code: 'other' });
    expect(await a.showInterstitial(hooks())).toBe('error');
    f.sdk.ad.next = () => {
      throw new Error('boom');
    };
    expect(await a.showRewardedAd(hooks())).toBe('error');
  });

  it('sends loadingStart only once the SDK is initialised, and loadingStop only after it', async () => {
    const f = fakeCrazy();
    const a = new CrazyGamesAdapter(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_LAUNCH: 'full' }), () => f.sdk as never);
    a.loadingProgress(0); // before init: the SDK is unusable, nothing is sent
    await a.initialize();
    a.loadingProgress(10);
    a.loadingProgress(60);
    await a.loadingFinished();
    expect(f.calls).toEqual(['init', 'loadingStart', 'loadingStop']);
  });

  it('respects the platform mute setting', async () => {
    const f = fakeCrazy();
    const a = new CrazyGamesAdapter(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_LAUNCH: 'full' }), () => f.sdk as never);
    await a.initialize();
    const seen: boolean[] = [];
    a.onMuteChange((m) => seen.push(m));
    f.mute(true);
    expect(a.platformMuted).toBe(true);
    expect(seen).toEqual([true]);
  });

  it('continues without the SDK on a disabled domain or when it is blocked', async () => {
    const f = fakeCrazy('disabled');
    const cfg = readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_LAUNCH: 'full', VITE_ENABLE_ADS: 'true' });
    const a = new CrazyGamesAdapter(cfg, () => f.sdk as never);
    await a.initialize();
    a.gameplayStart();
    expect(a.sdkStatus).toBe('absent');
    expect(await a.showRewardedAd(hooks())).toBe('unavailable');
    expect(f.calls).toEqual(['init']);
    const blocked = new CrazyGamesAdapter(cfg, () => undefined);
    await blocked.initialize();
    expect(blocked.sdkStatus).toBe('absent');
  });

  it('Full Launch storage uses the data module and migrates existing local saves once', async () => {
    const f = fakeCrazy();
    localStorage.setItem('puzzle-dimensions:shadow-bridge:v1', '{"levels":1}');
    const a = new CrazyGamesAdapter(readPlatformConfig({ VITE_PLATFORM: 'crazygames', VITE_CRAZYGAMES_LAUNCH: 'full' }), () => f.sdk as never);
    await a.initialize();
    const s = a.createStorage(['puzzle-dimensions:shadow-bridge:v1', 'puzzle-dimensions:shadow-bridge:settings:v1']);
    expect(f.data.get('puzzle-dimensions:shadow-bridge:v1')).toBe('{"levels":1}');
    s.setItem('puzzle-dimensions:shadow-bridge:v1', '{"levels":2}');
    expect(f.data.get('puzzle-dimensions:shadow-bridge:v1')).toBe('{"levels":2}');
    localStorage.clear();
  });

  it('mirrors every write to local storage and treats missing cloud values as null', () => {
    const local = new MemoryStorageAdapter();
    const cloud = new Map<string, string>();
    const data = {
      getItem: (k: string) => cloud.get(k) as unknown as string | null, // undefined for a fresh player
      setItem: (k: string, v: string) => void cloud.set(k, v),
      removeItem: (k: string) => void cloud.delete(k),
    };
    const s = new CrazyDataStorage(data, local, ['k']);
    expect(s.getItem('k')).toBeNull();
    s.setItem('k', 'v');
    expect(cloud.get('k')).toBe('v');
    expect(local.getItem('k')).toBe('v');
    s.removeItem('k');
    expect(cloud.has('k')).toBe(false);
    expect(local.getItem('k')).toBeNull();
  });

  it('falls back to local storage when the data module is disabled', () => {
    const local = new MemoryStorageAdapter();
    local.setItem('k', 'v');
    const throwing = {
      getItem: () => {
        throw new Error('dataModuleDisabled');
      },
      setItem: () => {
        throw new Error('dataModuleDisabled');
      },
      removeItem: () => undefined,
    };
    const s = new CrazyDataStorage(throwing, local, ['k']);
    expect(s.getItem('k')).toBe('v');
    s.setItem('k', 'w');
    expect(local.getItem('k')).toBe('w');
  });
});

// ---------------------------------------------------------------- GamePix
function fakeGamePix() {
  const calls: string[] = [];
  const handlers: Record<string, () => void> = {};
  const sdk = {
    lifecycle: {
      loading: (p: number) => calls.push(`loading:${p}`),
      loaded: async () => void calls.push('loaded'),
      gameStart: () => (calls.push('gameStart'), true),
    },
    ads: {
      result: { success: true } as { success: boolean; message?: string },
      interstitial: async () => (calls.push('interstitial'), sdk.ads.result),
      reward: async () => (calls.push('reward'), sdk.ads.result),
    },
    events: { on: (n: string, fn: () => void) => void (handlers[n] = fn), off: () => undefined },
    happyMoment: () => calls.push('happy'),
  };
  return { sdk, calls, handlers };
}

describe('GamePixAdapter', () => {
  const cfg = readPlatformConfig({ VITE_PLATFORM: 'gamepix', VITE_ENABLE_ADS: 'true' });

  it('follows the manual lifecycle and refuses ads before loaded()', async () => {
    const f = fakeGamePix();
    const a = new GamePixAdapter(cfg, () => f.sdk as never);
    await a.initialize();
    a.loadingProgress(0);
    a.loadingProgress(30);
    a.loadingProgress(20); // never decreases
    expect(await a.showRewardedAd(hooks())).toBe('unavailable');
    a.gameplayStart(); // before loaded: ignored
    await a.loadingFinished();
    a.loadingProgress(90); // after loaded: ignored
    a.gameplayStart();
    a.gameplayStart(); // gameStart only once
    expect(f.calls).toEqual(['loading:0', 'loading:30', 'loaded', 'gameStart']);
  });

  it('rewards only on success: true', async () => {
    const f = fakeGamePix();
    const a = new GamePixAdapter(cfg, () => f.sdk as never);
    await a.initialize();
    await a.loadingFinished();
    expect(await a.showRewardedAd(hooks())).toBe('rewarded');
    f.sdk.ads.result = { success: false, message: 'Reward ad superseded by a new request' };
    expect(await a.showRewardedAd(hooks())).toBe('cancelled');
    f.sdk.ads.result = undefined as never;
    expect(await a.showRewardedAd(hooks())).toBe('error');
  });

  it('forwards pause / resume events and works without the SDK', async () => {
    const f = fakeGamePix();
    const a = new GamePixAdapter(cfg, () => f.sdk as never);
    await a.initialize();
    const seen: string[] = [];
    a.onPause(() => seen.push('pause'));
    a.onResume(() => seen.push('resume'));
    f.handlers.pause();
    f.handlers.pause();
    f.handlers.resume();
    expect(seen).toEqual(['pause', 'pause', 'resume']);
    const none = new GamePixAdapter(cfg, () => undefined);
    await none.initialize();
    await none.loadingFinished();
    expect(none.sdkStatus).toBe('absent');
    expect(await none.showRewardedAd(hooks())).toBe('unavailable');
  });
});

// ---------------------------------------------------------------- Poki
describe('PokiAdapter', () => {
  const cfg = readPlatformConfig({ VITE_PLATFORM: 'poki', VITE_ENABLE_ADS: 'true' });
  function fakePoki() {
    const calls: string[] = [];
    const sdk = {
      initResult: Promise.resolve() as Promise<unknown>,
      rewardedResult: true,
      init: () => (calls.push('init'), sdk.initResult),
      gameLoadingFinished: () => calls.push('loadingFinished'),
      gameplayStart: () => calls.push('gameplayStart'),
      gameplayStop: () => calls.push('gameplayStop'),
      commercialBreak: async (before?: () => void) => (before?.(), calls.push('commercialBreak')),
      rewardedBreak: async (before?: () => void) => (before?.(), sdk.rewardedResult),
    };
    return { sdk, calls };
  }

  it('maps lifecycle calls and rewards only on true', async () => {
    const f = fakePoki();
    const a = new PokiAdapter(cfg, () => f.sdk as never);
    await a.initialize();
    await a.loadingFinished();
    a.gameplayStart();
    a.gameplayStop();
    expect(f.calls).toEqual(['init', 'loadingFinished', 'gameplayStart', 'gameplayStop']);
    expect(await a.showRewardedAd(hooks())).toBe('rewarded');
    f.sdk.rewardedResult = false;
    expect(await a.showRewardedAd(hooks())).toBe('cancelled');
    expect(await a.showInterstitial(hooks())).toBe('completed');
  });

  it('loads the game anyway when init rejects (ad blocker)', async () => {
    const f = fakePoki();
    f.sdk.initResult = Promise.reject(new Error('blocked'));
    const a = new PokiAdapter(cfg, () => f.sdk as never);
    await expect(a.initialize()).resolves.toBeUndefined();
    const missing = new PokiAdapter(cfg, () => undefined);
    await missing.initialize();
    expect(missing.sdkStatus).toBe('absent');
    expect(await missing.showRewardedAd(hooks())).toBe('unavailable');
  });
});

// ---------------------------------------------------------------- GameDistribution
describe('GameDistributionAdapter', () => {
  function setup(gameId = 'abc123', opts: { rewardedImpl?: (a: GameDistributionAdapter) => Promise<unknown> } = {}) {
    const injected: string[] = [];
    const ref: { adapter: GameDistributionAdapter | null } = { adapter: null };
    const sdk = {
      showAd: vi.fn((type?: string) => (type === 'rewarded' && opts.rewardedImpl ? opts.rewardedImpl(ref.adapter!) : Promise.resolve())),
      preloadAd: vi.fn(() => Promise.resolve()),
    };
    const adapter = new GameDistributionAdapter(readPlatformConfig({ VITE_PLATFORM: 'gamedistribution', VITE_ENABLE_ADS: 'true', VITE_GD_GAME_ID: gameId }), {
      getSdk: () => sdk as never,
      inject: (src) => {
        injected.push(src);
        queueMicrotask(() => window.GD_OPTIONS?.onEvent({ name: 'SDK_READY' }));
      },
    });
    ref.adapter = adapter;
    return { adapter, sdk, injected };
  }

  it('does not load the SDK without a configured game id', async () => {
    const { adapter, injected } = setup('');
    await adapter.initialize();
    expect(injected).toEqual([]);
    expect(adapter.sdkStatus).toBe('absent');
    expect(await adapter.showRewardedAd(hooks())).toBe('unavailable');
  });

  it('injects the official loader with GD_OPTIONS.gameId', async () => {
    const { adapter, injected } = setup('abc123');
    await adapter.initialize();
    expect(injected).toEqual([GD_SDK_URL]);
    expect(window.GD_OPTIONS?.gameId).toBe('abc123');
    expect(adapter.sdkStatus).toBe('ready');
  });

  it('rewards only after SDK_REWARDED_WATCH_COMPLETE for this request', async () => {
    const { adapter } = setup('abc123', {
      rewardedImpl: async (a) => {
        a.handleEvent({ name: 'SDK_GAME_PAUSE' });
        a.handleEvent({ name: 'SDK_REWARDED_WATCH_COMPLETE' });
        a.handleEvent({ name: 'SDK_GAME_START' });
      },
    });
    await adapter.initialize();
    const h = hooks();
    expect(await adapter.showRewardedAd(h)).toBe('rewarded');
    expect(h.started).toBe(1);
  });

  it('gives no reward when the promise resolves without the completion event or rejects', async () => {
    vi.useFakeTimers();
    let mode: 'quiet' | 'reject' = 'quiet';
    const { adapter } = setup('abc123', {
      rewardedImpl: async (a) => {
        a.handleEvent({ name: 'SDK_GAME_PAUSE' });
        if (mode === 'reject') throw new Error('no fill');
      },
    });
    const init = adapter.initialize();
    await vi.runAllTimersAsync();
    await init;
    const p1 = adapter.showRewardedAd(hooks());
    await vi.advanceTimersByTimeAsync(1500);
    expect(await p1).toBe('cancelled');
    mode = 'reject';
    expect(await adapter.showRewardedAd(hooks())).toBe('cancelled');
  });

  it('forwards SDK_GAME_PAUSE / SDK_GAME_START as platform pause / resume', async () => {
    const { adapter } = setup();
    await adapter.initialize();
    const seen: string[] = [];
    adapter.onPause(() => seen.push('pause'));
    adapter.onResume(() => seen.push('resume'));
    adapter.handleEvent({ name: 'SDK_GAME_PAUSE' });
    adapter.handleEvent({ name: 'SDK_GAME_START' });
    expect(seen).toEqual(['pause', 'resume']);
  });
});

// ---------------------------------------------------------------- Local simulator
describe('LocalAdapter (development simulator)', () => {
  it('produces every outcome on demand', async () => {
    vi.useFakeTimers();
    const a = new LocalAdapter(readPlatformConfig({ VITE_PLATFORM: 'local' }));
    a.sim.adSeconds = 0.01;
    for (const r of ['rewarded', 'cancelled', 'unavailable', 'error'] as const) {
      a.sim.rewarded = r;
      const p = a.showRewardedAd(hooks());
      await vi.runAllTimersAsync();
      expect(await p).toBe(r);
    }
    expect(document.querySelector('.sb-sim-ad')).toBeNull();
  });
});
