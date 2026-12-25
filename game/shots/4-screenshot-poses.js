import * as THREE from '../vendor/three.module.min.js';
import { getSurfaceHeight, LANDMARK_DEFS } from '../world/archipelago-heightfield.js';
import { TIDE_ISLETS } from '../tide/4-bars-dry-at-4-different-hours.js';
import { LOW_WATER_FINDS } from '../tide/24-finds-the-low-sea-uncovers.js';

// The four screenshot poses, opened with ?shot=dawn|noon|map|victory. Each sets a moment of an expedition (dials
// woken, shards taken, coast charted, the hour) and a fixed camera, then the game renders it with its own code.

const PRESET_NODES = {
  overlook: { x: -46, z: 168 }, swBend: { x: -72, z: 148 }, lighthouse: { x: -88, z: 114 }, harbor: { x: -72, z: 94 },
  approach: { x: -54, z: 70 }, bridgeS: { x: -44, z: 48 }, bridgeM: { x: -17, z: 2 }, bridgeN: { x: 10, z: -44 },
  junction: { x: 24, z: -64 }, oliveEast: { x: -18, z: -86 }, olivePass: { x: -74, z: -84 }, windmills: { x: -130, z: -64 },
  coralS: { x: 4, z: 142 }, coralSpit: { x: 52, z: 110 }, coralMid: { x: 96, z: 74 }, eastRidge: { x: 118, z: 44 },
  amphitheater: { x: 136, z: 22 }, eastCove: { x: 114, z: 8 }, neCliff: { x: 96, z: -34 }, neCoast: { x: 58, z: -58 },
  gull: { x: -18, z: 176 }, faro: { x: -124, z: 128 }, coral: { x: 70, z: 118 }, cove: { x: 150, z: -30 }, terrace: { x: -104, z: -98 },
};

// The expedition the screenshot presets replay: south coast, causeway east, the amphitheater, then north over the ridge.
const EXPEDITION_ROUTE = [
  ['overlook', 'swBend', 'lighthouse', 'harbor', 'approach', 'bridgeS', 'bridgeM', 'bridgeN', 'junction'],
  ['overlook', 'gull'], ['swBend', 'faro'],
  ['overlook', 'coralS', 'coralSpit', 'coral', 'coralMid', 'eastRidge', 'amphitheater', 'eastCove', 'cove', 'neCliff', 'neCoast', 'junction'],
  ['junction', 'oliveEast', 'olivePass', 'windmills'],
];


// Finds taken so far in a pose: the deepest first, at 06:12 when each was dry (the log keeps hour and sea).
function stageFinds(app, count) {
  const byDepth = LOW_WATER_FINDS.slice().sort((a, b) => a.ground - b.ground);
  for (const f of byDepth.slice(0, count)) app.finds.taken.set(f.id, { hour: 6.2, level: -1.5 });
}

function stageExpedition(app, { aligned, shards, target, walked, driven, sailed = 0, charted, vistas, finds = 0 }) {
  stageFinds(app, finds);
  for (const id of aligned) app.mission.alignSundial(id, app.landmarks, null);
  app.markShardsCollected(shards);
  app.mission.setTargetLandmark(target);
  app.explorer.distanceWalked = walked;
  app.rover.distanceDriven = driven;
  app.skiff.distanceSailed = sailed;
  const nodes = (ids) => ids.map((i) => PRESET_NODES[i]);
  for (const path of charted) app.atlas.revealPath(nodes(path));
  for (const v of app.atlas.vistas) if (vistas.includes(v.def.id)) app.atlas.discoverVista(v, null, null);
  for (const sh of app.landmarks.shards) if (!sh.collected && Math.hypot(sh.x + 60, sh.z + 40) < 120) sh.hinted = true;
  app.dom.bannerToast.classList.add('hidden');
}

function setPoseHour(app, hour) {
  app.hour.setHour(hour);
  app.ledger.reset(hour);
  app.applyHour();
  app.sea.update(0, app.atmosphere.sunDir, app.atmosphere.haze);
}

