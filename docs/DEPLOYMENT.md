# Building and releasing

All scripts are plain Node (no shell, no `npx`), so they behave the same on Windows, macOS and
Linux. Use Node 20.19+ or 22.12+, as Vite 8 requires. Nothing is ever uploaded or published
automatically.

## Commands

| Command | Result |
|---|---|
| `npm run dev` / `dev:local` | dev server with the SDK simulator (F9) |
| `npm run dev:<platform>` | dev server for a platform (`crazygames`, `crazygames:full`, `gamepix`, `poki`, `gamedistribution`, `itch`, `web`) |
| `npm run build` | default target: CrazyGames Basic Launch, written to `dist/crazygames/` |
| `npm run build:<platform>` | one target, written to `dist/<target>/` (other targets are left alone) |
| `npm run build:crazygames:basic` / `build:crazygames:full` | the two CrazyGames targets |
| `npm run build:all` | every target; a failing or unconfigured one doesn't stop the others |
| `npm run validate:builds` | revalidate `dist/*` and print the SDK isolation matrix |
| `npm run zip:<platform>` / `zip:all` | package already-built targets into `releases/` |
| `npm run release` | build + validate + ZIP every releasable target |
| `npm run release:<platform>`, `release:crazygames:basic`, `release:crazygames:full` | the same for one target |
| `npm run preview:<platform>` | serve `dist/<target>/` on http://localhost:4180 |
| `npm run report:builds` | regenerate `reports/build-report.{json,md}` |
| `npm run test` / `typecheck` / `lint` | unit tests and static checks |
| `npm run test:platforms` | browser tests against every production build (build first) |
| `npm run test:e2e` | original smoke test (builds the default target itself) |

The scripts also take `--game <id>` (default `shadow-bridge`) and `--platform <target>`, e.g.
`node scripts/build-all.mjs --game shadow-bridge --platform poki --zip`.

## Outputs

* `dist/<target>/`: the production build with `index.html` at its root and relative paths only.
* `releases/shadow-bridge-<target>-v<version>.zip`: the version comes from `package.json`. It
  contains only the built files (no sources, `.env`, source maps, docs, `.DS_Store` or
  `__MACOSX`), with `index.html` at the ZIP root. Every archive is re-read after writing and
  checked file by file (names, CRC, content).
* `reports/build-report.json` / `build-report.md`: the status of every target.

`dist/`, `releases/` and `reports/` are git-ignored.

## Statuses

| Status | Meaning |
|---|---|
| `BUILD_PASSED` | built; structure, paths, SDK isolation and leftovers checks passed |
| `PACKAGE_VALIDATED` | ZIP written and verified |
| `CONFIG_REQUIRED` | public configuration missing (e.g. GameDistribution id); **no ZIP is produced** |
| `SDK_UNVERIFIED` | parts of the SDK behaviour couldn't be confirmed from the docs (Poki, GameDistribution) |
| `PORTAL_TEST_REQUIRED` | must be tested on the real portal before release |
| `FAILED` | build, validation or packaging failed |

Automated and mocked checks are **not** platform approval.

## Configuration

* Public build settings live in `.env.<platform>` (committed) and can be overridden in
  `.env.<platform>.local` (git-ignored). See `.env.example`.
* Every `VITE_*` value is compiled into the public bundle. Never put secrets, private API keys
  or server credentials there.
* **GameDistribution** needs the real game id. Create `.env.gamedistribution.local` containing
  `VITE_GD_GAME_ID=<id from your GameDistribution control panel>`, then run
  `npm run release:gamedistribution`.

## Manual verification before each upload

**CrazyGames Basic** (`shadow-bridge-crazygames-v*.zip`)
1. Upload in the CrazyGames developer portal and open its preview/QA tool.
2. Check loading, play, the pause menu, resizing, and that there are no scrollbars.

**CrazyGames Full** (only after selection for Full Launch)
1. Enable "Progress Save" in the submission so the data module works.
2. In the QA tool: gameplay start/stop events, a midgame ad after level 4+ (≥ 3 min into the
   session), a rewarded hint (on success only), mute via the portal setting, and progress kept
   after reload.
3. Test with an ad blocker: the game must stay playable.

**GamePix**
1. Upload in the GamePix partner dashboard and tick "SDK integration".
2. Locally, the SDK simulates the Player. Query parameters such as `gpx_ad`, `gpx_reward` and
   `gpx_inspector` control the simulated results (see the GamePix docs).
3. Check loading progress, pause/resume, interstitial between levels, rewarded hint, a 640×480
   iframe, and that progress persists.

**Poki**
1. Test the build in the Poki Inspector (https://inspector.poki.dev/).
2. Check gameplayStart/Stop, commercial breaks at level transitions, a rewarded hint only on
   success, and audio muted during breaks.
3. Submit for review through Poki. Approval and terms are Poki's decision.

**GameDistribution**
1. Set `VITE_GD_GAME_ID`, release, and upload at https://developer.gamedistribution.com/.
2. Tick the **rewarded ads** flag for the game.
3. Open the game in their iframe preview and fully watch one pre-roll to activate the SDK. They
   say approval can take up to two weeks.
4. Debug ads with `gdsdk.openConsole()` in the browser console.

**itch.io**
1. Upload the ZIP as an HTML game. Tick "This file will be played in the browser".
2. Choose an embed size (e.g. 1280×720) or click-to-launch fullscreen. Enable the fullscreen
   button and "Mobile friendly" if wanted.

**Web**: copy `dist/web/` to any static host. It works from a sub-folder.
