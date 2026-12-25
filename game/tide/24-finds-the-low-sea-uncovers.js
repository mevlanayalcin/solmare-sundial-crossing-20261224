import * as THREE from '../vendor/three.module.min.js';

import { getTerrainHeight } from '../world/archipelago-heightfield.js';
import { FOOTING, hoursWhen, spansText } from './4-bars-dry-at-4-different-hours.js';
import { formatHour, HOUR_DAWN, HOUR_DUSK } from '../hour/you-turn-the-sun.js';

// The sea keeps 24 things on the shore of Solmare, each lying at its own depth on the seabed. A find can be
// picked up only on foot, and only while the sea stands low enough to leave its sand dry (the same FOOTING rule
// that stops boots at the waterline), so each one has its own hours: the deepest lies dry only in the first and
// last minutes of the day, the shallowest all day except around noon. At high sun all 24 are under water.
// Each spot was picked away from the Arch Bridge, on a shore that climbs to dry land without dipping, so when a find is uncovered the
// way to it from the beach is dry too (checked in proof/every-way-proven-on-the-heightfield.js).

export const FIND_KINDS = ['amphora', 'anchor', 'wreck', 'bell', 'mosaic', 'chest'];

// x, z: where it lies; shore: the bearing (in 1/32 turns) and metres to dry land up the beach.
export const LOW_WATER_FINDS = [
  { id: 'f01', name: 'Oil amphora of Cala Brina', kind: 'amphora', x: -72, z: 220, shore: [24, 7] },
  { id: 'f02', name: 'Stone anchor with a rope hole', kind: 'anchor', x: 30, z: 80, shore: [6, 5.5] },
  { id: 'f03', name: 'Ribs of the Sirena', kind: 'wreck', x: -26, z: -42, shore: [24, 3.5] },
  { id: 'f04', name: 'Ship bell of the Gaviota', kind: 'bell', x: -68, z: -48, shore: [22, 4] },
  { id: 'f05', name: 'Sun mosaic of the drowned villa', kind: 'mosaic', x: 74, z: 26, shore: [29, 4.5] },
  { id: 'f06', name: 'Salt merchant chest', kind: 'chest', x: -82, z: 38, shore: [4, 4.5] },
  { id: 'f07', name: 'Twin amphorae', kind: 'amphora', x: -20, z: 48, shore: [12, 2.5] },
  { id: 'f08', name: 'Bronze grapnel', kind: 'anchor', x: -142, z: -144, shore: [6, 6.5] },
  { id: 'f09', name: 'Keel of a fishing gozzo', kind: 'wreck', x: 54, z: -6, shore: [26, 4] },
  { id: 'f10', name: 'Harbour fog bell', kind: 'bell', x: 200, z: 38, shore: [18, 6.5] },
  { id: 'f11', name: 'Dolphin mosaic', kind: 'mosaic', x: 210, z: -8, shore: [14, 5] },
  { id: 'f12', name: 'Cartographer case', kind: 'chest', x: -162, z: -12, shore: [24, 6] },
  { id: 'f13', name: 'Wine jar under wax', kind: 'amphora', x: 142, z: -110, shore: [13, 5] },
  { id: 'f14', name: 'Iron anchor, one fluke lost', kind: 'anchor', x: 110, z: 112, shore: [19, 5] },
  { id: 'f15', name: 'Mast step of the Maddalena', kind: 'wreck', x: -138, z: 70, shore: [4, 3.5] },
  { id: 'f16', name: 'Chapel bell washed off the cape', kind: 'bell', x: -188, z: -122, shore: [3, 4.5] },
  { id: 'f17', name: 'Moon tile', kind: 'mosaic', x: -56, z: -222, shore: [3, 4.5] },
  { id: 'f18', name: 'Lamp-oil keg', kind: 'chest', x: -212, z: -52, shore: [30, 4.5] },
  { id: 'f19', name: 'Amphora stack', kind: 'amphora', x: -100, z: -174, shore: [2, 4] },
  { id: 'f20', name: 'Anchor stock of cedar', kind: 'anchor', x: 170, z: -76, shore: [11, 3.5] },
  { id: 'f21', name: 'Rudder of a lost felucca', kind: 'wreck', x: 78, z: 132, shore: [20, 3] },
  { id: 'f22', name: 'Bell buoy', kind: 'bell', x: 94, z: -212, shore: [11, 4] },
  { id: 'f23', name: 'Compass-rose floor', kind: 'mosaic', x: -158, z: 140, shore: [30, 3.5] },
  { id: 'f24', name: 'Coin chest', kind: 'chest', x: -4, z: 206, shore: [20, 2.5] },
].map((f) => ({ ...f, ground: getTerrainHeight(f.x, f.z) }));

export const FIND_REACH = 3.4; // metres: how close boots must come to take it

export function findIsUncovered(f, level) {
  return f.ground >= level + FOOTING;
}