export function applyUrlShotPreset(app) {
  const shot = new URLSearchParams(window.location.search).get('shot');
  if (!['dawn', 'noon', 'map', 'victory'].includes(shot)) return;
  app.fixedShotMode = shot;
  app.started = true;
  app.dom.titleOverlay.classList.add('hidden');
  const V = THREE.Vector3;
  const south = ['overlook', 'swBend', 'lighthouse', 'harbor', 'approach', 'bridgeS'];

  if (shot === 'dawn' || shot === 'noon') {
    // The same shore at two hours: at 07:25 Faro Bar is dry (until 07:30) and the explorer walks it, and 14 of the 24
    // seabed finds lie dry; at 12:10 the sea covers the bar and every find, and the Salt Skiff sails the reef to Faro Rock.
    const dawn = shot === 'dawn';
    stageExpedition(app, {
      aligned: [], shards: 3, finds: 4, target: 'lighthouse', walked: 520, driven: 410, sailed: dawn ? 0 : 180,
      charted: [south, ['overlook', 'gull'], ['swBend', 'faro']], vistas: ['v-gull', 'v-faro'],
    });
    setPoseHour(app, dawn ? 7.42 : 12.17);
    const bar = TIDE_ISLETS[0];
    const at = (f) => ({ x: bar.shore.x + (bar.islet.x - bar.shore.x) * f, z: bar.shore.z + (bar.islet.z - bar.shore.z) * f });
    const towardIslet = Math.atan2(bar.islet.x - bar.shore.x, bar.islet.z - bar.shore.z);
    app.rover.placeAt(bar.shore.x + 5, bar.shore.z - 4, towardIslet, 0);
    if (dawn) {
      const p = at(0.7);
      app.explorer.placeAt(p.x, p.z, towardIslet + 0.5);
    } else {
      const p = at(0.8);
      app.explorer.placeAt(bar.shore.x + 1, bar.shore.z + 1, towardIslet);
      app.inBoat = true;
      app.skiff.placeAt(p.x + 6, p.z + 8, towardIslet + 0.6, 9);
      app.skiff.setOccupied(true);
      app.explorer.setVisible(false);
    }
    // High over the strait: the bar, two low-water finds and their hours (dry at 07:25, under the sea at 12:10), the
    // lighthouse, the Arch Bridge and the observatory dome in one frame.
    app.cameraRig.setPose(new V(-214, 23.2, 140), new V(-120, 1.2, 70), 62);
    app.showRuleBanner(9999);
  } else if (shot === 'map') {
    stageExpedition(app, {
      aligned: ['lighthouse', 'bridge', 'amphitheater', 'windmills'], shards: 9, finds: 11, target: 'observatory', walked: 905, driven: 1640, sailed: 610,
      charted: [...EXPEDITION_ROUTE, ['olivePass', 'terrace']], vistas: ['v-gull', 'v-faro', 'v-coral', 'v-cove', 'v-terrace'],
    });
    setPoseHour(app, 16.33);
    app.explorer.placeAt(-74, -84, -1.2);
    app.rover.placeAt(-66, -82, -1.55, 0);
    const wy = getSurfaceHeight(-74, -84);
    app.cameraRig.setPose(new V(-56, wy + 14, -72), new V(-140, 22, -74), 58);
    app.toggleMap(true);
    // The sidebar scrolled down to the tide table and the low-water finds, the two lists the hour rewrites.
    const side = document.querySelector('.map-sidebar');
    side.scrollTop = document.getElementById('tide-table').parentElement.offsetTop - side.offsetTop - 8;
  } else if (shot === 'victory') {
    // The end of the day the solver plans (proof/every-way-proven-on-the-heightfield.js): its stops in its order,
    // the last dial woken at the observatory at 17:00 and no hour wound back.
    const plan = app.proof.day;
    stageExpedition(app, {
      aligned: ['lighthouse', 'bridge', 'amphitheater', 'windmills'], shards: 12, finds: 19, target: 'observatory', walked: 1930, driven: 2210, sailed: 940,
      charted: [...EXPEDITION_ROUTE, ['olivePass', 'terrace']], vistas: ['v-gull', 'v-faro', 'v-coral', 'v-cove', 'v-terrace', 'v-saddle'],
    });
    for (const s of plan) {
      const dial = LANDMARK_DEFS.find((l) => l.name === s.what);
      if (dial && dial.id === 'observatory') continue;
      app.ledger.logStop(s.hour, s.what, s.how);
      const islet = TIDE_ISLETS.find((t) => t.name === s.what);
      if (islet) app.ways.found.add(`${islet.id}:${s.how === 'sail the reef' ? 'reef' : 'bar'}`);
      if (dial) app.ways.dialWoken(dial.id);
    }
    setPoseHour(app, 17.0);
    app.explorer.placeAt(10, -134, Math.atan2(16 - 10, -142 + 134));
    app.explorer.triggerInteractPose();
    app.explorer.interactTimer = 0.48;
    app.rover.placeAt(2, -128, 2.2, 0);
    app.mission.alignSundial('observatory', app.landmarks, null, 17.0);
    app.onDialWoken('observatory', 17.0, false);
    const sy = app.explorer.position.y;
    app.cameraRig.setPose(new V(40, sy + 22, -110), new V(16, sy + 10, -170), 60);
    app.dom.bannerToast.classList.add('hidden');
    app.showVictory(0);
  }
  app.refreshWaysPanel();
}
