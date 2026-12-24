import { STORAGE_PREFIX, STORAGE_VERSION } from '../utils/Constants';
import { EventEmitter } from '../utils/EventEmitter';
import type { StorageManager } from './StorageManager';

export interface Settings {
  sfxEnabled: boolean;
  musicEnabled: boolean;
  sfxVolume: number;
  musicVolume: number;
  reducedMotion: boolean;
  highContrast: boolean;
  showDpad: boolean;
  quality: 'auto' | 'low' | 'high';
}

const DEFAULTS: Settings = {
  sfxEnabled: true,
  musicEnabled: true,
  sfxVolume: 0.8,
  musicVolume: 0.35,
  reducedMotion: false,
  highContrast: false,
  showDpad: true,
  quality: 'auto',
};

function sanitize(raw: unknown): Settings | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Settings>;
  const num = (v: unknown, d: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
  const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
  return {
    sfxEnabled: bool(r.sfxEnabled, DEFAULTS.sfxEnabled),
    musicEnabled: bool(r.musicEnabled, DEFAULTS.musicEnabled),
    sfxVolume: num(r.sfxVolume, DEFAULTS.sfxVolume),
    musicVolume: num(r.musicVolume, DEFAULTS.musicVolume),
    reducedMotion: bool(r.reducedMotion, DEFAULTS.reducedMotion),
    highContrast: bool(r.highContrast, DEFAULTS.highContrast),
    showDpad: bool(r.showDpad, DEFAULTS.showDpad),
    quality: r.quality === 'low' || r.quality === 'high' ? r.quality : 'auto',
  };
}

export function settingsKey(scope: string): string {
  return `${STORAGE_PREFIX}:${scope}:settings:${STORAGE_VERSION}`;
}

/** Shared user preferences (sound, music, accessibility). */
export class SettingsStore extends EventEmitter<{ change: Settings }> {
  private data: Settings;
  readonly key: string;

  constructor(
    private readonly storage: StorageManager,
    scope: string,
  ) {
    super();
    this.key = settingsKey(scope);
    this.data = storage.read(this.key, sanitize) ?? { ...DEFAULTS };
    if (typeof matchMedia !== 'undefined' && !storage.read(this.key, sanitize)) {
      try {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.data.reducedMotion = true;
      } catch {
        /* ignore */
      }
    }
  }

  get current(): Settings {
    return this.data;
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (this.data[key] === value) return;
    this.data = { ...this.data, [key]: value };
    this.storage.write(this.key, this.data);
    this.emit('change', this.data);
  }

  toggle(key: 'sfxEnabled' | 'musicEnabled' | 'reducedMotion' | 'highContrast' | 'showDpad'): boolean {
    this.set(key, !this.data[key]);
    return this.data[key];
  }
}
