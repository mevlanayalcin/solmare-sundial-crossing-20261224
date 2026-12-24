# Solmare — The Sundial Crossing

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original offline 3D Mediterranean archipelago open-world exploration game built for [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000).

## Features
- **Connected 3D Archipelago (`game/js/worldTerrain.js`):** Sunlit coastal cliffs, animated turquoise sea shader, paved coastal highway, five-arch Solmare Arch Bridge viaduct, and eastern Coral Causeway shortcut.
- **Five Iconic Landmarks (`game/js/landmarks.js`):** Cape Faro Lighthouse, Solmare Arch Bridge, Sunken Amphitheater, Windmill Ridge, and Solstice Observatory, plus whitewashed harbor villas, sailboats, and circling sea gulls.
- **On-Foot & Vehicle Traversal (`game/js/characterController.js`, `game/js/vehicleController.js`):** Walk, sprint, jump, and explore ruins on foot as Kael, or press `E` to drive the Sirocco Rover across coastal roads and bridges with suspension, dust trails, and boost.
- **Interactive Topographic Atlas & Live Routing (`game/js/navigationMap.js`):** Real heightfield-baked corner minimap and toggleable full World Map (`M`) with click-to-waypoint Dijkstra road-graph routing and 3D route chevrons.
- **Playable Expedition Loop (`game/js/missionSystem.js`, `game/js/audioEngine.js`):** Align all five Sundial Beacons, discover eight hidden Sun Shards, link convergence sky beams to the Solstice Observatory, and enjoy procedural offline Web Audio.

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
