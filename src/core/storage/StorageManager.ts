/**
 * Storage adapter boundary. All persistence goes through a StorageAdapter so a
 * platform-specific implementation (e.g. CrazyGames data module) can be
 * plugged in later without touching game code.
 */
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorageAdapter implements StorageAdapter {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

export class LocalStorageAdapter implements StorageAdapter {
  private fallback = new MemoryStorageAdapter();
  private available: boolean;

  constructor() {
    this.available = LocalStorageAdapter.probe();
  }

  static probe(): boolean {
    try {
      if (typeof localStorage === 'undefined') return false;
      const k = '__pd_probe__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch {
      return false;
    }
  }

  getItem(key: string): string | null {
    if (!this.available) return this.fallback.getItem(key);
    try {
      return localStorage.getItem(key);
    } catch {
      return this.fallback.getItem(key);
    }
  }
  setItem(key: string, value: string): void {
    this.fallback.setItem(key, value);
    if (!this.available) return;
    try {
      localStorage.setItem(key, value);
    } catch {
      /* quota exceeded or privacy mode: keep in-memory copy */
    }
  }
  removeItem(key: string): void {
    this.fallback.removeItem(key);
    if (!this.available) return;
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

/** Typed JSON wrapper around a StorageAdapter with graceful corruption handling. */
export class StorageManager {
  constructor(private adapter: StorageAdapter = new LocalStorageAdapter()) {}

  setAdapter(adapter: StorageAdapter): void {
    this.adapter = adapter;
  }

  read<T>(key: string, validate: (raw: unknown) => T | null): T | null {
    const raw = this.adapter.getItem(key);
    if (raw === null) return null;
    try {
      return validate(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  write(key: string, value: unknown): void {
    try {
      this.adapter.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore serialization failures */
    }
  }

  remove(key: string): void {
    this.adapter.removeItem(key);
  }
}
