# Shadow Bridge

*Walk where the light cannot reach.*

A cube crosses a floating ruin by walking on the shadows of ancient pillars. The player
controls two things: the cube and the direction the sunlight comes from. Turning the sun
swings every shadow to the other side of its pillar, opening new bridges and dissolving
the one you may be standing on.

## Rules

* The cube moves one cell at a time (`U D L R` / arrows / WASD / swipe / tap an adjacent cell).
* The sun shines from one of four directions (north, east, south, west). `Q` turns it
  counter-clockwise, `E` clockwise (also the two sun buttons next to the d-pad and on the
  compass). Every turn of the sun counts as one move.
* A pillar of height *n* casts a shadow over the *n* cells on the side away from the sun
  (sun from the east → shadow extends west). Shadows pass over walls, floors and other
  pillars, so shadows may overlap.
* Floor, start and goal tiles are always solid. A void cell is solid **only while at least
  one shadow covers it**. Walking onto an unshadowed void, off the board or onto an `X`
  cell is a fall (the move fails and is undone).
* Turning the sun while standing on a void whose shadow disappears is also a fall.
  Standing on floor, or on a void covered by two pillars at once, is safe.
* Walls and pillars block movement; bumping into them costs nothing.
* Reaching the goal tile wins the level.

## Tokens

| Token | Meaning |
| ----- | ------- |
| `S`   | start (solid floor), exactly one |
| `G`   | goal (solid), exactly one |
| `F`   | floor, always solid |
| `V`   | void, walkable only while shadowed |
| `W`   | wall, blocks movement, casts no shadow |
| `P1`–`P9` | pillar of height *n*, blocks movement, shadows *n* cells |
| `X`   | outside the board, never walkable even if shadowed |

Level JSON may add `"sun": "north" | "east" | "south" | "west"` (default `"east"`) = the
direction the light comes **from**.

## Actions

| Code | Action |
| ---- | ------ |
| `U` `D` `L` `R` | move north / south / west / east |
| `Q` | turn the sun counter-clockwise (E → N → W → S) |
| `E` | turn the sun clockwise (N → E → S → W) |

State = cube position + sun direction (serialized as `x,z|N`).

## Architecture

```
config.ts                     id, colours, lighting, logo
logic/types.ts                SbLevel, SbState, SbAction, SbEvent
logic/parseLevel.ts           memoised parse + one deterministic shadow mask per sun direction
logic/ShadowBridgeLogic.ts    GameLogic: the single source of rules (game, solver, validator)
rendering/ShadowBridgeView.ts Three.js view: explicit indigo shadow tiles, pillars, sun rig
rendering/SunCompass.ts       DOM compass + rotate buttons in the overlay
solver/                       thin wrappers around the core A* solver (+ web worker)
levels/levels.json            16 hand designed levels (optimalMoves/solution written by the validator)
tests/                        rules tests and shipped-level tests
toolkit.ts                    WebGL-free bundle for the validator / editor
```

Walkability always comes from the logical shadow masks (`parseLevel.ts`), never from the
GPU shadow map. The real directional light merely follows the logical sun so the cast
shadows agree with the indigo tiles.

## Levels

| # | Level | Difficulty | Optimal | Learning objective |
| - | ----- | ---------- | ------- | ------------------ |
| 1 | First Shadow | tutorial | 4 | A pillar's shadow is solid ground. |
| 2 | Turn the Sun | tutorial | 5 | Q / E turn the sun; shadows swing to the far side. |
| 3 | Long Shadow | easy | 7 | Taller pillars throw longer shadows (count the blocks). |
| 4 | Safe Ground | easy | 9 | Rest on solid floor before turning the sun. |
| 5 | Crossing | easy | 9 | Where two shadows overlap you can turn the sun safely. |
| 6 | Measure Twice | medium | 9 | The nearest bridge may be too short; read pillar heights. |
| 7 | Which Way to Turn | medium | 10 | Two-step turns: the intermediate direction must hold. |
| 8 | Over the Wall | medium | 12 | Shadows pass over walls; walls split a bridge. |
| 9 | Sundial | medium | 9 | Two routes around one pillar with different costs. |
| 10 | Lighthouse | medium | 10 | A tall central pillar's arms plus side pillars form junctions. |
| 11 | Hourglass | hard | 11 | Switch between opposite suns through a covered junction. |
| 12 | Zigzag | hard | 12 | Multi-stage staircase: three rotations at shadow crossings. |
| 13 | Twin Towers | hard | 14 | Overlapping shadows of different heights; four rotations. |
| 14 | Solstice | expert | 17 | Ring of streets; every junction allows exactly one safe turn. |
| 15 | Switchback | expert | 18 | Walls force the long route through alternating streets. |
| 16 | Eclipse | expert | 21 | Spiral inward with mixed Q / E turns. |

Verify with:

```
npx vitest run src/games/shadow-bridge
npx tsx tools/validation/validate-levels.ts --game shadow-bridge
GAME=shadow-bridge npx vite build
```
