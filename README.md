# WRECKLAB — Physics Sandbox

**Build it. Topple it.** A physics sandbox game with an original Verlet
particle-and-constraint engine written from scratch for this entry — no physics
library, no assets, everything simulated and synthesized in code.

Bounty: https://make.fun/bounty/best-physics-sandbox-game-20261129-0300

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Mochiku444/makefun-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Mochiku444/makefun-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

## What you can do

- **14 spawnable parts** — crate, plank, steel girder, stone block, shattering
  glass, wheel, ball, boulder, 1-tonne weight, explosive barrel, chain-reacting
  TNT, lifting balloon, self-igniting rocket, and the gold crate every
  challenge revolves around.
- **6 tools** — Grab (throw things), Place, Beam (bolt constructions together
  between any two points; Shift for steel), Rope, Erase, and Bomb.
- **Living physics** — every joint records its strain: beams blush red as they
  overload and snap; glass shatters; balloons pop; barrels and TNT chain-react;
  motorised wheels have governed speed and real traction; sleep damping lets
  towers stand truly still until you do something about it.
- **6 challenges** — Topple the Gold, Bridge the Canyon (build a bridge, then
  release the motorised cart), Demolition Crew (flatten 75% of a castle),
  Balloon Lift, Rocket Post, and Quake Test (reinforce a truss house, then
  survive an earthquake).
- **5 preset scenes** — Castle & Gold, Tower + Crane (with a swinging wrecking
  ball), Domino Run, Ramp Launch, Canyon Gap.
- **Workshop controls** — pause, 0.5×/1×/2× speed, five gravity modes
  (down/up/left/right/zero-G), synthesized WebAudio sound with mute, and
  High/Medium/Low graphics presets that never touch gameplay.

## Run it

Open `game/index.html` in a desktop browser — it is fully static and offline.
For the make.fun hand-in, `node main.ts` copies the game and screenshots to
the output directory and writes the dossier.

## Layout

- `game/src/physics.js` — the Verlet engine (particles, sticks, stress, sleep)
- `game/src/parts.js` — the part catalogue and beam/rope factories
- `game/src/scenes.js` — terrain and preset constructions
- `game/src/challenges.js` — the six missions as data + checks
- `game/src/render.js` — textured canvas renderer and effects
- `game/src/tools.js` — pointer/keyboard tools
- `game/src/audio.js` — synthesized sound effects
- `game/src/main.js` — UI, game loop, HUD, screenshot staging
