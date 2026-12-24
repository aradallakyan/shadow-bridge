/** What the current platform build can do. Capabilities may widen after initialize() succeeds. */
export interface PlatformCapabilities {
  interstitialAds: boolean;
  rewardedAds: boolean;
  /** Progress is stored by the platform (synchronised across devices / sessions), not only in this browser. */
  cloudSave: boolean;
  analytics: boolean;
  authentication: boolean;
  /** The game may offer its own full-screen toggle (portals with their own button keep this false). */
  fullscreen: boolean;
  /** The platform can tell the game to mute (e.g. CrazyGames muteAudio). */
  platformMute: boolean;
}

export const NO_CAPABILITIES: PlatformCapabilities = Object.freeze({
  interstitialAds: false,
  rewardedAds: false,
  cloudSave: false,
  analytics: false,
  authentication: false,
  fullscreen: false,
  platformMute: false,
});

export function capabilities(over: Partial<PlatformCapabilities>): PlatformCapabilities {
  return { ...NO_CAPABILITIES, ...over };
}
