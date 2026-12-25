import * as THREE from '../vendor/three.module.min.js';

import { tideAt } from './the-sea-rises-with-the-sun.js';
import { HOUR_DAWN, HOUR_DUSK, formatHour } from '../hour/you-turn-the-sun.js';

// Four sandbars run from the shore out to four tide islets, and no two lie at the same depth. Each bar has its
// own crest and each islet its own reef flat, so each bar dries at its own hours and each reef opens at its own:
//   sun low (dawn, dusk)  -> the sea is low: a bar whose crest stands clear of it can be walked or driven
//   sun high (noon)       -> the sea is high: the bars go under, and a reef deep enough floats the Salt Skiff
// The deeper the bar, the shorter its dry hours; the shallower the reef, the shorter its sailing hours. Every
// islet holds one Sun Shard, so 4 of the 12 shards are taken only by choosing an hour and a way across.

export const FOOTING = 0.15; // how far above the sea the ground must be to stand on it (travel/on-foot-with-weight.js)
export const WHEEL_FOOTING = 0.35; // the Sirocco Rover needs more dry sand than boots (travel/rover-and-skiff.js)
export const SKIFF_DRAFT = 0.7; // how deep the sea must be for the Salt Skiff
export const ISLET_TOP = 2.4;

export const TIDE_ISLETS = [
  { id: 'faro-rock', name: 'Faro Rock', bar: 'Faro Bar', crest: -0.6, reef: -1.0, shore: { x: -146, z: 84 }, islet: { x: -178, z: 103 } },
  { id: 'spiga-key', name: 'Spiga Key', bar: 'Spiga Bar', crest: -0.2, reef: -1.4, shore: { x: 40, z: 150 }, islet: { x: 50, z: 185 } },
  { id: 'corallo-key', name: 'Corallo Key', bar: 'Corallo Bar', crest: -0.7, reef: -0.5, shore: { x: 141, z: 81 }, islet: { x: 173, z: 100 } },
  { id: 'aurora-islet', name: 'Aurora Islet', bar: 'Aurora Bar', crest: -0.4, reef: -0.8, shore: { x: 123, z: -123 }, islet: { x: 150, z: -150 } },
];

export const TIDE_SHARD_SPOTS = TIDE_ISLETS.map((t, i) => ({
  id: `t${i + 1}`,
  x: t.islet.x,
  z: t.islet.z,
  label: `${t.name} (tide shard)`,
  tide: true,
}));

function smooth(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegment(x, z, a, b) {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)));
  return Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
}

// Raises the sea floor into the reef flats, the bars and the islets. Called last by the heightfield, so it
// only ever lifts open sea and never cuts into the main islands.
export function shapeTidalGround(x, z, h) {
  for (const t of TIDE_ISLETS) {
    const dIslet = Math.hypot(x - t.islet.x, z - t.islet.z);
    if (dIslet < 30) {
      const k = 1 - smooth(17, 30, dIslet);
      h = h * (1 - k) + Math.max(h, t.reef) * k;
      h = Math.max(h, ISLET_TOP - (ISLET_TOP - t.reef + 0.6) * smooth(4.5, 12, dIslet));
    }
    const dBar = distToSegment(x, z, t.shore, t.islet);
    if (dBar < 8) {
      const k = 1 - smooth(2.6, 8, dBar);
      h = h * (1 - k) + Math.max(h, t.crest) * k;
    }
  }
  return h;
}

export function barIsDry(t, level, footing = FOOTING) {
  return t.crest >= level + footing;
}

export function reefIsSailable(t, level) {
  return level - t.reef >= SKIFF_DRAFT;
}

// The hours of the day (one-minute steps) when a test holds, as [from, to] spans: when a bar is dry, a reef open.
const MINUTE = 1 / 60;
export function hoursWhen(test) {
  const spans = [];
  let open = null;
  for (let h = HOUR_DAWN; h <= HOUR_DUSK + 1e-9; h += MINUTE) {
    const ok = test(tideAt(h));
    if (ok && open === null) open = h;
    if (!ok && open !== null) {
      spans.push([open, h - MINUTE]);
      open = null;
    }
  }
  if (open !== null) spans.push([open, HOUR_DUSK]);
  return spans;
}

