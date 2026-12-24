# Solmare — you turn the sun, the sea follows

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original offline 3D open-world game for [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000). Solmare keeps no clock but yours: hold `R` to turn the sun on toward dusk and `Q` to wind it back, and the shadows, the light and the sea level follow it.

## The rule
- **You turn the sun (`game/hour/you-turn-the-sun.js`):** the hour sets the sun's azimuth and height, the sunlight colour, the shadows, the sky and the haze.
- **Winding back costs the day (`game/hour/winding-back-costs-the-day.js`):** turning on is free; every hour wound back is kept on the day's ledger and graded at the end.
- **The sea rises with the sun (`game/tide/the-sea-rises-with-the-sun.js`):** sea level runs from -1.6 m at dawn and dusk to +0.6 m at noon; walking, driving and sailing all read it.
- **4 bars dry at 4 different hours (`game/tide/4-bars-dry-at-4-different-hours.js`):** Faro, Spiga, Corallo and Aurora bars each have their own crest and reef depth, so each is walkable, drivable and sailable at its own hours (tide table on the world map). Each islet holds one of the 12 Sun Shards.
- **Each sundial wakes at its own hour (`game/sundials/each-dial-wakes-at-its-own-hour.js`):** 5 dials (07:00, 10:00, 12:00, 15:00, 17:00), 13 hour stones each.
- **3 ways priced in metres and hours (`game/route/3-ways-priced-in-metres-and-hours.js`):** the HUD prices the next dial by road and the nearest islet by bar and by reef; 13 ways to find.
- **Every way proven on the heightfield (`game/proof/every-way-proven-on-the-heightfield.js`):** on open, the game checks the tide table against the real terrain every 10 minutes (584 checks), routes to all 5 dials, and plans a 9-stop day with no hour wound back.

## The rest of the world
- **Travel (`game/travel/on-foot-with-weight.js`, `game/travel/rover-and-skiff.js`):** the explorer (slopes and wet sand change the pace), the Sirocco Rover and the Salt Skiff.
- **Camera (`game/feel/camera-frames-the-distance.js`):** trails the rover, widens with speed, pulls back on high ground.
- **Map (`game/map/the-map-is-baked-from-the-world.js`, `game/map/6-vista-cairns-chart-the-coast.js`):** heightfield-baked chart, Dijkstra road routing with 3D chevrons, fog-of-war atlas and 6 vista cairns.
- **World (`game/world/`):** the archipelago heightfield and roads, 5 landmarks, dial shrines, shards, flora and rocks.
- **`game/shots/4-screenshot-poses.js`:** the `?shot=` poses the screenshots are taken from; **`game/main.js`:** game loop, input and HUD wiring.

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
