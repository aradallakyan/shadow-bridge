export type PlatformName = 'crazygames' | 'gamepix' | 'poki' | 'gamedistribution' | 'itch' | 'web' | 'local';

/** Outcome of a rewarded ad. Only 'rewarded' may ever grant a reward. */
export type RewardedAdResult = 'rewarded' | 'cancelled' | 'unavailable' | 'error';

/** Outcome of an interstitial (midgame / commercial break) ad. 'completed' also covers "the platform decided not to show one". */
export type InterstitialResult = 'completed' | 'unavailable' | 'error';

/** How far the platform SDK got. 'absent' = no SDK on this build or it was blocked; the game always keeps running. */
export type SdkStatus = 'not-required' | 'absent' | 'initializing' | 'ready' | 'failed' | 'mock';

/** Callbacks an adapter fires while an ad runs. Each fires at most once per ad (AdService enforces it). */
export interface AdLifecycleHooks {
  /** The ad is actually playing: mute audio. */
  onAdStarted(): void;
}

export type Unsubscribe = () => void;
