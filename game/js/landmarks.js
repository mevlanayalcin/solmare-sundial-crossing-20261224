import * as THREE from '../vendor/three.module.min.js';
import {
  ARCH_BRIDGE,
  LANDMARK_DEFS,
  SHARD_SPOTS,
  HIGHWAY_NODES,
  getBridgeDeckHeight,
  getTerrainHeight,
  getSurfaceHeight,
  getRoadDistance,
} from './worldTerrain.js';

function createStoneBlockTexture() {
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

function createRoofTileTexture() {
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

export function buildArchipelagoLandmarks(scene) {
  const root = new THREE.Group();
  root.name = 'ArchipelagoLandmarks';

  const stoneTex = createStoneBlockTexture();
  const roofTex = createRoofTileTexture();

  const mats = {
    limestone: new THREE.MeshStandardMaterial({ color: '#f1e7d0', map: stoneTex, roughness: 0.8 }),
    warmStone: new THREE.MeshStandardMaterial({ color: '#dbc49f', map: stoneTex, roughness: 0.85 }),
    terracotta: new THREE.MeshStandardMaterial({ color: '#d4613b', map: roofTex, roughness: 0.72 }),
    crimson: new THREE.MeshStandardMaterial({ color: '#c43a31', roughness: 0.58 }),
    whitewash: new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.75 }),
    shutterBlue: new THREE.MeshStandardMaterial({ color: '#21678f', roughness: 0.6 }),
    brass: new THREE.MeshStandardMaterial({ color: '#e8b54c', roughness: 0.28, metalness: 0.8 }),
    copperDome: new THREE.MeshStandardMaterial({ color: '#2ea89c', roughness: 0.42, metalness: 0.48 }),
    wood: new THREE.MeshStandardMaterial({ color: '#7a5233', roughness: 0.88 }),
    sail: new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.85, side: THREE.DoubleSide }),
    cypress: new THREE.MeshStandardMaterial({ color: '#2c5b35', roughness: 0.9 }),
    pine: new THREE.MeshStandardMaterial({ color: '#42763e', roughness: 0.88 }),
    glassGlow: new THREE.MeshBasicMaterial({ color: '#fff1b3' }),
    amberGlow: new THREE.MeshStandardMaterial({
      color: '#f7b93c',
      emissive: '#f59e0b',
      emissiveIntensity: 0.92,
      roughness: 0.28,
    }),
    tealGlow: new THREE.MeshStandardMaterial({
      color: '#4ef2de',
      emissive: '#14b8a6',
      emissiveIntensity: 1.15,
      roughness: 0.2,
    }),
  };

  buildSolmareArchBridge(root, mats);
  const lighthouseRig = buildCapeFaroLighthouse(root, mats);
  const boats = buildHarborVillageAndBoats(root, mats);
  const windmillRotors = buildWindmillRidge(root, mats);
  buildSunkenAmphitheater(root, mats);
  const observatoryRig = buildSolsticeObservatory(root, mats);
  buildCoastalFoliageAndBollards(root, mats);
  const gulls = buildSeaGulls(root);

  const shrines = new Map();
  for (const def of LANDMARK_DEFS) {
    const shrine = createSundialShrine(def, mats);
    root.add(shrine.group);
    shrines.set(def.id, shrine);
  }

  const shards = SHARD_SPOTS.map((spot) => {
    const shard = createSunShard(spot, mats);
    root.add(shard.group);
    return shard;
  });

  const convergenceBeams = new Map();
  const obsTop = new THREE.Vector3(16, getTerrainHeight(16, -170) + 27, -170);
  for (const def of LANDMARK_DEFS) {
    if (def.id === 'observatory') continue;
    const sY = getSurfaceHeight(def.shrineX, def.shrineZ) + 6.5;
    const start = new THREE.Vector3(def.shrineX, sY, def.shrineZ);
    const len = start.distanceTo(obsTop);
    const beamGeo = new THREE.CylinderGeometry(0.42, 0.42, len, 8, 1, true);
    beamGeo.translate(0, len / 2, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#5ef2df',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(start);
    beam.lookAt(obsTop);
    beam.visible = false;
    root.add(beam);
    convergenceBeams.set(def.id, beam);
  }

  scene.add(root);

  return {
    root,
    shrines,
    shards,
    setShrineAligned(id, aligned) {
      const s = shrines.get(id);
      if (!s) return;
      s.aligned = aligned;
      s.crystal.material = aligned ? mats.tealGlow : mats.amberGlow;
      s.beam.material.color.set(aligned ? '#38f4dc' : '#fbbf24');
      s.beam.material.opacity = aligned ? 0.36 : 0.22;
      s.halo.material.color.set(aligned ? '#38f4dc' : '#fbbf24');
      s.motesGroup.visible = aligned;
      const link = convergenceBeams.get(id);
      if (link) link.visible = aligned;
    },
    update(dt, elapsed) {
      lighthouseRig.lanternGroup.rotation.y += dt * 0.72;
      for (let i = 0; i < windmillRotors.length; i++) {
        windmillRotors[i].rotation.z -= dt * (0.68 + i * 0.08);
      }
      observatoryRig.ringA.rotation.y += dt * 0.38;
      observatoryRig.ringB.rotation.x += dt * 0.28;
      observatoryRig.ringB.rotation.z -= dt * 0.19;

      for (const b of boats) {
        b.mesh.position.y = 0.25 + Math.sin(elapsed * 1.45 + b.phase) * 0.24;
        b.mesh.rotation.z = Math.sin(elapsed * 1.2 + b.phase) * 0.06;
        b.mesh.rotation.x = Math.cos(elapsed * 0.95 + b.phase) * 0.04;
      }

      for (const g of gulls) {
        const a = elapsed * g.speed + g.phase;
        g.mesh.position.set(
          g.cx + Math.cos(a) * g.radius,
          g.y + Math.sin(elapsed * 2.0 + g.phase) * 1.4,
          g.cz + Math.sin(a) * g.radius
        );
        g.mesh.rotation.y = -a;
        const flap = Math.sin(elapsed * 6.5 + g.phase * 3) * 0.32;
        g.leftWing.rotation.z = flap;
        g.rightWing.rotation.z = -flap;
      }

      for (const s of shrines.values()) {
        const spin = s.aligned ? 1.85 : 0.62;
        s.ringOuter.rotation.y += dt * spin;
        s.ringInner.rotation.x += dt * spin * 0.85;
        s.crystal.position.y = 4.2 + Math.sin(elapsed * 2.6 + s.phase) * 0.38;
        s.crystal.rotation.y += dt * (s.aligned ? 2.1 : 0.9);
        const pulse = 0.9 + 0.18 * Math.sin(elapsed * 3.1 + s.phase);
        s.beam.scale.set(pulse, 1, pulse);
        if (s.aligned) {
          s.motesGroup.rotation.y += dt * 1.3;
          s.motesGroup.children.forEach((m, idx) => {
            m.position.y = 1.6 + ((elapsed * 1.8 + idx * 0.7) % 6.2);
          });
        }
      }

      for (const sh of shards) {
        if (sh.collected) continue;
        sh.crystal.rotation.y += dt * 1.8;
        sh.crystal.position.y = 1.95 + Math.sin(elapsed * 2.8 + sh.phase) * 0.32;
        sh.ring.rotation.z += dt * 1.1;
      }
    },
  };
}

