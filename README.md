# Sky Ring Courier

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Ezreal23/sky-ring-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Ezreal23/sky-ring-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A small original flight game for the browser. You fly the valley postal
service's mail plane: thread the glowing courier rings over the river,
fields, town and foothills, mind your fuel and airspeed, then bring her
home to runway 36 for a gentle landing.

Three sorties — Ring Run, Low Courier (with a low-altitude bonus) and
Home Landing — with throttle and turn discipline, a stall below 55
knots, fuel burn, hard-bounce damage, refuelling on the strip, chase and
cockpit views, and a full instrument HUD (airspeed, altitude, heading,
pitch ladder, throttle and fuel).

## Controls

- **W / S** or **↑ / ↓** — climb and descend
- **A / D** or **← / →** — bank and turn
- **Shift / Ctrl** or **+ / −** — throttle
- **Space** — air brake · **C** — cockpit view · **R** — restart
- **Drag mouse** — steer · **P** — pause · **M** — sound

## Running it

Serve `game/` with any static file server, or run `node serve.ts` and
open the printed local address. The game is plain static files with no
network requests and no build step: a software-projected 3D valley and
aircraft drawn on a 2D canvas, split into one-job modules under
`game/js/` (world, flight model, missions, camera, terrain/aircraft/HUD
renderers, input, audio).

`node main.ts` copies `game/` and `screenshots/` to `MAKEFUN_OUTPUT_DIR`
(or `/output`) and writes `dossier.json` for the make.fun bounty.
