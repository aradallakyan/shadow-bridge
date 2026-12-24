import type { PlatformName } from './PlatformTypes';

/**
 * Public, build-time configuration (VITE_* variables, see .env.<platform>).
 * Everything here ends up in the client bundle: never put secrets in it.
 */
export interface PlatformConfig {
  platform: PlatformName;
  gameName: string;
  version: string;
  /** Master switch for ads. Off by default; a platform build turns it on in its .env file. */
  adsEnabled: boolean;
  analyticsEnabled: boolean;
  crazygamesLaunch: 'basic' | 'full';
  /** Basic Launch only: load the optional CrazyGames SDK for gameplay events (no ads). */
  crazygamesSdk: boolean;
  /** Public GameDistribution game id ("game hash"); empty when not configured. */
  gdGameId: string;
  dev: boolean;
}

type Env = Record<string, string | boolean | undefined>;

const PLATFORM_NAMES: readonly PlatformName[] = ['crazygames', 'gamepix', 'poki', 'gamedistribution', 'itch', 'web', 'local'];

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const bool = (v: unknown, d: boolean): boolean => (v === 'true' || v === true ? true : v === 'false' || v === false ? false : d);

/** Reads the configuration from an env object (import.meta.env in the game, a plain object in tests). */
export function readPlatformConfig(env: Env): PlatformConfig {
  const p = str(env.VITE_PLATFORM, 'local');
  const platform = (PLATFORM_NAMES as readonly string[]).includes(p) ? (p as PlatformName) : 'local';
  const launch = str(env.VITE_CRAZYGAMES_LAUNCH, 'basic') === 'full' ? 'full' : 'basic';
  return {
    platform,
    gameName: str(env.VITE_GAME_NAME, 'Shadow Bridge'),
    version: str(env.VITE_APP_VERSION, '0.0.0'),
    adsEnabled: bool(env.VITE_ENABLE_ADS, false),
    analyticsEnabled: bool(env.VITE_ENABLE_ANALYTICS, false),
    crazygamesLaunch: launch,
    crazygamesSdk: launch === 'full' || bool(env.VITE_CRAZYGAMES_SDK, false),
    gdGameId: str(env.VITE_GD_GAME_ID).trim(),
    dev: bool(env.DEV, false),
  };
}

/**
 * Ads run only when the build enables them AND the launch configuration allows them:
 * CrazyGames Basic Launch never shows ads (the portal disables them anyway), and the
 * development-only local platform shows simulated ads only.
 */
export function adsAllowed(config: PlatformConfig): boolean {
  if (!config.adsEnabled) return false;
  if (config.platform === 'crazygames' && config.crazygamesLaunch !== 'full') return false;
  if (config.platform === 'itch' || config.platform === 'web') return false;
  return true;
}

/** The configuration this bundle was built with. */
export function currentPlatformConfig(): PlatformConfig {
  return readPlatformConfig({ ...(import.meta.env as Env), VITE_APP_VERSION: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' });
}