function buildSolmareArchBridge(root, mats) {
  const g = new THREE.Group();
  const dx = ARCH_BRIDGE.end.x - ARCH_BRIDGE.start.x;
  const dz = ARCH_BRIDGE.end.z - ARCH_BRIDGE.start.z;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const nx = -uz;
  const nz = ux;

  const segs = 24;
  const deckW = ARCH_BRIDGE.deckHalfWidth * 2;
  const segLen = len / segs + 0.35;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const tm = (t0 + t1) * 0.5;
    const y0 = getBridgeDeckHeight(t0);
    const y1 = getBridgeDeckHeight(t1);
    const ym = (y0 + y1) * 0.5;
    const pitch = Math.atan2(y1 - y0, len / segs);
    const cx = ARCH_BRIDGE.start.x + dx * tm;
    const cz = ARCH_BRIDGE.start.z + dz * tm;

    const span = new THREE.Group();
    span.position.set(cx, ym, cz);
    span.rotation.y = angle;
    span.rotation.x = -pitch;

    const road = new THREE.Mesh(new THREE.BoxGeometry(deckW, 1.35, segLen), mats.warmStone);
    road.position.y = -0.68;
    road.receiveShadow = true;
    road.castShadow = true;
    span.add(road);

    // Subtle inlaid golden centerline stone marker every other span
    if (i % 2 === 0) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, segLen * 0.55), mats.brass);
      dash.position.y = 0.03;
      span.add(dash);
    }

    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, segLen), mats.limestone);
      wall.position.set(side * (ARCH_BRIDGE.deckHalfWidth - 0.35), 0.55, 0);
      wall.castShadow = true;
      wall.receiveShadow = true;
      span.add(wall);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.28, segLen), mats.terracotta);
      trim.position.set(side * (ARCH_BRIDGE.deckHalfWidth - 0.35), 1.32, 0);
      span.add(trim);
    }
    g.add(span);
  }

  const pierCount = 6;
  for (let i = 0; i < pierCount; i++) {
    const t = i / (pierCount - 1);
    const px = ARCH_BRIDGE.start.x + dx * t;
    const pz = ARCH_BRIDGE.start.z + dz * t;
    const topY = getBridgeDeckHeight(t) - 0.8;
    const pierH = topY + 12;

    const pier = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.9, pierH, 4.4), mats.limestone);
    pier.position.set(px, topY - pierH / 2, pz);
    pier.rotation.y = angle;
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 4.2, 6), mats.warmStone);
    plinth.position.set(px, 0.2, pz);
    g.add(plinth);

    for (const side of [-1, 1]) {
      const lx = px + nx * side * (ARCH_BRIDGE.deckHalfWidth - 0.35);
      const lz = pz + nz * side * (ARCH_BRIDGE.deckHalfWidth - 0.35);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.3, 7), mats.brass);
      post.position.set(lx, topY + 3.2, lz);
      g.add(post);
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mats.amberGlow);
      lamp.position.set(lx, topY + 5.05, lz);
      g.add(lamp);
    }

    if (i < pierCount - 1) {
      const tm = (i + 0.5) / (pierCount - 1);
      const ax = ARCH_BRIDGE.start.x + dx * tm;
      const az = ARCH_BRIDGE.start.z + dz * tm;
      const archSpan = len / (pierCount - 1);
      const archR = archSpan * 0.42;
      const archY = getBridgeDeckHeight(tm) - archR - 1.25;

      const archGeo = new THREE.TorusGeometry(archR, 1.15, 8, 18, Math.PI);
      const archGroup = new THREE.Group();
      archGroup.position.set(ax, archY, az);
      archGroup.rotation.y = angle + Math.PI / 2;
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(archGeo, mats.limestone);
        rib.position.z = side * (ARCH_BRIDGE.deckHalfWidth - 1.2);
        rib.castShadow = true;
        archGroup.add(rib);
      }
      g.add(archGroup);
    }
  }

  for (const tEnd of [0.02, 0.98]) {
    const gx = ARCH_BRIDGE.start.x + dx * tEnd;
    const gz = ARCH_BRIDGE.start.z + dz * tEnd;
    const gy = getBridgeDeckHeight(tEnd);
    const gate = new THREE.Group();
    gate.position.set(gx, gy, gz);
    gate.rotation.y = angle;
    for (const s of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, 8.2, 1.6), mats.limestone);
      col.position.set(s * (ARCH_BRIDGE.deckHalfWidth - 0.1), 4.1, 0);
      col.castShadow = true;
      gate.add(col);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), mats.brass);
      finial.position.set(s * (ARCH_BRIDGE.deckHalfWidth - 0.1), 8.6, 0);
      gate.add(finial);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(deckW + 1.6, 1.3, 1.8), mats.terracotta);
    lintel.position.set(0, 7.6, 0);
    gate.add(lintel);
    g.add(gate);
  }

  root.add(g);
}