// Each find's own hours, read from the tide curve in one-minute steps.
export const FIND_WINDOWS = LOW_WATER_FINDS.map((f) => hoursWhen((level) => findIsUncovered(f, level)));

export function uncoveredCount(level) {
  return LOW_WATER_FINDS.filter((f) => findIsUncovered(f, level)).length;
}

export function findHoursText(i) {
  return spansText(FIND_WINDOWS[i]);
}

// The low-water log: what you took, at what hour and how low the sea stood. It remembers the hour, so the
// victory card can say how much of the day the sea kept back.
export class LowWaterLog {
  constructor() {
    this.taken = new Map();
  }

  // On foot only: a skiff floats over a find without reaching it, a rover's wheels do not stop for it.
  update(pos, onFoot, hour, level) {
    if (!onFoot) return null;
    for (const f of LOW_WATER_FINDS) {
      if (this.taken.has(f.id)) continue;
      if (Math.hypot(pos.x - f.x, pos.z - f.z) > FIND_REACH) continue;
      if (Math.abs(pos.y - f.ground) > 2.5) continue; // boots on the sand by it, not on the Arch Bridge deck above
      if (!findIsUncovered(f, level)) continue;
      this.taken.set(f.id, { hour, level });
      return f;
    }
    return null;
  }

  get count() {
    return this.taken.size;
  }

  kindsTaken() {
    return new Set(LOW_WATER_FINDS.filter((f) => this.taken.has(f.id)).map((f) => f.kind)).size;
  }

  describe() {
    return `Low-water finds ${this.count}/${LOW_WATER_FINDS.length}`;
  }
}

function buildKindMesh(kind, mats) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (kind === 'amphora') {
    add(new THREE.SphereGeometry(0.62, 10, 8), mats.clay, 0, 0.45, 0, 0, 1.25).scale.set(1, 1.55, 1);
    add(new THREE.CylinderGeometry(0.16, 0.22, 0.7, 8), mats.clay, -0.95, 0.62, 0, 0, 1.25);
    add(new THREE.SphereGeometry(0.5, 10, 8), mats.clay, 1.1, 0.38, 0.8, 0.4, -1.4).scale.set(1, 1.5, 1);
  } else if (kind === 'anchor') {
    add(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8), mats.iron, 0, 0.18, 0, 0, Math.PI / 2);
    add(new THREE.TorusGeometry(0.7, 0.11, 6, 14, Math.PI), mats.iron, 1.2, 0.18, 0, -Math.PI / 2, Math.PI / 2);
    add(new THREE.TorusGeometry(0.24, 0.07, 6, 12), mats.iron, -1.35, 0.18, 0, Math.PI / 2);
  } else if (kind === 'wreck') {
    for (let i = 0; i < 5; i++) {
      add(new THREE.TorusGeometry(1.25, 0.12, 5, 10, Math.PI * 0.8), mats.wood, -1.6 + i * 0.8, -0.55, 0, 0, Math.PI * 0.1);
    }
    add(new THREE.BoxGeometry(4.0, 0.22, 0.32), mats.wood, 0, 0.1, 0);
  } else if (kind === 'bell') {
    add(new THREE.CylinderGeometry(0.34, 0.72, 1.0, 12, 1, true), mats.bronze, 0, 0.55, 0, 0.35);
    add(new THREE.SphereGeometry(0.36, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mats.bronze, 0, 1.02, -0.17, 0.35);
  } else if (kind === 'mosaic') {
    add(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 16), mats.tile, 0, 0.06, 0);
    add(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 16), mats.gold, 0, 0.08, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      add(new THREE.BoxGeometry(0.7, 0.14, 0.18), mats.gold, Math.cos(a) * 1.05, 0.08, Math.sin(a) * 1.05).rotation.y = -a;
    }
  } else {
    add(new THREE.BoxGeometry(1.5, 0.8, 0.95), mats.wood, 0, 0.4, 0, 0, 0.12);
    add(new THREE.BoxGeometry(1.56, 0.12, 1.0), mats.iron, 0, 0.62, 0, 0, 0.12);
    add(new THREE.BoxGeometry(0.2, 0.24, 0.1), mats.gold, 0.02, 0.48, 0.5, 0, 0.12);
  }
  return g;
}

// "dry till 08:00 · again from 16:00" for a find dry at both ends of the day, the spans as they are otherwise.
export function dryHoursShort(i) {
  const w = FIND_WINDOWS[i];
  if (w.length === 2 && w[0][0] === HOUR_DAWN && w[1][1] === HOUR_DUSK) return `dry till ${formatHour(w[0][1])} · again from ${formatHour(w[1][0])}`;
  return `dry ${findHoursText(i)}`;
}

