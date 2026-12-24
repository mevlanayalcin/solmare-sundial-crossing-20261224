import * as THREE from '../vendor/three.module.min.js';
import {
  LANDMARK_DEFS,
  SHARD_SPOTS,
  VILLA_LAYOUT,
  HIGHWAY_NODES,
  OBSERVATORY_ROAD_NODES,
  getTerrainHeight,
  getRoadDistance,
  isOnArchBridge,
} from './archipelago-heightfield.js';

// Instanced Mediterranean flora: umbrella pines, cypress avenues, silver olives, maquis shrubs, limestone
// outcrops and wildflower meadows, scattered by height, slope and clearance from roads and landmarks.

const CLEAR_ZONES = [
  { x: -42, z: 166, r: 13 },
  { x: -36.5, z: 158, r: 10 },
  { x: -38.5, z: 142, r: 12 },
  { x: -40.5, z: 126, r: 12 },
  { x: -28, z: 150, r: 10 },
  { x: -35, z: 176, r: 9 },
  { x: -60, z: 176, r: 10 },
];

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function slopeAt(x, z) {
  const e = 1.5;
  const dx = getTerrainHeight(x + e, z) - getTerrainHeight(x - e, z);
  const dz = getTerrainHeight(x, z + e) - getTerrainHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

function groundedHeight(x, z) {
  const r = 1.6;
  return Math.min(
    getTerrainHeight(x, z),
    getTerrainHeight(x + r, z),
    getTerrainHeight(x - r, z),
    getTerrainHeight(x, z + r),
    getTerrainHeight(x, z - r)
  );
}

function isClearOfStructures(x, z, landmarkR, shrineR, villaR) {
  for (const lm of LANDMARK_DEFS) {
    if (Math.hypot(x - lm.x, z - lm.z) < landmarkR) return false;
    if (Math.hypot(x - lm.shrineX, z - lm.shrineZ) < shrineR) return false;
  }
  for (const s of SHARD_SPOTS) if (Math.hypot(x - s.x, z - s.z) < 4.5) return false;
  for (const v of VILLA_LAYOUT) if (Math.hypot(x - v[0], z - v[1]) < villaR) return false;
  for (const c of CLEAR_ZONES) if (Math.hypot(x - c.x, z - c.z) < c.r) return false;
  return !isOnArchBridge(x, z);
}

class InstanceBatch {
  constructor(geometry, material, capacity, castShadow) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    this.count = 0;
    this.capacity = capacity;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.c = new THREE.Color();
  }

  add(x, y, z, sx, sy, sz, yaw, color, tilt = 0) {
    if (this.count >= this.capacity) return false;
    this.e.set(tilt, yaw, tilt * 0.6);
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz));
    this.mesh.setMatrixAt(this.count, this.m);
    this.mesh.setColorAt(this.count, this.c.set(color));
    this.count += 1;
    return true;
  }

  finish(group) {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
    group.add(this.mesh);
  }
}

function lumpyCrownGeometry(radius, detail, squash, seed) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const rand = seeded(seed);
  const bumps = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!bumps.has(key)) bumps.set(key, 0.82 + rand() * 0.36);
    const k = bumps.get(key);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * squash, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}

function plantCypressAvenue(batch, trunks, nodes, offset, spacing, rand) {
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = -(b.z - a.z) / len;
    const nz = (b.x - a.x) / len;
    for (let d = spacing * 0.5; d < len; d += spacing) {
      const t = d / len;
      const x = a.x + (b.x - a.x) * t + nx * offset;
      const z = a.z + (b.z - a.z) * t + nz * offset;
      const y = groundedHeight(x, z);
      if (y < 3 || slopeAt(x, z) > 0.5 || !isClearOfStructures(x, z, 20, 11, 7)) continue;
      if (getRoadDistance(x, z).any < 5.2) continue;
      const s = 0.9 + rand() * 0.3;
      batch.add(x, y + 5.0 * s, z, s, s * (1.0 + rand() * 0.25), s, rand() * 6.28, rand() > 0.5 ? '#3d6f3f' : '#356638');
      trunks.add(x, y + 0.6, z, 1, 0.6, 1, 0, '#6d4a2e');
    }
  }
}

