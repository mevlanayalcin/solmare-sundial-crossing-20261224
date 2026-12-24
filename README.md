# Solmare — you turn the sun, the sea follows

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original offline 3D open-world game for [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000). Solmare keeps no clock but yours: hold `Q` and `R` to wind the sun from 06:00 to 18:00, and the shadows, the light and the sea level follow it.

## The rule
- **You turn the sun (`game/hour/you-turn-the-sun.js`):** the hour sets the sun's azimuth and height, the sunlight colour, the shadows, the sky and the haze.
- **The sea rises with the sun (`game/tide/the-sea-rises-with-the-sun.js`):** sea level runs from -1.6 m at dawn and dusk to +0.6 m at noon; walking, driving and sailing all read it.
- **4 sandbars dry at dawn and dusk (`game/tide/4-sandbars-dry-at-dawn-and-dusk.js`):** Faro, Spiga, Corallo and Aurora bars lead to four tide islets. At low sun you walk or drive out; at high sun the bars are under the sea and only the Salt Skiff crosses the reefs. Each islet holds one of the 12 Sun Shards.
- **Each sundial wakes at its own hour (`game/sundials/each-dial-wakes-at-its-own-hour.js`):** 5 dials (07:00, 10:00, 12:00, 15:00, 17:00), 13 hour stones each; turn the sun until the shadow line touches the gold stone, then press `E`.

## The rest of the world
- **Walk, drive, sail (`game/travel/walk-drive-sail.js`):** the explorer on foot, the Sirocco Rover, the Salt Skiff.
- **Map and route (`game/map/charted-map-and-dijkstra-route.js`):** 1:1 heightfield map with the sandbars drawn dry or flooded, click-to-route Dijkstra road graph with 3D chevrons, fog-of-war atlas and 6 vista cairns.
- **World (`game/world/`):** the archipelago heightfield and roads, 5 landmarks (Cape Faro Lighthouse, Solmare Arch Bridge, Sunken Amphitheater, Windmill Ridge, Solstice Observatory), instanced flora and rocks.
- **`game/main.js`:** game loop, input, third-person camera, procedural Web Audio and the screenshot presets.

## Run Locally
```bash
node serve.ts
# Open http://localhost:8080 in desktop Chrome
```

## Build Dossier (Node 22)
```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License
MIT — see [LICENSE](./LICENSE).
