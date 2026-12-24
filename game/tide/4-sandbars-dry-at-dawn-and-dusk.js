import * as THREE from '../vendor/three.module.min.js';

// Four sandbars run from the shore out to four tide islets. Each bar's crest sits below the noon sea and above
// the dawn sea, and each islet sits on a reef flat that is too shallow for the Salt Skiff at low tide.
// So the hour you set decides how an islet is reached:
//   sun low (dawn, dusk)  -> the bar is dry: walk or drive out along it; the reef strands the skiff
//   sun high (noon)       -> the bar is under the sea: you cannot walk it, but the skiff sails over the reef
// Every islet holds one Sun Shard, so 4 of the 12 shards are taken only by choosing an hour and a way across.

export const SANDBAR_CREST = -0.6;
export const REEF_FLOOR = -1.0;
export const ISLET_TOP = 2.4;
export const FOOTING = 0.15; // how far above the sea the ground must be to stand on it (travel/walk-drive-sail.js)
export const SKIFF_DRAFT = 0.7; // how deep the sea must be for the Salt Skiff

export const TIDE_ISLETS = [
  { id: 'faro-rock', name: 'Faro Rock', bar: 'Faro Bar', shore: { x: -146, z: 84 }, islet: { x: -178, z: 103 } },
  { id: 'spiga-key', name: 'Spiga Key', bar: 'Spiga Bar', shore: { x: 40, z: 150 }, islet: { x: 50, z: 185 } },
  { id: 'corallo-key', name: 'Corallo Key', bar: 'Corallo Bar', shore: { x: 141, z: 81 }, islet: { x: 173, z: 100 } },
  { id: 'aurora-islet', name: 'Aurora Islet', bar: 'Aurora Bar', shore: { x: 123, z: -123 }, islet: { x: 150, z: -150 } },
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
      h = h * (1 - k) + Math.max(h, REEF_FLOOR) * k;
      h = Math.max(h, ISLET_TOP - (ISLET_TOP - REEF_FLOOR + 0.6) * smooth(4.5, 12, dIslet));
    }
    const dBar = distToSegment(x, z, t.shore, t.islet);
    if (dBar < 8) {
      const k = 1 - smooth(2.6, 8, dBar);
      h = h * (1 - k) + Math.max(h, SANDBAR_CREST) * k;
    }
  }
  return h;
}

export function sandbarIsDry(level) {
  return SANDBAR_CREST >= level + FOOTING;
}

export function reefIsSailable(level) {
  return level - REEF_FLOOR >= SKIFF_DRAFT;
}

// What the tide allows at this sea level, one line per islet, as the HUD and the map show it.
export function tideCrossings(level) {
  const dry = sandbarIsDry(level);
  const sail = reefIsSailable(level);
  return TIDE_ISLETS.map((t) => ({
    ...t,
    dry,
    sail,
    way: dry ? 'walk or drive the bar' : sail ? 'sail the Salt Skiff over the reef' : 'wait: bar flooded, reef too shallow',
  }));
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
      const y = Math.max(heightAt(end.x, end.z), SANDBAR_CREST);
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
  const dry = sandbarIsDry(level);
  ctx.save();
  for (const t of TIDE_ISLETS) {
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