function buildCapeFaroLighthouse(root, mats) {
  const lx = -102;
  const lz = 104;
  const ly = getTerrainHeight(lx, lz);
  const g = new THREE.Group();
  g.position.set(lx, ly, lz);

  const bastion = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 8.4, 4.4, 8), mats.warmStone);
  bastion.position.y = 1.7;
  bastion.castShadow = true;
  bastion.receiveShadow = true;
  g.add(bastion);

  const bandHeights = [5.4, 4.8, 4.8, 4.8, 4.6];
  let curY = 3.9;
  let rBot = 4.6;
  for (let i = 0; i < bandHeights.length; i++) {
    const h = bandHeights[i];
    const rTop = rBot - 0.42;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, h, 18),
      i % 2 === 0 ? mats.whitewash : mats.crimson
    );
    band.position.y = curY + h / 2;
    band.castShadow = true;
    band.receiveShadow = true;
    g.add(band);
    curY += h;
    rBot = rTop;
  }

  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.1, 0.9, 18), mats.terracotta);
  gallery.position.y = curY + 0.45;
  g.add(gallery);

  const glass = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 3.8, 14), mats.glassGlow);
  glass.position.y = curY + 2.8;
  g.add(glass);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.85, 3.4, 16), mats.crimson);
  roof.position.y = curY + 6.2;
  g.add(roof);

  const lanternGroup = new THREE.Group();
  lanternGroup.position.y = curY + 2.8;
  const beamGeo = new THREE.ConeGeometry(7.5, 68, 12, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, 34);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#ffe58f',
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const b1 = new THREE.Mesh(beamGeo, beamMat);
  const b2 = new THREE.Mesh(beamGeo, beamMat);
  b2.rotation.y = Math.PI;
  lanternGroup.add(b1, b2);
  g.add(lanternGroup);

  const cottage = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.4, 6.2), mats.whitewash);
  cottage.position.set(8.2, 2.2, 3.2);
  cottage.rotation.y = -0.3;
  cottage.castShadow = true;
  g.add(cottage);
  const cottageRoof = new THREE.Mesh(new THREE.ConeGeometry(6.8, 2.8, 4), mats.terracotta);
  cottageRoof.position.set(8.2, 5.7, 3.2);
  cottageRoof.rotation.y = Math.PI / 4 - 0.3;
  g.add(cottageRoof);

  root.add(g);
  return { group: g, lanternGroup };
}

