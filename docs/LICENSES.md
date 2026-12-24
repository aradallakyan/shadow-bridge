# Assets and licenses

All visual assets are procedural (three.js geometry and canvas textures generated at
runtime) and all sound effects / music are synthesised with the Web Audio API from
recipes in `src/core/audio/SoundEffects.ts`. No third-party art, audio, fonts or level
content is bundled. The favicon (`public/favicon.svg`) and in-game SVG logos are original.

Fonts fall back to the system UI font stack; no web fonts are downloaded.

Third-party runtime dependencies:

| Package | License |
| --- | --- |
| three | MIT |
| gsap | Standard "No Charge" GSAP license (free for most uses, see greensock.com/standard-license) |

Development dependencies (Vite, Vitest, TypeScript, ESLint, Playwright, tsx, jsdom) are
MIT / Apache-2.0 licensed and are not shipped.

This project does not claim any affiliation with, or certification by, CrazyGames or any
other platform.