// A label for a find: its name and its own dry hours, hung over it while its sand is dry.
function findLabelTexture(f, i) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 132;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.beginPath();
  ctx.roundRect(4, 4, 632, 124, 24);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef3c7';
  ctx.font = '800 38px "Segoe UI", sans-serif';
  ctx.fillText(f.name, 320, 46, 610);
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 30px "Segoe UI", sans-serif';
  ctx.fillText(dryHoursShort(i), 320, 96, 610);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Puts the 24 finds on the seabed and a glint above each that shows only while its sand is dry. Under water
// the find is still there, blurred by the sea, and the glint is out: you see it from the shore at the right hour.
export function buildLowWaterFinds(scene) {
  const mats = {
    clay: new THREE.MeshLambertMaterial({ color: '#b8643a' }),
    iron: new THREE.MeshLambertMaterial({ color: '#4a4f55' }),
    wood: new THREE.MeshLambertMaterial({ color: '#6b4a2e' }),
    bronze: new THREE.MeshLambertMaterial({ color: '#a8782f' }),
    tile: new THREE.MeshLambertMaterial({ color: '#e8dcc0' }),
    gold: new THREE.MeshLambertMaterial({ color: '#d9a53c', emissive: '#4a2f08' }),
  };
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffc83a' });
  const glintGeo = new THREE.OctahedronGeometry(0.9, 0);
  const ringGeo = new THREE.RingGeometry(3.0, 3.6, 32);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#fde68a', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const root = new THREE.Group();
  root.name = 'LowWaterFinds';
  const items = LOW_WATER_FINDS.map((f, i) => {
    const g = buildKindMesh(f.kind, mats);
    g.position.set(f.x, f.ground - 0.05, f.z);
    g.scale.set(1.5, 1.0, 1.5);
    g.rotation.y = (i * 2.399) % (Math.PI * 2);
    root.add(g);
    const glint = new THREE.Mesh(glintGeo, glintMat);
    glint.position.set(f.x, f.ground + 3.2, f.z);
    root.add(glint);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(f.x, f.ground + 0.3, f.z);
    ring.renderOrder = 6;
    root.add(ring);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: findLabelTexture(f, i), depthWrite: false, fog: false }));
    label.scale.set(17, 3.5, 1);
    label.position.set(f.x, f.ground + 6.2, f.z);
    label.renderOrder = 6; // after the sea, which is drawn see-through over the shallows
    root.add(label);
    return { f, g, glint, ring, label };
  });
  scene.add(root);
  return {
    root,
    update(elapsed, level, log) {
      for (const it of items) {
        const taken = log.taken.has(it.f.id);
        const dry = findIsUncovered(it.f, level);
        it.g.visible = !taken;
        it.glint.visible = !taken && dry;
        it.ring.visible = !taken && dry;
        it.label.visible = !taken && dry;
        if (it.glint.visible) {
          it.glint.rotation.y = elapsed * 1.8;
          it.glint.position.y = it.f.ground + 3.2 + Math.sin(elapsed * 2.4 + it.f.x) * 0.25;
        }
      }
    },
  };
}

// On the map: a gold diamond for a find whose sand is dry now, a blue ring for one under the sea, a tick when taken.
export function drawFindsOnMap(ctx, toCanvas, level, log, scale = 1) {
  ctx.save();
  for (const f of LOW_WATER_FINDS) {
    const p = toCanvas(f.x, f.z);
    const r = 2.6 * scale;
    if (log && log.taken.has(f.id)) {
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 1.4 * scale;
      ctx.beginPath();
      ctx.moveTo(p.x - r, p.y);
      ctx.lineTo(p.x - r * 0.2, p.y + r * 0.8);
      ctx.lineTo(p.x + r, p.y - r);
      ctx.stroke();
    } else if (findIsUncovered(f, level)) {
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#5b3a0c';
      ctx.lineWidth = 0.8 * scale;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - r);
      ctx.lineTo(p.x + r, p.y);
      ctx.lineTo(p.x, p.y + r);
      ctx.lineTo(p.x - r, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
      ctx.lineWidth = 1.1 * scale;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// One line per find for the atlas: its name and its own dry hours.
export function renderFindTable(el, level, log) {
  const order = { 'dry now': 0, 'under the sea': 1, taken: 2 };
  el.innerHTML = LOW_WATER_FINDS.map((f, i) => {
    const state = log.taken.has(f.id) ? 'taken' : findIsUncovered(f, level) ? 'dry now' : 'under the sea';
    return { state, html: `<li class="find-${state.replace(/ /g, '-')}"><b>${f.name}</b><span>${f.kind} · ${f.ground.toFixed(1)} m · dry ${findHoursText(i)}</span><em>${state}</em></li>` };
  }).sort((a, b) => order[a.state] - order[b.state]).map((r) => r.html).join('');
}

export function findTakenLine(f, hour, count) {
  return {
    kicker: `LOW-WATER FIND · ${count} / ${LOW_WATER_FINDS.length}`,
    heading: f.name,
    detail: `Taken at ${formatHour(hour)}, ${f.ground.toFixed(1)} m on the seabed · back under the sea by noon`,
  };
}