function addMediterraneanVilla(root, mats, vx, vz, w, h, d, rot) {
  const vy = getTerrainHeight(vx, vz);
  if (vy < 2.0) return;
  const v = new THREE.Group();
  v.position.set(vx, vy, vz);
  v.rotation.y = rot;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 1.0, d + 0.5), mats.warmStone);
  plinth.position.y = 0.45;
  v.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.whitewash);
  body.position.y = h / 2 + 0.4;
  body.castShadow = true;
  body.receiveShadow = true;
  v.add(body);

  // Mediterranean azure shuttered windows & wooden doorway on front & back facades
  for (const side of [-1, 1]) {
    for (const wx of [-w * 0.26, w * 0.26]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.45, 0.22), mats.shutterBlue);
      win.position.set(wx, h * 0.62 + 0.4, side * (d / 2 + 0.04));
      v.add(win);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.2, 0.22), mats.wood);
    door.position.set(0, 1.5, side * (d / 2 + 0.04));
    v.add(door);
  }

  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.6, 4), mats.terracotta);
  roof.position.y = h + 1.65;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  v.add(roof);
  root.add(v);
}

function buildHarborVillageAndBoats(root, mats) {
  const villas = [
    [-70, 114, 7.2, 5.2, 6.0, 0.25],
    [-61, 108, 6.4, 6.4, 5.8, -0.18],
    [-82, 126, 6.8, 4.8, 5.6, 0.4],
    [-51, 115, 7.6, 5.0, 6.2, -0.35],
    [-66, 130, 8.0, 5.8, 6.6, 0.1],
    [-38, 134, 6.5, 4.8, 5.8, -0.22],
  ];
  for (const [vx, vz, w, h, d, rot] of villas) {
    addMediterraneanVilla(root, mats, vx, vz, w, h, d, rot);
  }

  const dock = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.7, 22), mats.wood);
  dock.position.set(-28, 1.15, 58);
  dock.rotation.y = 0.22;
  dock.receiveShadow = true;
  root.add(dock);

  const boatCoords = [
    [-12, 32, 0.6], [8, 22, -0.4], [-34, 16, 1.1],
    [48, 32, -0.8], [58, -8, 0.45], [-76, 18, 0.9],
    [-58, 4, -0.5], [24, 42, 0.35],
  ];
  const boats = [];
  for (let i = 0; i < boatCoords.length; i++) {
    const [bx, bz, rot] = boatCoords[i];
    if (getTerrainHeight(bx, bz) > -0.6) continue;
    const b = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 7.0), mats.whitewash);
    hull.position.y = 0.55;
    hull.castShadow = true;
    b.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.35, 7.1), mats.terracotta);
    stripe.position.y = 0.85;
    b.add(stripe);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 8.2, 6), mats.wood);
    mast.position.set(0, 4.6, 0.2);
    b.add(mast);
    const sailGeo = new THREE.BufferGeometry();
    sailGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 1.8, 0.4, 0, 8.4, 0.4, 0, 2.2, -3.6], 3)
    );
    sailGeo.computeVertexNormals();
    const sail = new THREE.Mesh(sailGeo, mats.sail);
    b.add(sail);
    b.position.set(bx, 0.25, bz);
    b.rotation.y = rot;
    root.add(b);
    boats.push({ mesh: b, phase: i * 1.15 });
  }
  return boats;
}