// Each islet's timetable, read from the tide curve: when its bar is dry for boots and for wheels, when its reef sails.
export const TIDE_WINDOWS = TIDE_ISLETS.map((t) => ({
  id: t.id,
  walk: hoursWhen((level) => barIsDry(t, level)),
  drive: hoursWhen((level) => barIsDry(t, level, WHEEL_FOOTING)),
  sail: hoursWhen((level) => reefIsSailable(t, level)),
}));

export function spansText(spans) {
  if (spans.length === 0) return 'never';
  return spans.map(([a, b]) => `${formatHour(a)}–${formatHour(b)}`).join(' & ');
}

// The next time a span opens at or after this hour, or null if none is left today; and when the open one closes.
export function nextOpening(spans, hour) {
  for (const [a, b] of spans) if (hour <= b) return { open: hour >= a, from: Math.max(a, hour), until: b };
  return null;
}

// What the tide allows at this hour, one line per islet, as the HUD and the map show it.
export function tideCrossings(level) {
  return TIDE_ISLETS.map((t) => {
    const dry = barIsDry(t, level);
    const sail = reefIsSailable(t, level);
    return { ...t, dry, wheels: barIsDry(t, level, WHEEL_FOOTING), sail, way: dry ? 'walk the bar' : sail ? 'sail the reef' : 'wait' };
  });
}

// Driftwood poles with pennants mark both ends of every bar, so a bar can be found from the shore at any hour.
export function buildSandbarMarkers(scene, heightAt) {
  const group = new THREE.Group();
  group.name = 'SandbarMarkers';
  const wood = new THREE.MeshLambertMaterial({ color: '#7a5634' });
  const cloth = new THREE.MeshLambertMaterial({ color: '#f2b441', side: THREE.DoubleSide });
  const poleGeo = new THREE.CylinderGeometry(0.16, 0.22, 6.5, 6);
  const flagGeo = new THREE.PlaneGeometry(2.2, 1.1);
  const flags = [];
  for (const t of TIDE_ISLETS) {
    for (const end of [t.shore, t.islet]) {
      const pole = new THREE.Mesh(poleGeo, wood);
      const y = Math.max(heightAt(end.x, end.z), t.crest);
      pole.position.set(end.x + 2.2, y + 3.1, end.z + 2.2);
      pole.castShadow = true;
      group.add(pole);
      const flag = new THREE.Mesh(flagGeo, cloth);
      flag.position.set(end.x + 3.3, y + 5.6, end.z + 2.2);
      group.add(flag);
      flags.push(flag);
    }
  }
  scene.add(group);
  return {
    group,
    update(elapsed) {
      for (let i = 0; i < flags.length; i++) flags[i].rotation.y = Math.sin(elapsed * 2.2 + i) * 0.35;
    },
  };
}

// Draws each bar on a map canvas: solid sand when it is dry, a blue dotted line when the sea covers it.
export function drawSandbarsOnMap(ctx, toCanvas, level, scale = 1) {
  ctx.save();
  for (const t of TIDE_ISLETS) {
    const dry = barIsDry(t, level);
    const a = toCanvas(t.shore.x, t.shore.z);
    const b = toCanvas(t.islet.x, t.islet.z);
    ctx.lineCap = 'round';
    ctx.strokeStyle = dry ? '#f6dc9c' : 'rgba(125, 211, 252, 0.9)';
    ctx.lineWidth = (dry ? 4.2 : 2.4) * scale;
    ctx.setLineDash(dry ? [] : [2 * scale, 4 * scale]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e9cf8e';
    ctx.strokeStyle = '#5b4426';
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (scale > 1) {
      ctx.font = `700 ${Math.round(6 * scale)}px "Segoe UI", sans-serif`;
      ctx.fillStyle = dry ? '#fff3c4' : '#bae6fd';
      ctx.textAlign = 'center';
      ctx.fillText(`${t.bar} · ${dry ? 'DRY' : 'FLOODED'}`, b.x, b.y - 7 * scale);
    }
  }
  ctx.restore();
}
