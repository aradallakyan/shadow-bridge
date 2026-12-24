/**
 * Gameplay analytics. Events carry only gameplay facts (level ids, counts,
 * ad outcomes): never personal data, identifiers or free text.
 *
 * Production builds use the Noop provider. No third-party tracking script is
 * ever loaded by this service; platform SDKs already measure what they need
 * from the lifecycle events. The DevConsole provider is for local development.
 */
export type AnalyticsEvent =
  | 'game_loaded'
  | 'level_started'
  | 'level_completed'
  | 'level_restarted'
  | 'undo_used'
  | 'hint_used'
  | 'ad_requested'
  | 'ad_completed'
  | 'ad_failed'
  | 'reward_granted';

export type AnalyticsParams = Record<string, string | number | boolean>;

export interface AnalyticsProvider {
  readonly name: string;
  track(event: AnalyticsEvent, params: AnalyticsParams): void;
}

export class NoopAnalyticsProvider implements AnalyticsProvider {
  readonly name = 'noop';
  track(): void {}
}

export class DevConsoleAnalyticsProvider implements AnalyticsProvider {
  readonly name = 'dev-console';
  readonly log: { event: AnalyticsEvent; params: AnalyticsParams }[] = [];
  track(event: AnalyticsEvent, params: AnalyticsParams): void {
    this.log.push({ event, params });
    if (this.log.length > 200) this.log.shift();
    console.debug(`[analytics] ${event}`, params);
  }
}

export class AnalyticsService {
  constructor(private readonly provider: AnalyticsProvider = new NoopAnalyticsProvider()) {}

  get providerName(): string {
    return this.provider.name;
  }

  track(event: AnalyticsEvent, params: AnalyticsParams = {}): void {
    try {
      this.provider.track(event, params);
    } catch {
      /* analytics must never affect the game */
    }
  }
}

/** DevConsole only in development builds with VITE_ENABLE_ANALYTICS=true; Noop otherwise. */
export function createAnalytics(opts: { dev: boolean; enabled: boolean }): AnalyticsService {
  return new AnalyticsService(opts.dev && opts.enabled ? new DevConsoleAnalyticsProvider() : new NoopAnalyticsProvider());
}