export function buildVegetation(scene) {
  const group = new THREE.Group();
  group.name = 'SolmareVegetation';
  const rand = seeded(1224);

  const foliageMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, flatShading: true });
  const barkMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, flatShading: true });
  const bloomMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 });

  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new InstanceBatch(trunkGeo, barkMat, 900, true);
  const pines = new InstanceBatch(lumpyCrownGeometry(3.3, 1, 0.42, 7), foliageMat, 260, true);
  const cypressGeo = new THREE.ConeGeometry(1.15, 10, 7, 3);
  const cypress = new InstanceBatch(cypressGeo, foliageMat, 360, true);
  const olives = new InstanceBatch(lumpyCrownGeometry(1.55, 1, 0.75, 11), foliageMat, 240, true);
  const shrubs = new InstanceBatch(lumpyCrownGeometry(0.75, 0, 0.7, 19), foliageMat, 1400, false);
  const rocks = new InstanceBatch(new THREE.DodecahedronGeometry(1.4, 0), rockMat, 420, true);
  const blooms = new InstanceBatch(new THREE.IcosahedronGeometry(0.32, 0), bloomMat, 4200, false);

  const pineTones = ['#3f7a3a', '#4b8a40', '#36703a'];
  const oliveTones = ['#8ea56b', '#9bb07a', '#7f9a62'];
  const shrubTones = ['#557f3c', '#6c8f45', '#4a7438', '#87a050', '#a5a35a'];
  const bloomTones = ['#e2452f', '#f05a3c', '#9b7ed6', '#b590e8', '#f4cc4a', '#fff6e0'];
  const rockTones = ['#e4d6b8', '#d6c19c', '#efe5cf'];

  plantCypressAvenue(cypress, trunks, OBSERVATORY_ROAD_NODES, 7.4, 11, rand);
  plantCypressAvenue(cypress, trunks, OBSERVATORY_ROAD_NODES, -7.4, 13, rand);
  plantCypressAvenue(cypress, trunks, HIGHWAY_NODES.slice(6, 10), 7.6, 12, rand);
  plantCypressAvenue(cypress, trunks, HIGHWAY_NODES.slice(1, 5), -7.8, 14, rand);

  for (let i = 0; i < 26000; i++) {
    const x = (rand() - 0.5) * 470;
    const z = (rand() - 0.5) * 470;
    const y = groundedHeight(x, z);
    if (y < 1.2 || y > 44) continue;
    const slope = slopeAt(x, z);
    const roads = getRoadDistance(x, z);
    const roll = rand();
    const cluster = 0.5 + 0.5 * Math.sin(x * 0.043 + Math.cos(z * 0.031) * 2.2) * Math.cos(z * 0.052 - x * 0.012);

    if (roll < 0.05 && y > 4 && y < 38 && slope < 0.42 && roads.any > 8 && cluster > 0.45) {
      if (!isClearOfStructures(x, z, 24, 12, 8)) continue;
      const s = 0.8 + rand() * 0.55;
      const trunkH = 3.6 * s;
      trunks.add(x, y, z, 1.2 * s, trunkH, 1.2 * s, 0, '#6b4a30', (rand() - 0.5) * 0.18);
      pines.add(x, y + trunkH + 0.6, z, s * 1.1, s, s * 1.1, rand() * 6.28, pineTones[i % 3]);
    } else if (roll < 0.085 && y > 5 && y < 34 && slope < 0.3 && roads.any > 7) {
      if (!isClearOfStructures(x, z, 22, 11, 7)) continue;
      const s = 0.8 + rand() * 0.4;
      trunks.add(x, y, z, s, 1.4 * s, s, 0, '#7a6048', 0.12);
      olives.add(x, y + 1.4 * s + 1.0, z, s * 1.15, s, s * 1.15, rand() * 6.28, oliveTones[i % 3]);
    } else if (roll < 0.11 && y > 6 && slope < 0.5 && roads.any > 7 && cluster < 0.35) {
      if (!isClearOfStructures(x, z, 22, 11, 7)) continue;
      const s = 0.85 + rand() * 0.35;
      trunks.add(x, y, z, 0.8, 0.8, 0.8, 0, '#5e4129');
      cypress.add(x, y + 5.0 * s, z, s, s * (1.0 + rand() * 0.3), s, 0, i % 2 ? '#3d6f3f' : '#376a3a');
    } else if (roll < 0.17 && y > 2.2 && slope < 0.7 && roads.any > 5) {
      if (!isClearOfStructures(x, z, 16, 8, 5.5)) continue;
      const s = 0.7 + rand() * 1.1;
      shrubs.add(x, y + 0.45 * s, z, s * 1.2, s * 0.8, s, rand() * 6.28, shrubTones[i % 5]);
    } else if (roll < 0.19 && (slope > 0.3 || y > 30 || (y < 3.2 && y > 1.2)) && roads.any > 6) {
      if (!isClearOfStructures(x, z, 32, 12, 7)) continue;
      const s = 0.6 + rand() * 1.8;
      rocks.add(x, y + 0.1 * s, z, s * (1 + rand() * 0.6), s * (0.5 + rand() * 0.5), s, rand() * 6.28, rockTones[i % 3], rand() * 0.6);
    } else if (roll < 0.34 && y > 3.4 && y < 30 && slope < 0.32 && roads.any > 4.2 && cluster > 0.3) {
      if (!isClearOfStructures(x, z, 14, 6.5, 5)) continue;
      const tone = bloomTones[(((Math.floor(x * 0.05) + Math.floor(z * 0.07) + (i % 2)) % 6) + 6) % 6];
      for (let k = 0; k < 3; k++) {
        const bx = x + (rand() - 0.5) * 2.2;
        const bz = z + (rand() - 0.5) * 2.2;
        blooms.add(bx, getTerrainHeight(bx, bz) + 0.22, bz, 1, 0.7, 1, rand() * 6.28, tone);
      }
    }
  }

  for (const b of [trunks, pines, cypress, olives, shrubs, rocks, blooms]) b.finish(group);
  scene.add(group);
  return {
    group,
    counts: {
      pines: pines.count,
      cypress: cypress.count,
      olives: olives.count,
      shrubs: shrubs.count,
      rocks: rocks.count,
      blooms: blooms.count,
    },
  };
}
