# Level design

## Schema

Every level is JSON in `src/game/levels/levels.json`:

```json
{
  "id": "sb-001",
  "name": "First Steps",
  "difficulty": "tutorial | easy | medium | hard | expert",
  "grid": [["S", "P", "F", "F", "F", "V", "G"]],
  "tutorial": { "enabled": true, "message": "..." },
  "optimalMoves": 6,
  "solution": "RRRRRR"
}
```

`optimalMoves` and `solution` are **written by the validator**, never by hand:

```
npm run validate:levels -- --write
```

The validator replays the stored solution with the real rules, solves the level with the
shared BFS/A* solver, and fails if the stored optimum disagrees. A level whose search
exceeds the budget is reported as *unverified*; its stored solution must still replay,
and a designer `targetMoves` is used for star ratings instead of `optimalMoves`.

Game-specific fields: `ghostDelay` (Echo Cube), `sun` (Shadow Bridge), `arrows`
(Gravity Dice). Token legends are in each game's `README.md` and `docs/GAME_RULES.md`.

## Principles

* Every level teaches or tests one idea; name the idea in the level name or tutorial text.
* Introduce a mechanic in isolation before combining it.
* Prefer small boards with meaningful decisions over big boards with long walks.
* Use the solver's explored-state count as a rough interest signal; a level solved in a
  handful of states is a corridor, not a puzzle.
* Decoys are good when they are plausible, not when they are obviously useless.
* Keep optimal solutions below ~25 moves outside the hard tier (hard goes up to ~30); replaying for 3 stars should feel fair.

## Tiers and the level pack

The level screen has three tabs: **Easy** (tutorials included), **Medium** and **Hard**. The first
level of each tab is open from the start; inside a tab levels unlock one after another.

| Tier   | Optimal moves | Sun turns needed | Pillars | Pillar height |
| ------ | ------------- | ---------------- | ------- | ------------- |
| Easy   | 6 - 11        | 1 - 2            | up to 3 | up to 3       |
| Medium | 11 - 18       | 3 - 5            | up to 4 | up to 5       |
| Hard   | 18 - 32       | 5 or more        | up to 5 | up to 6       |

`sb-001` .. `sb-016` are hand-made. Everything after them is built by

```
npm run generate:pack            # rewrites levels.json, keeps the hand-made levels
npm run generate:pack -- --dry --easy 60 --medium 70 --hard 70 --seed 2026
```

The pack generator (`tools/level-generator/shadow-pack.ts`) searches for boards that need many
sun turns with few pillars, reuse one pillar under several suns and walk long shadows, removes
every cell and pillar that plays no part, and checks each level with the real solver. Same seed,
same pack. Changing the seed or the counts renumbers generated levels, which resets players'
progress on them, so only do that before a release.

## Stars

3 stars within the verified optimum, 2 within 150 % of it, 1 for finishing. The best
rating ever earned is kept. Undo restores the move counter; hints and undos are counted
separately for analytics but never affect the rating.

## Tooling

* `npm run editor` – paint, validate, solve and playtest a level in the browser.
* `npm run generate:levels -- --count 10 --seed 7 --difficulty medium` – seeded
  random boards, filtered to solvable, de-duplicated, minimum solution length, scored.
  Generated levels land in `generated/` for curation; copy the good ones into the game's
  `levels.json` and give them real names.
