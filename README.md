# Solmare — The Sundial Crossing

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/mevlanayalcin/solmare-sundial-crossing-20261224/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original offline 3D Mediterranean archipelago open-world exploration game built for [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000).

## Features
- **Connected 3D Archipelago (`game/js/worldTerrain.js`):** Sunlit coastal cliffs with strata, golden meadows, paved coastal highway, five-arch Solmare Arch Bridge viaduct and the eastern Coral Causeway.
- **Sky, Sea & Horizon (`game/js/skyAtmosphere.js`, `game/js/seaSurface.js`):** Shader sky with sun and drifting cloud layer, hazy horizon isles, and a depth-baked sea that turns lagoons turquoise, the strait navy and rolls foam onto every beach.
- **Mediterranean Flora (`game/js/vegetation.js`):** Instanced umbrella pines, cypress avenues, olives, maquis, limestone outcrops and wildflower meadows.
- **Five Iconic Landmarks (`game/js/landmarks.js`):** Cape Faro Lighthouse, Solmare Arch Bridge, Sunken Amphitheater, Windmill Ridge and Solstice Observatory, plus a harbor village, sailboats and sea gulls.
- **On Foot, by Rover or by Sail (`game/js/characterController.js`, `game/js/vehicleController.js`, `game/js/sailingSkiff.js`):** Walk, sprint and jump as Kael, press `E` to drive the Sirocco Rover, or take the Salt Skiff from Solmare Quay across lagoons and the strait.
- **Living Atlas (`game/js/navigationMap.js`, `game/js/discoveryAtlas.js`):** The map starts as uncharted parchment and is inked in as you travel; six vista cairns chart wide circles and mark nearby Sun Shards; click-to-route Dijkstra road graph with 3D chevrons; aligned sundials offer RELAY fast travel.
- **Expedition Loop (`game/js/missionSystem.js`, `game/js/audioEngine.js`):** Align all five Sundial Beacons, find eight Sun Shards and six vistas, link the convergence beams to the Observatory, with procedural offline Web Audio.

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