function buildWindmillRidge(root, mats) {
  const spots = [
    [-146, -74, 0.65, 1.15],
    [-162, -56, 0.85, 0.96],
    [-132, -92, 0.48, 1.02],
  ];
  const rotors = [];
  for (const [wx, wz, yaw, sc] of spots) {
    const wy = getTerrainHeight(wx, wz);
    const g = new THREE.Group();
    g.position.set(wx, wy, wz);
    g.rotation.y = yaw;
    g.scale.setScalar(sc);

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.6, 13.5, 14), mats.whitewash);
    tower.position.y = 6.75;
    tower.castShadow = true;
    tower.receiveShadow = true;
    g.add(tower);

    const baseBand = new THREE.Mesh(new THREE.CylinderGeometry(4.65, 4.9, 2.2, 14), mats.warmStone);
    baseBand.position.y = 1.1;
    g.add(baseBand);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(3.6, 3.8, 14), mats.terracotta);
    cap.position.y = 15.3;
    cap.castShadow = true;
    g.add(cap);

    const hub = new THREE.Group();
    hub.position.set(0, 12.2, 3.4);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 10), mats.wood);
    axle.rotation.x = Math.PI / 2;
    hub.add(axle);

    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group();
      arm.rotation.z = (k * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 9.2, 0.28), mats.wood);
      spar.position.y = 4.6;
      arm.add(spar);
      const canvas = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 7.6), mats.sail);
      canvas.position.set(1.15, 5.0, 0.16);
      canvas.castShadow = true;
      arm.add(canvas);
      hub.add(arm);
    }
    g.add(hub);
    rotors.push(hub);
    root.add(g);
  }
  return rotors;
}

