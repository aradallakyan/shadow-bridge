# Monetization rules

All ad decisions are made in one place: `src/services/AdService.ts`. Adapters only play an ad
when asked.

## When ads can appear

| Rule | Value |
|---|---|
| Ads enabled at all | only if `VITE_ENABLE_ADS=true` **and** the platform allows it (`adsAllowed()`): never on CrazyGames Basic Launch, itch.io or web |
| Interstitial placement | only at the "Next level" transition after a win; never during a puzzle or on menu buttons |
| Ad-free start | no interstitial while the tutorial is pending or after any of the first 3 levels |
| Cooldown | at least 180 s between interstitials, counted from session start |
| Spacing | at most one interstitial per 4 completed levels |
| Rewarded and interstitial together | never on the same level transition |
| Overlap | one ad at a time; further requests are refused while one runs |
| Stuck SDK | if an ad never starts within 20 s, or never ends within 150 s, the game recovers by itself |

An interstitial opportunity that ends with no fill still counts as used, so the player isn't
asked again at the next level.

## Rewarded ads

* **Reward:** extra hints beyond the free ones (2 per level). Hints are optional help; every
  level can be solved without them.
* The reward is granted **only** when the adapter returns `'rewarded'`, which happens only when
  the SDK explicitly confirms completion:

  | Platform | Signal |
  |---|---|
  | CrazyGames | `adFinished` |
  | GamePix | `success === true` |
  | Poki | `rewardedBreak()` resolves `true` |
  | GameDistribution | `SDK_REWARDED_WATCH_COMPLETE` for this request |

* `cancelled`, `unavailable`, `error`, a timeout or an SDK exception never grant the reward. The
  player sees a short message ("Ad closed early", "No ad available right now", ...).
* On platforms without rewarded ads (Basic Launch, itch, web) there is no ad gate at all. Hints
  behave exactly as before.

## Always free

Undo, restart, level select, continuing to the next level, settings and pausing never depend on
an advertisement.

## During an ad

* The game is paused (`ADVERTISEMENT` reason) from the request until the ad has ended. Input,
  animations and music are frozen, and `gameplayStop` is sent.
* Audio is muted when the ad actually starts (CrazyGames, Poki, GameDistribution), or at request
  time on GamePix, whose SDK has no start callback.
* Everything is restored afterwards, even when the SDK fails.

## Analytics and privacy

Production builds use the no-op analytics provider. No tracking script is added and no personal
data is collected. Events (level started/completed, hint used, ad outcome) only reach the browser
console in development, when `VITE_ENABLE_ANALYTICS=true`. Platform SDKs do their own measurement
under their own consent handling.

## Business considerations (not accepted on your behalf)

* **CrazyGames:** monetization is available only after the game is selected for **Full Launch**.
  Build `crazygames-full` only then. Only ads served through the CrazyGames SDK are allowed.
* **Poki:** publishing requires Poki's review and acceptance. Poki has its own commercial terms,
  which may include exclusivity or distribution conditions. Read them before submitting. Nothing
  in this project assumes approval.
* **GamePix:** has an "Allow Distribution" option that controls third-party distribution. Only
  the GamePix SDK (and Xsolla SDKs) are allowed in GamePix builds.
* **GameDistribution:** distributes games to many third-party sites. Rewarded ads must be enabled
  in its dashboard, and SDK activation needs one fully watched pre-roll.
* Publishing the same game on several portals can conflict with some portals' exclusivity terms.
  Check each agreement before releasing everywhere.
