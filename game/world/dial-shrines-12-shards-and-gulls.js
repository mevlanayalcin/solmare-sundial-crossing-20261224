import * as THREE from '../vendor/three.module.min.js';
import {
  ARCH_BRIDGE,
  LANDMARK_DEFS,
  SHARD_SPOTS,
  HIGHWAY_NODES,
  getBridgeDeckHeight,
  getTerrainHeight,
  getSurfaceHeight,
  VILLA_LAYOUT,
} from './archipelago-heightfield.js';

// The small things placed between the five landmarks: the stone and roof-tile textures they are built from, the
// sundial shrine at each landmark (gnomon, dial plate, beam that lights when it wakes), the 12 Sun Shards, the
// highway bollards and the gulls that wheel over the harbour.

export function createStoneBlockTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#eee3cb';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(130, 106, 76, 0.28)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    const offset = (row % 2) * 32;
    for (let col = 0; col < 4; col++) {
      const x = (col * 64 + offset) % 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 32);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createRoofTileTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cf5d39';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(92, 32, 16, 0.34)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 128; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
  }
  for (let x = 0; x < 128; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function createSundialShrine(def, mats) {
  const y = getSurfaceHeight(def.shrineX, def.shrineZ);
  const g = new THREE.Group();
  g.position.set(def.shrineX, y, def.shrineZ);

  const dais = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.5, 0.85, 12), mats.limestone);
  dais.position.y = 0.42;
  dais.receiveShadow = true;
  dais.castShadow = true;
  g.add(dais);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, 2.3, 8), mats.warmStone);
  plinth.position.y = 1.65;
  plinth.castShadow = true;
  g.add(plinth);

  const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.16, 8, 24), mats.brass);
  ringOuter.position.y = 4.2;
  ringOuter.castShadow = true;
  g.add(ringOuter);

  const ringInner = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.12, 8, 20), mats.brass);
  ringInner.position.y = 4.2;
  g.add(ringInner);

  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.82, 0), mats.amberGlow);
  crystal.position.y = 4.2;
  g.add(crystal);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(3.9, 4.65, 28),
    new THREE.MeshBasicMaterial({ color: '#fbbf24', side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.15;
  g.add(halo);

  // Orbiting solar energy motes visible when shrine is aligned
  const motesGroup = new THREE.Group();
  const moteGeo = new THREE.OctahedronGeometry(0.24, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const m = new THREE.Mesh(moteGeo, i % 2 === 0 ? mats.tealGlow : mats.amberGlow);
    m.position.set(Math.cos(a) * 3.1, 2.0 + (i % 5) * 1.1, Math.sin(a) * 3.1);
    motesGroup.add(m);
  }
  motesGroup.visible = false;
  g.add(motesGroup);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 1.35, 115, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  beam.position.y = 60;
  g.add(beam);

  return {
    id: def.id,
    def,
    group: g,
    x: def.shrineX,
    y,
    z: def.shrineZ,
    ringOuter,
    ringInner,
    crystal,
    beam,
    halo,
    motesGroup,
    aligned: false,
    phase: def.shrineX * 0.05 + def.shrineZ * 0.03,
  };
}

export function createSunShard(spot, mats) {
  const y = getSurfaceHeight(spot.x, spot.z);
  const g = new THREE.Group();
  g.position.set(spot.x, y, spot.z);

  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), mats.tealGlow);
  crystal.position.y = 1.95;
  g.add(crystal);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.09, 6, 18), mats.brass);
  ring.position.y = 1.95;
  ring.rotation.x = Math.PI / 3;
  g.add(ring);

  return {
    id: spot.id,
    label: spot.label,
    x: spot.x,
    y,
    z: spot.z,
    group: g,
    crystal,
    ring,
    collected: false,
    phase: spot.x * 0.1 + spot.z * 0.07,
  };
}

export function buildHighwayBollards(root, mats) {
  const bollardGeo = new THREE.CylinderGeometry(0.24, 0.3, 1.35, 7);
  const capGeo = new THREE.SphereGeometry(0.28, 7, 6);
  for (let i = 0; i < HIGHWAY_NODES.length - 1; i++) {
    const a = HIGHWAY_NODES[i];
    const b = HIGHWAY_NODES[i + 1];
    if (i === 5) continue;
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.floor(segLen / 18));
    const nx = -(b.z - a.z) / segLen;
    const nz = (b.x - a.x) / segLen;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      for (const side of [-1, 1]) {
        const bx = px + nx * side * 5.4;
        const bz = pz + nz * side * 5.4;
        const by = getTerrainHeight(bx, bz);
        if (by < 2.0) continue;
        const post = new THREE.Mesh(bollardGeo, mats.whitewash);
        post.position.set(bx, by + 0.65, bz);
        root.add(post);
        const cap = new THREE.Mesh(capGeo, mats.amberGlow);
        cap.position.set(bx, by + 1.42, bz);
        root.add(cap);
      }
    }
  }
}

export function buildSeaGulls(root) {
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  const wingGeo = new THREE.PlaneGeometry(1.6, 0.45);
  const centers = [
    [-95, 34, 105, 24], [-18, 36, 4, 32], [134, 30, 20, 26], [-140, 48, -72, 28], [16, 68, -168, 30],
  ];
  const gulls = [];
  for (let i = 0; i < centers.length; i++) {
    const [cx, y, cz, rad] = centers[i];
    for (let k = 0; k < 2; k++) {
      const g = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, mat);
      leftWing.position.x = -0.8;
      leftWing.rotation.x = Math.PI / 2;
      const rightWing = new THREE.Mesh(wingGeo, mat);
      rightWing.position.x = 0.8;
      rightWing.rotation.x = Math.PI / 2;
      g.add(leftWing, rightWing);
      root.add(g);
      gulls.push({
        mesh: g,
        leftWing,
        rightWing,
        cx,
        y: y + k * 4.5,
        cz,
        radius: rad + k * 9,
        speed: 0.34 + k * 0.08,
        phase: i * 1.4 + k * 2.7,
      });
    }
  }
  return gulls;
}
