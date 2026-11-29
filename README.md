# Tumbang Yard

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/0xsolsepatu/tumbang-yard/rank.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/0xsolsepatu/tumbang-yard/reward.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)

A 2D physics sandbox game for the [make.fun best physics sandbox game bounty](https://make.fun/c/best-physics-sandbox-game-20261129-0300). Build structures from beams, planks, wheels, ropes, crates and motors, then test them: roll a cart across the chasm, topple the tower with the wrecking ball, or land a crate in the target zone. Everything runs from static files with no network — the physics engine is a small custom verlet engine written for this game.

## Play

- Pick a tool from the left toolbar (keys 1–8), drag on the yard to place it. Beams and planks snap to joints; hold Shift for free placement. Green ghost = legal spot, red = not.
- **Roll cart** sends the cart driving right — build it a bridge over the chasm.
- **Swing ball** releases the wrecking ball over the tower.
- **Drop crate** drops a crate from the sky — deflect it into the yellow target zone.
- Right-click a part to delete it, Ctrl+Z to undo, Space to pause, R for a fresh yard.

## Run it

```sh
node serve.mjs        # http://127.0.0.1:8123/
node shots.mjs        # retakes the 4 screenshots into screenshots/
```

## Layout

- `game/index.html` — page, toolbar, challenge cards, action bar
- `game/src/main.js` — game loop, HUD wiring, screenshot mode
- `game/src/world.js` — the yard, scenery, challenges, cart and crane ball
- `game/src/physics.js` — the verlet engine: particles, constraints, collisions
- `game/src/parts.js` — buildable parts and how they become physics
- `game/src/render.js` — all canvas drawing, textures and effects
- `game/src/input.js` — mouse placement, snapping, validation, keyboard
- `game/src/sound.js` — procedural Web Audio effects, no audio files
- `game/src/shots.js` — deterministic scripted scenes for the screenshots
- `game/src/rng.js` — seeded random numbers
- `main.ts` — hands the game in (copies game/ + screenshots/, writes dossier.json)

## License

MIT — see LICENSE.
