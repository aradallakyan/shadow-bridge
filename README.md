# Shadow Bridge

*Walk where the light cannot reach.*

A 3D logic puzzle for the browser: turn the sun to stretch pillar shadows across the
void, then walk on the darkness to reach the goal. Built with TypeScript, three.js and Vite.

Split out of the *Puzzle Dimensions* hub (`crazy-games`) as its own project. `src/core`
is a copy of the shared engine from that repo. Changes made there are not synced here.

## Quick start

```
npm install
npm run dev          # http://localhost:5174 with the local SDK simulator (F9 = simulator panel)
npm run build        # default target: CrazyGames Basic Launch -> dist/crazygames/
npm run build:all    # every platform -> dist/<target>/, report in reports/build-report.md
npm run release      # build + validate + ZIP every releasable target -> releases/
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm test` | unit tests (rules, shipped levels, core) |
| `npm run test:e2e` | Playwright smoke test against a production build |
| `npm run typecheck` / `npm run lint` | static checks |
| `npm run editor` | in-browser level editor with solver and playtest |
| `npm run validate:levels [-- --write]` | replay and re-solve every level, write `optimalMoves`/`solution` |
| `npm run generate:levels -- --count 10 --seed 7` | seeded procedural level generator (output to `generated/`) |
| `npm run serve:dist` | serve `dist/crazygames/` statically on port 4180 |
| `npm run build:<platform>` / `zip:<platform>` / `release:<platform>` / `preview:<platform>` / `dev:<platform>` | per-platform build pipeline, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| `npm run validate:builds` | validate every built target and print the SDK isolation matrix |
| `npm run test:platforms` | Playwright tests against every production build (SDKs blocked or mocked) |

Platforms: CrazyGames (Basic default, Full), GamePix, Poki, GameDistribution, itch.io, standalone web.
See [docs/MULTI_PLATFORM.md](docs/MULTI_PLATFORM.md), [docs/SDK_INTEGRATION.md](docs/SDK_INTEGRATION.md),
[docs/MONETIZATION.md](docs/MONETIZATION.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Layout

```
index.html            entry page
src/main.ts           boots the game standalone
src/game/             Shadow Bridge: logic, rendering, solver, levels, tests
src/core/             engine, UI, input, audio, storage
src/platforms/        one adapter per platform; '@platform' picks exactly one at build time
src/services/         AdService, PauseManager, LifecycleService, AnalyticsService
scripts/              build / validate / zip / report pipeline (plain Node, cross-platform)
.env.<platform>       public build configuration per platform (see .env.example)
src/styles/base.css
tools/                level editor, validator, generator
docs/GAME.md          rules, tokens, architecture and level list
docs/LEVEL_DESIGN.md  level schema and design guidelines
docs/LICENSES.md
```
# shadow-bridge
