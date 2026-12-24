# Multi-platform architecture

Shadow Bridge ships one game to several portals. Every build targets **exactly one
platform**, and the code of the other platforms never enters its bundle.

## Targets

| Target id | Platform | SDK | Ads | Output |
|---|---|---|---|---|
| `crazygames` (default) | CrazyGames, Basic Launch | CrazyGames SDK v3 (loading/gameplay events only; `VITE_CRAZYGAMES_SDK=false` removes it) | never | `dist/crazygames/` |
| `crazygames-full` | CrazyGames, Full Launch | CrazyGames SDK v3 | midgame + rewarded | `dist/crazygames-full/` |
| `gamepix` | GamePix | GamePix SDK v3 (manual lifecycle) | interstitial + rewarded | `dist/gamepix/` |
| `poki` | Poki | Poki SDK v2 | commercial + rewarded breaks | `dist/poki/` |
| `gamedistribution` | GameDistribution | GD HTML5 SDK (runtime loader) | interstitial + rewarded | `dist/gamedistribution/` |
| `itch` | itch.io | none | none | `dist/itch/` |
| `web` | self-hosted | none | none | `dist/web/` |
| `local` | development only | simulator | simulated | dev server only, never built |

## How the platform is selected

```
.env.<platform>  ──►  VITE_PLATFORM  ──►  vite.config.ts
                                          ├─ alias '@platform' -> src/platforms/<platform>/index.ts
                                          └─ index.html <head>: only this platform's SDK tag(s)
```

* `scripts/platforms.mjs` is the single source of truth: SDK URLs, targets, which tags go into
  `index.html`, configuration rules, and the marker strings used to prove SDK isolation.
* `src/core/game/bootstrapStandalone.ts` imports `createPlatformAdapter` from `'@platform'`.
  Because that import resolves to one file at build time, bundlers never see the other adapters.
* The **SDK isolation matrix** (`npm run validate:builds`) scans every build for the code and
  URLs of every platform and fails if anything foreign is found.

## Runtime layers

```
Game (PuzzleGameShell)                     never calls an SDK
  └─ GameContext.platform: PlatformManager
       ├─ LifecycleService   gameplayStart/Stop, de-duplicated, derived from game state + pauses
       ├─ AdService          every ad rule (cooldown, spacing, single-flight, timeouts, rewards)
       ├─ PauseManager       Set of reasons: USER_PAUSE, ADVERTISEMENT, PLATFORM_PAUSE,
       │                     DOCUMENT_HIDDEN, GAME_MODAL
       ├─ AnalyticsService   Noop in production, DevConsole in development
       └─ IPlatformAdapter   the one adapter for this build (src/platforms/<platform>/)
```

* **Adapters only translate** SDK calls and callbacks into the `IPlatformAdapter` interface
  (`src/platforms/core/IPlatformAdapter.ts`). They never decide when to show ads.
* Every adapter must keep the game playable when its SDK is missing, blocked, slow or throws:
  `initialize()` never rejects, and every SDK call is wrapped in `guard()`.
* **Pausing** is reason-based. The game unfreezes only when every reason is cleared, so an ad
  ending while the pause menu is open does not resume play. `ADVERTISEMENT`, `PLATFORM_PAUSE`
  and `GAME_MODAL` freeze input, animations and music. `DOCUMENT_HIDDEN` is tracked but does not
  by itself send `gameplayStop`, because CrazyGames asks games not to. The game's own pause menu
  still opens when the tab is hidden, as before.
* **Audio**: the platform layer force-mutes everything while an ad plays, while the platform has
  paused the game, and while the platform's mute setting is on (CrazyGames `muteAudio`). That
  setting takes priority over the in-game sound settings.

## Storage and existing progress

Save keys are unchanged (`puzzle-dimensions:shadow-bridge:v1` and
`puzzle-dimensions:shadow-bridge:settings:v1`), so existing players keep their progress.

* Every platform except CrazyGames Full uses `localStorage`. GamePix synchronises it itself.
  The SDK loads before the game bundle, and the game reads known keys only, never enumerates
  storage.
* CrazyGames Full uses the SDK data module. On first run, existing local saves for the known
  keys are copied into it once. If the module is disabled (`dataModuleDisabled`, i.e. "Progress
  Save" was not enabled in the submission), the game falls back to `localStorage`.
* The adapter also offers an async `getStorage` / `setStorage` / `removeStorage` API for future use.

## Development simulator

`npm run dev` (= `dev:local`) runs the `local` platform. A visible "SIMULATED AD" overlay
replaces real ads, and **F9** opens a panel where you can:

* choose the rewarded and interstitial results (`rewarded`, `cancelled`, `unavailable`, `error`,
  or `hang`, where the SDK never answers),
* trigger platform pause / resume and platform mute,
* watch the pause reasons and the SDK call log.

The simulator is loaded only when `import.meta.env.DEV` is true, and it can't be built: the
build refuses `local`. Validation also fails if its marker strings appear in any production bundle.

## Adding a platform

1. Add the platform to `PLATFORMS`, `TARGETS`, `SDK_URLS`/`SDK_HOSTS`, `expectedSdk`, `headTags`,
   `SDK_MARKERS` and `SDK_VERIFICATION` in `scripts/platforms.mjs`.
2. Create `src/platforms/<name>/index.ts` exporting `createPlatformAdapter(config)`. Extend
   `BaseAdapter` and put a distinctive log prefix in the adapter (used as its isolation marker).
3. Add `.env.<name>` and the npm scripts (`dev:`, `build:`, `zip:`, `release:`, `preview:`).
4. Add unit tests with a fake SDK (`tests/unit/adapters.test.ts`) and run `npm run test:platforms`.

## Adding another game

The scripts accept `--game <id>` (default `shadow-bridge`), and `GAMES` in
`scripts/lib/project.mjs` lists the games the repository can build. Zip names include the game
slug. Adding a second game means a second entry there plus its own entry point. The platform
layer (`src/platforms`, `src/services`) is game-agnostic: it only needs the game's save keys and
a `GameContext`.
