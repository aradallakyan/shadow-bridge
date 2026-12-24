import { LocalStorageAdapter, type StorageAdapter } from '@/core/storage/StorageManager';
import type { IPlatformAdapter } from './IPlatformAdapter';
import { NO_CAPABILITIES, type PlatformCapabilities } from './PlatformCapabilities';
import type { PlatformConfig } from './PlatformConfig';
import type { AdLifecycleHooks, InterstitialResult, PlatformName, RewardedAdResult, SdkStatus, Unsubscribe } from './PlatformTypes';

/** A tiny typed listener set. */
export class Listeners<T extends unknown[]> {
  private set = new Set<(...args: T) => void>();
  add(fn: (...args: T) => void): Unsubscribe {
    this.set.add(fn);
    return () => this.set.delete(fn);
  }
  emit(...args: T): void {
    for (const fn of [...this.set]) {
      try {
        fn(...args);
      } catch (err) {
        console.error('[platform] listener failed', err);
      }
    }
  }
  clear(): void {
    this.set.clear();
  }
}

/** Runs a platform call, logging instead of throwing: an SDK error must never break the game. */
export function guard<T>(label: string, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (err) {
    console.warn(`[platform] ${label} failed`, err);
    return fallback;
  }
}

/**
 * Shared behaviour for adapters: no-op lifecycle, no ads, browser localStorage
 * (the existing save keys, so progress carries over), listener plumbing.
 * Platform adapters override only what their SDK provides.
 */
export abstract class BaseAdapter implements IPlatformAdapter {
  abstract readonly name: PlatformName;
  capabilities: PlatformCapabilities = NO_CAPABILITIES;
  sdkStatus: SdkStatus = 'not-required';
  platformMuted = false;
  protected readonly pauseListeners = new Listeners<[]>();
  protected readonly resumeListeners = new Listeners<[]>();
  protected readonly muteListeners = new Listeners<[boolean]>();
  private storage: StorageAdapter | null = null;

  constructor(protected readonly config: PlatformConfig) {}

  async initialize(): Promise<void> {}
  loadingProgress(_progress: number): void {}
  async loadingFinished(): Promise<void> {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  happyMoment(): void {}
  reportProgress(_percent: number): void {}

  async showInterstitial(_hooks: AdLifecycleHooks): Promise<InterstitialResult> {
    return 'unavailable';
  }
  async showRewardedAd(_hooks: AdLifecycleHooks): Promise<RewardedAdResult> {
    return 'unavailable';
  }

  onPause(callback: () => void): Unsubscribe {
    return this.pauseListeners.add(callback);
  }
  onResume(callback: () => void): Unsubscribe {
    return this.resumeListeners.add(callback);
  }
  onMuteChange(callback: (muted: boolean) => void): Unsubscribe {
    return this.muteListeners.add(callback);
  }

  createStorage(_knownKeys: readonly string[]): StorageAdapter {
    this.storage ??= new LocalStorageAdapter();
    return this.storage;
  }
  async getStorage(key: string): Promise<string | null> {
    return this.storageOrDefault().getItem(key);
  }
  async setStorage(key: string, value: string): Promise<void> {
    this.storageOrDefault().setItem(key, value);
  }
  async removeStorage(key: string): Promise<void> {
    this.storageOrDefault().removeItem(key);
  }

  dispose(): void {
    this.pauseListeners.clear();
    this.resumeListeners.clear();
    this.muteListeners.clear();
  }

  /** Replaces the default localStorage backend (e.g. with the CrazyGames data module). */
  protected useStorage(storage: StorageAdapter): void {
    this.storage = storage;
  }
  private storageOrDefault(): StorageAdapter {
    return this.storage ?? this.createStorage([]);
  }
}
