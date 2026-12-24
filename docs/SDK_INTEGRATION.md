# SDK integration notes

Each integration was written against the official documentation, read on **2026-12-21**.
This file records what was confirmed and what was not. **Nothing here means a portal has
approved the game.** Every portal build must still be tested on the portal itself.

Legend: ✅ confirmed in the docs · ⚠️ not documented / not verifiable, so implemented conservatively.

## CrazyGames: SDK v3

Docs: https://docs.crazygames.com/ (sdk/intro, sdk/game, sdk/video-ads, sdk/data,
requirements/intro, requirements/technical, requirements/ads).

| Item | Status | Implementation |
|---|---|---|
| Script `https://sdk.crazygames.com/crazygames-sdk-v3.js`, loaded before the game | ✅ | injected into `<head>` for Full Launch, and for Basic Launch while `VITE_CRAZYGAMES_SDK=true` (the default) |
| `await SDK.init()`; SDK unusable before | ✅ | `initialize()` with a 10 s safety timeout; nothing is called before init |
| `environment`: `local` / `crazygames` / `disabled` / `uninitialized` | ✅ | `disabled` or `uninitialized` means the game continues without the SDK |
| Basic Launch: SDK optional, ads not allowed | ✅ | default target loads the SDK (`VITE_CRAZYGAMES_SDK=true`) for loading/gameplay events only: no ads, no data module |
| `gameplayStart` / `gameplayStop` on every start/resume and every break; not on focus loss | ✅ | `LifecycleService` |
| `loadingStart` / `loadingStop` (optional) | ✅ | sent after init, before the first `gameplayStart` |
| `requestAd('midgame' \| 'rewarded', { adStarted, adFinished, adError })` | ✅ | `adError` is always passed (otherwise `adFinished` fires on failure) |
| adError codes `adsDisabled`, `unfilled`, `adblock`, `adCooldown`, `other` | ✅ | all map to "no reward" |
| Mute only when `adStarted` fires | ✅ | `AdService` mutes in `onAdStarted` |
| `game.settings.muteAudio` + `addSettingsChangeListener` (Full Launch) | ✅ | forced mute, has priority over in-game settings |
| `data.getItem/setItem/removeItem` (strings, 1 MB, `dataModuleDisabled`) | ✅ | Full Launch storage, with fallback |
| Midgame max once per 3 minutes (SDK enforces it too) | ✅ | own 180 s cooldown as well |
| `game.happytime()` | ⚠️ not on the pages read | called only if the function exists |
| Paths relative; max 250 MB / 1500 files | ✅ | validated |

## GamePix: SDK v3, manual lifecycle

Docs: https://partners.gamepix.com/sdk/doc/javascript, https://partners.gamepix.com/guidelines/submission

| Item | Status | Implementation |
|---|---|---|
| `window.GamePixConfig = { lifecycle: 'manual' }` before `https://integration.gamepix.com/sdk/v3/gamepix.sdk.js`, both before the game | ✅ | inline config + script at the top of `<head>` |
| `lifecycle.loading(0-100)` increasing only; `loaded()` returns a Promise; `gameStart()` once | ✅ | |
| `ads.interstitial()` / `ads.reward()` return `Promise<{ success, message? }>`, only after `loaded()` | ✅ | reward only on `success === true` |
| A second ad call cancels the first | ✅ | `AdService` is single-flight |
| Events `pause` / `resume` (required, idempotent) | ✅ | mapped to `PLATFORM_PAUSE` |
| No "ad started" callback; the SDK pauses via events | ✅ | audio muted from the moment the ad is requested |
| Storage: plain `localStorage`, read known keys only, SDK must load first | ✅ | `LocalStorageAdapter`, fixed keys |
| No external links, analytics or third-party SDKs; resize down to 640×480 | ✅ | none present; 640×480 covered by a browser test |
| ZIP layout, `index.html` location, size limits | ⚠️ not documented | `index.html` at the ZIP root (most common convention) |
| Ad-blocker behaviour | ⚠️ not documented | missing SDK means no ads, game playable |

## Poki: SDK v2

Docs: https://developers.poki.com/guide/sdk-html5. Only this page could be read.

| Item | Status | Implementation |
|---|---|---|
| `<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js">` in `<head>` | ✅ | |
| `PokiSDK.init()` returns a Promise; on rejection, load the game anyway | ✅ | |
| `gameLoadingFinished()` | ✅ | |
| `gameplayStart()` / `gameplayStop()` at level start/unpause and finish/pause/menu | ✅ | `LifecycleService` |
| `commercialBreak(cb)` returns a Promise; not every call shows an ad | ✅ | at natural breaks only |
| `rewardedBreak(cb)` returns `Promise<boolean>`; `true` means give the reward | ✅ | reward only on `true` |
| When exactly the callback fires | ⚠️ the page doesn't say | treated as "ad starting", which mutes |
| Requirements, ads and audio sub-pages | ⚠️ not readable | **SDK_UNVERIFIED** in the build report |
| Approval / exclusivity / business terms | ⚠️ | see MONETIZATION.md; nothing assumed |

QA: the Poki Inspector (https://inspector.poki.dev/) is the documented test tool.

## GameDistribution: HTML5 SDK

Docs: https://github.com/GameDistribution/GD-HTML5 (README and wiki "SDK Implementation" and
"Rewarded Ads"; the wiki was last edited in 2021–2022).

| Item | Status | Implementation |
|---|---|---|
| `window.GD_OPTIONS = { gameId, onEvent }`, then load `https://html5.api.gamedistribution.com/main.min.js` once (id `gamedistribution-jssdk`) | ✅ | the adapter injects it at runtime, only when `VITE_GD_GAME_ID` is set |
| Events `SDK_READY`, `SDK_ERROR`, `SDK_GAME_PAUSE` (pause + mute), `SDK_GAME_START` (resume) | ✅ | pause/resume mapped to `PLATFORM_PAUSE` |
| `gdsdk.showAd()` interstitial; the SDK enforces the interval | ✅ | |
| `gdsdk.showAd('rewarded')` returns a Promise; give the reward on `SDK_REWARDED_WATCH_COMPLETE`, never in `.catch` | ✅ | reward only if the event arrived for this request |
| Whether `showAd()` without arguments returns a Promise | ⚠️ | both cases handled; if no pause within 3 s, no ad is shown |
| Order of `SDK_REWARDED_WATCH_COMPLETE` relative to the promise | ⚠️ | waits 1 s for a late event, then no reward |
| Rewarded flag must be ticked in the GD dashboard | ✅ | manual step, see DEPLOYMENT.md |
| Game id format / whether it is public | ⚠️ | only presence is checked; it ends up in the public bundle (as with every web integration) |

Without `VITE_GD_GAME_ID`, the build still compiles for testing, but it is **CONFIG_REQUIRED**,
the SDK is not loaded, and the release ZIP is refused. No placeholder id is ever used.

## itch.io

Docs: https://itch.io/docs/creators/html5. There is no SDK. The ZIP rules are confirmed and
validated: `index.html` present, relative paths, case-sensitive names, at most 1,000 files,
500 MB in total and 200 MB per file.