function buildSunkenAmphitheater(root, mats) {
  const ax = 136;
  const az = 22;
  const ay = getTerrainHeight(ax, az);
  const g = new THREE.Group();
  g.position.set(ax, ay, az);
  // Orient semicircular seating & grand fluted colonnade on the North/East arc so approaching from SW frames it majestically!
  g.rotation.y = Math.PI * 0.72;

  const floor = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.0, 0.6, 28), mats.limestone);
  floor.position.y = 0.2;
  floor.receiveShadow = true;
  g.add(floor);
  const mosaic = new THREE.Mesh(new THREE.RingGeometry(4.5, 8.8, 24), mats.terracotta);
  mosaic.rotation.x = -Math.PI / 2;
  mosaic.position.y = 0.54;
  g.add(mosaic);
  const sunRing = new THREE.Mesh(new THREE.RingGeometry(2.2, 3.8, 24), mats.brass);
  sunRing.rotation.x = -Math.PI / 2;
  sunRing.position.y = 0.56;
  g.add(sunRing);

  for (let tier = 0; tier < 4; tier++) {
    const r = 13.0 + tier * 2.55;
    const h = 1.2 + tier * 1.15;
    const arcSegs = 13;
    for (let s = 0; s < arcSegs; s++) {
      const a = -Math.PI * 0.62 + (s / (arcSegs - 1)) * Math.PI * 1.24;
      const block = new THREE.Mesh(new THREE.BoxGeometry(3.8, h, 2.3), mats.limestone);
      block.position.set(Math.sin(a) * r, h / 2, Math.cos(a) * r);
      block.rotation.y = a;
      block.castShadow = true;
      block.receiveShadow = true;
      g.add(block);
    }
  }

  const colR = 23.0;
  const colCount = 11;
  for (let i = 0; i < colCount; i++) {
    const a = -Math.PI * 0.58 + (i / (colCount - 1)) * Math.PI * 1.16;
    const intact = i !== 3 && i !== 7;
    const colH = intact ? 11.2 : 5.6;
    const cx = Math.sin(a) * colR;
    const cz = Math.cos(a) * colR;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.3, 2.3), mats.warmStone);
    plinth.position.set(cx, 4.6, cz);
    g.add(plinth);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, colH, 10), mats.limestone);
    shaft.position.set(cx, 5.2 + colH / 2, cz);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    if (intact) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.2), mats.warmStone);
      cap.position.set(cx, 5.2 + colH + 0.45, cz);
      g.add(cap);
    }
  }

  for (const idx of [0, 1, 4, 5, 8, 9]) {
    const a1 = -Math.PI * 0.58 + (idx / (colCount - 1)) * Math.PI * 1.16;
    const a2 = -Math.PI * 0.58 + ((idx + 1) / (colCount - 1)) * Math.PI * 1.16;
    const am = (a1 + a2) * 0.5;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.9, 1.2, 1.65), mats.terracotta);
    beam.position.set(Math.sin(am) * colR, 17.2, Math.cos(am) * colR);
    beam.rotation.y = am;
    beam.castShadow = true;
    g.add(beam);
  }

  root.add(g);
}

function buildSolsticeObservatory(root, mats) {
  const ox = 16;
  const oz = -170;
  const oy = getTerrainHeight(ox, oz);
  const g = new THREE.Group();
  g.position.set(ox, oy, oz);

  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 18.2, 5.2, 24), mats.warmStone);
  base1.position.y = 0.4;
  base1.receiveShadow = true;
  base1.castShadow = true;
  g.add(base1);

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 12.6, 11.2, 24), mats.limestone);
  drum.position.y = 8.4;
  drum.castShadow = true;
  drum.receiveShadow = true;
  g.add(drum);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 10.6, 10), mats.whitewash);
    col.position.set(Math.cos(a) * 14.0, 8.2, Math.sin(a) * 14.0);
    col.castShadow = true;
    g.add(col);
  }
  const cornice = new THREE.Mesh(new THREE.TorusGeometry(13.8, 0.9, 8, 28), mats.terracotta);
  cornice.rotation.x = Math.PI / 2;
  cornice.position.y = 13.7;
  g.add(cornice);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(11.4, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
    mats.copperDome
  );
  dome.position.y = 13.8;
  dome.castShadow = true;
  g.add(dome);

  const armillaryY = 27.6;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.3, 8.5, 10), mats.brass);
  spire.position.y = 24.4;
  g.add(spire);

  const ringA = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.45, 10, 32), mats.brass);
  ringA.position.y = armillaryY;
  ringA.castShadow = true;
  g.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(5.0, 0.36, 10, 28), mats.brass);
  ringB.position.y = armillaryY;
  ringB.castShadow = true;
  g.add(ringB);

  const coreOrb = new THREE.Mesh(new THREE.OctahedronGeometry(1.85, 1), mats.amberGlow);
  coreOrb.position.y = armillaryY;
  g.add(coreOrb);

  // Two separate ceremonial stair flights keeping the flat Sundial Terrace (z=-137..-147) 100% clear
  const stairFlights = [
    { startZ: -126.5, endZ: -134.8, count: 5 },
    { startZ: -149.0, endZ: -151.6, count: 3 },
  ];
  for (const fl of stairFlights) {
    for (let i = 0; i < fl.count; i++) {
      const t = fl.count > 1 ? i / (fl.count - 1) : 0;
      const sz = fl.startZ + (fl.endZ - fl.startZ) * t;
      const sy = getTerrainHeight(16, sz);
      const step = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.8, 1.45), mats.limestone);
      step.name = 'ObservatoryStairStep';
      step.position.set(16, sy - 0.25, sz);
      step.receiveShadow = true;
      root.add(step);
    }
  }

  root.add(g);
  return { group: g, ringA, ringB, coreOrb };
}

function createSundialShrine(def, mats) {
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

function createSunShard(spot, mats) {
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

function buildCoastalFoliageAndBollards(root, mats) {
  let seed = 20261224;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 2.2, 6);
  const cypressGeo = new THREE.ConeGeometry(1.25, 8.6, 8);
  const pineCrownGeo = new THREE.SphereGeometry(3.2, 9, 7);
  const boulderGeo = new THREE.DodecahedronGeometry(2.1, 0);

  for (let i = 0; i < 185; i++) {
    const x = (rand() - 0.5) * 440;
    const z = (rand() - 0.5) * 420;
    const y = getTerrainHeight(x, z);
    if (y < 4.5 || y > 36) continue;
    const rd = getRoadDistance(x, z);
    if (rd.any < 9.5) continue;

    let tooClose = false;
    for (const lm of LANDMARK_DEFS) {
      if (Math.hypot(x - lm.x, z - lm.z) < 26 || Math.hypot(x - lm.shrineX, z - lm.shrineZ) < 12) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const kind = rand();
    if (kind < 0.5) {
      const sc = 0.85 + rand() * 0.55;
      const t = new THREE.Group();
      t.position.set(x, y, z);
      const tr = new THREE.Mesh(trunkGeo, mats.wood);
      tr.position.y = 1.0;
      const cr = new THREE.Mesh(cypressGeo, mats.cypress);
      cr.position.y = 5.4 * sc;
      cr.scale.set(sc, sc, sc);
      cr.castShadow = true;
      t.add(tr, cr);
      root.add(t);
    } else if (kind < 0.84) {
      const sc = 0.85 + rand() * 0.5;
      const t = new THREE.Group();
      t.position.set(x, y, z);
      const tr = new THREE.Mesh(trunkGeo, mats.wood);
      tr.scale.set(1.1, 2.1 * sc, 1.1);
      tr.position.y = 2.1 * sc;
      const cr = new THREE.Mesh(pineCrownGeo, mats.pine);
      cr.scale.set(1.15 * sc, 0.48 * sc, 1.15 * sc);
      cr.position.y = 4.6 * sc;
      cr.castShadow = true;
      t.add(tr, cr);
      root.add(t);
    } else {
      const b = new THREE.Mesh(boulderGeo, mats.warmStone);
      b.position.set(x, y + 0.5, z);
      b.scale.set(0.8 + rand() * 1.1, 0.6 + rand() * 0.6, 0.8 + rand() * 1.1);
      b.rotation.set(rand(), rand() * 3, rand());
      b.castShadow = true;
      root.add(b);
    }
  }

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

function buildSeaGulls(root) {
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
