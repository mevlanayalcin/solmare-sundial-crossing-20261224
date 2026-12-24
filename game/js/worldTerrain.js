import * as THREE from '../vendor/three.module.min.js';

export const WORLD_HALF = 310;
export const SEA_LEVEL = 0.0;

export const ARCH_BRIDGE = {
  start: { x: -44, z: 48 },
  end: { x: 10, z: -44 },
  deckHalfWidth: 5.8,
  baseY: 14.2,
  crownY: 1.4,
};

export const HIGHWAY_NODES = [
  { x: -46, z: 168 },
  { x: -72, z: 148 },
  { x: -94, z: 120 },
  { x: -72, z: 94 },
  { x: -54, z: 70 },
  { x: -44, z: 48 },
  { x: 10, z: -44 },
  { x: 24, z: -64 },
  { x: -18, z: -86 },
  { x: -74, z: -84 },
  { x: -130, z: -66 },
];

export const OBSERVATORY_ROAD_NODES = [
  { x: 24, z: -64 },
  { x: 38, z: -96 },
  { x: 22, z: -120 },
  { x: 16, z: -126 },
];

export const CAUSEWAY_TRAIL_NODES = [
  { x: -46, z: 168 },
  { x: 4, z: 142 },
  { x: 52, z: 110 },
  { x: 96, z: 74 },
  { x: 118, z: 44 },
  { x: 114, z: 8 },
  { x: 96, z: -34 },
  { x: 58, z: -58 },
  { x: 24, z: -64 },
];

export const LANDMARK_DEFS = [
  {
    id: 'lighthouse',
    name: 'Cape Faro Lighthouse',
    region: 'Cape Faro Bluff',
    x: -102,
    z: 104,
    shrineX: -88,
    shrineZ: 114,
    elevationHint: '15m',
    description: 'Crimson-and-white harbor beacon overlooking Solmare Quay.',
  },
  {
    id: 'bridge',
    name: 'Solmare Arch Bridge',
    region: 'Strait of Solmare',
    x: -17,
    z: 2,
    shrineX: 24,
    shrineZ: -58,
    elevationHint: '16m',
    description: 'Five-arch limestone viaduct spanning the turquoise strait.',
  },
  {
    id: 'amphitheater',
    name: 'Sunken Amphitheater',
    region: 'Eastern Terraced Cove',
    x: 136,
    z: 22,
    shrineX: 136,
    shrineZ: 22,
    elevationHint: '7m',
    description: 'Ancient sun-mosaic stone colonnade beside shallow coral waters.',
  },
  {
    id: 'windmills',
    name: 'Windmill Ridge',
    region: 'Western Olive Terrace',
    x: -146,
    z: -74,
    shrineX: -130,
    shrineZ: -64,
    elevationHint: '27m',
    description: 'Aegean stone windmills turning in the sea breeze above the strait.',
  },
  {
    id: 'observatory',
    name: 'Solstice Observatory',
    region: 'Northern Golden Peak',
    x: 16,
    z: -170,
    shrineX: 16,
    shrineZ: -142,
    elevationHint: '34m',
    description: 'Gilded brass armillary dome crowning the summit of Solmare.',
  },
];

export const SHARD_SPOTS = [
  { id: 's1', x: -64, z: 130, label: 'Harbor Overlook' },
  { id: 's2', x: 34, z: 122, label: 'Coral Spit' },
  { id: 's3', x: 88, z: 80, label: 'Causeway Arch' },
  { id: 's4', x: 110, z: -18, label: 'Cove Cliff' },
  { id: 's5', x: -38, z: -88, label: 'Olive Pass' },
  { id: 's6', x: -112, z: -42, label: 'Zephyr Ledge' },
  { id: 's7', x: 46, z: -112, label: 'Sunstone Bend' },
  { id: 's8', x: -12, z: -144, label: 'Summit Stair' },
];

const bridgeDx = ARCH_BRIDGE.end.x - ARCH_BRIDGE.start.x;
const bridgeDz = ARCH_BRIDGE.end.z - ARCH_BRIDGE.start.z;
const bridgeLen = Math.hypot(bridgeDx, bridgeDz);
const bridgeUx = bridgeDx / bridgeLen;
const bridgeUz = bridgeDz / bridgeLen;
const bridgeNx = -bridgeUz;
const bridgeNz = bridgeUx;

function gauss(x, z, cx, cz, rx, rz, amp) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return amp * Math.exp(-(dx * dx + dz * dz));
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, z) {
  const s1 = Math.sin(x * 0.029 + z * 0.017) * Math.cos(z * 0.023 - x * 0.013);
  const s2 = Math.sin(x * 0.067 - z * 0.053 + 1.4) * 0.5;
  const s3 = Math.cos(x * 0.13 + z * 0.11 - 0.8) * 0.25;
  return (s1 + s2 + s3) / 1.75;
}

function distToPolyline(x, z, pts) {
  let best = Infinity;
  let bestT = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq)) : 0;
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) {
      best = d;
      bestT = (i + t) / (pts.length - 1);
    }
  }
  return { dist: best, frac: bestT };
}

function createProceduralGrainTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f3f1ea';
  ctx.fillRect(0, 0, 256, 256);
  let s = 918273;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 2400; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const w = 1 + rnd() * 4;
    const h = 1 + rnd() * 3;
    const v = Math.floor(218 + rnd() * 36);
    ctx.fillStyle = `rgb(${v},${v - 2},${v - 7})`;
    ctx.fillRect(x, y, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(34, 34);
  return tex;
}

export function getBridgeProjection(x, z) {
  const rx = x - ARCH_BRIDGE.start.x;
  const rz = z - ARCH_BRIDGE.start.z;
  const along = rx * bridgeUx + rz * bridgeUz;
  const t = along / bridgeLen;
  const perp = rx * bridgeNx + rz * bridgeNz;
  return { t, along, perp, length: bridgeLen, ux: bridgeUx, uz: bridgeUz, nx: bridgeNx, nz: bridgeNz };
}

export function getBridgeDeckHeight(t) {
  const arch = Math.sin(Math.max(0, Math.min(1, t)) * Math.PI) * ARCH_BRIDGE.crownY;
  return ARCH_BRIDGE.baseY + arch;
}

export function getRoadDistance(x, z) {
  const dHighway = distToPolyline(x, z, HIGHWAY_NODES).dist;
  const dObs = distToPolyline(x, z, OBSERVATORY_ROAD_NODES).dist;
  const dTrail = distToPolyline(x, z, CAUSEWAY_TRAIL_NODES).dist;
  return {
    highway: Math.min(dHighway, dObs),
    trail: dTrail,
    any: Math.min(dHighway, dObs, dTrail),
  };
}

export function getTerrainHeight(x, z) {
  let h = -8.5;

  h += gauss(x, z, -55, 138, 92, 68, 22.5);
  h += gauss(x, z, -44, 174, 46, 38, 12.5);
  h += gauss(x, z, -106, 108, 44, 40, 17.5);
  h += gauss(x, z, -46, 56, 36, 30, 18.5);
  h -= gauss(x, z, -52, 92, 26, 20, 5.5);

  h += gauss(x, z, 124, 16, 70, 76, 20.5);
  h += gauss(x, z, 152, -16, 48, 52, 16.0);
  h -= gauss(x, z, 136, 22, 24, 24, 5.8);
  h += gauss(x, z, 42, 114, 46, 26, 12.0);
  h += gauss(x, z, 84, 82, 38, 28, 12.8);

  h += gauss(x, z, 18, -68, 72, 52, 22.0);
  h += gauss(x, z, -126, -72, 78, 58, 28.5);
  h += gauss(x, z, -152, -78, 42, 36, 11.0);
  h += gauss(x, z, 16, -168, 76, 62, 42.0);
  h += gauss(x, z, 16, -170, 34, 30, 9.5);
  h += gauss(x, z, -45, -135, 58, 44, 18.0);
  h += gauss(x, z, 86, -86, 54, 44, 18.0);

  const proj = getBridgeProjection(x, z);
  const straitDist = Math.abs(proj.perp) / 96;
  const straitSpan = Math.exp(-Math.pow((proj.t - 0.5) / 0.34, 2)) * Math.exp(-straitDist * straitDist);
  h -= 24.5 * straitSpan;

  const relief = valueNoise2D(x, z) * 2.4 + valueNoise2D(x * 2.1 + 19, z * 2.1 - 11) * 0.7;
  h += relief * smoothstep(-4, 10, h);

  const flatten = (cx, cz, innerR, outerR, targetY) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d < outerR) {
      const k = 1 - smoothstep(innerR, outerR, d);
      h = h * (1 - k) + targetY * k;
    }
  };
  flatten(-102, 104, 11, 24, 15.2);
  flatten(-88, 114, 7, 16, 11.6);
  flatten(-44, 48, 8, 20, ARCH_BRIDGE.baseY);
  flatten(10, -44, 8, 20, ARCH_BRIDGE.baseY);
  flatten(24, -58, 9, 20, 14.4);
  flatten(136, 22, 14, 28, 6.2);
  flatten(-146, -74, 16, 32, 27.0);
  flatten(-130, -64, 8, 18, 25.4);
  flatten(16, -170, 16, 30, 41.5);
  flatten(16, -126, 8, 18, 26.5);
  flatten(16, -142, 8.6, 9.4, 33.5);
  flatten(-46, 168, 9, 20, 21.0);

  const causewaySeg = distToPolyline(x, z, CAUSEWAY_TRAIL_NODES.slice(1, 5));
  if (causewaySeg.dist < 13) {
    const k = 1 - smoothstep(4.6, 13, causewaySeg.dist);
    const deck = Math.max(h, 2.75);
    h = h * (1 - k) + deck * k;
  }

  if (Math.abs(x - 16) < 8 && z <= -126 && z >= -134.8) {
    const t = Math.max(0, Math.min(1, (-126 - z) / 8.8));
    const k = 1 - smoothstep(4.2, 8, Math.abs(x - 16));
    const stairY = 26.5 + t * 7.0;
    h = h * (1 - k) + stairY * k;
  }
  if (Math.abs(x - 16) < 8 && z <= -148.9 && z >= -151.8) {
    const t = Math.max(0, Math.min(1, (-148.9 - z) / 2.9));
    const k = 1 - smoothstep(4.2, 8, Math.abs(x - 16));
    const stairY = 33.5 + t * 8.0;
    h = h * (1 - k) + stairY * k;
  }

  const edgeR = Math.hypot(x, z);
  if (edgeR > 235) {
    h -= smoothstep(235, 340, edgeR) * 28;
  }

  return h;
}

export function isOnArchBridge(x, z) {
  const p = getBridgeProjection(x, z);
  return p.t >= -0.04 && p.t <= 1.04 && Math.abs(p.perp) <= ARCH_BRIDGE.deckHalfWidth + 0.35;
}

export function getSurfaceHeight(x, z) {
  const groundY = getTerrainHeight(x, z);
  const p = getBridgeProjection(x, z);
  if (p.t >= -0.05 && p.t <= 1.05 && Math.abs(p.perp) <= ARCH_BRIDGE.deckHalfWidth) {
    const deckY = getBridgeDeckHeight(p.t);
    if (deckY > groundY - 0.6) return deckY;
  }
  return groundY;
}

export function getSurfaceNormal(x, z, target = new THREE.Vector3()) {
  const eps = 0.8;
  const hL = getSurfaceHeight(x - eps, z);
  const hR = getSurfaceHeight(x + eps, z);
  const hD = getSurfaceHeight(x, z - eps);
  const hU = getSurfaceHeight(x, z + eps);
  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}

export function getRegionName(x, z) {
  let best = LANDMARK_DEFS[0];
  let bestD = Infinity;
  for (const lm of LANDMARK_DEFS) {
    const d = Math.hypot(x - lm.x, z - lm.z);
    if (d < bestD) {
      bestD = d;
      best = lm;
    }
  }
  if (bestD < 75) return best.region;
  if (z > 135 && x > -90 && x < 10) return 'Golden Cliff Overlook';
  if (x > 30 && z > 55) return 'Coral Causeway';
  if (z > 65 && x < -25) return 'Solmare Harbor';
  return 'Solmare Coastal Highway';
}

export function createTerrainSystem(scene) {
  const group = new THREE.Group();
  group.name = 'SolmareTerrain';

  const size = 680;
  const segs = 224;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color('#ecd6a4');
  const cWetSand = new THREE.Color('#c8b082');
  const cGrass = new THREE.Color('#6f9b4d');
  const cOlive = new THREE.Color('#4a753c');
  const cCliff = new THREE.Color('#cc9f6d');
  const cLimestone = new THREE.Color('#e3d4b4');
  const cRoad = new THREE.Color('#dfc098');
  const cTrail = new THREE.Color('#cb9665');
  const tmpColor = new THREE.Color();
  const nrm = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getTerrainHeight(x, z));
  }
  geo.computeVertexNormals();
  const normAttr = geo.attributes.normal;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    nrm.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
    const slope = 1 - Math.max(0, nrm.y);
    const roads = getRoadDistance(x, z);
    const pBridge = getBridgeProjection(x, z);
    const underBridge = pBridge.t > 0.04 && pBridge.t < 0.96 && Math.abs(pBridge.perp) < 12;

    if (y < 0.35) {
      tmpColor.copy(cWetSand);
    } else if (y < 2.8) {
      tmpColor.copy(cWetSand).lerp(cSand, smoothstep(0.35, 2.8, y));
    } else if (y < 28) {
      const grassMix = smoothstep(2.8, 6.0, y);
      const oliveVar = 0.5 + 0.5 * Math.sin(x * 0.045 + z * 0.038);
      tmpColor.copy(cSand).lerp(cGrass.clone().lerp(cOlive, oliveVar * 0.55), grassMix);
    } else {
      const peakMix = smoothstep(26, 39, y);
      tmpColor.copy(cGrass).lerp(cLimestone, peakMix);
    }

    if (slope > 0.14 && y > 1.2) {
      const cliffMix = smoothstep(0.14, 0.36, slope);
      tmpColor.lerp(y > 24 ? cLimestone : cCliff, cliffMix * 0.92);
    }

    if (!underBridge && y > 1.6 && roads.highway < 5.6) {
      const roadMask = 1 - smoothstep(3.4, 5.6, roads.highway);
      tmpColor.lerp(cRoad, roadMask * 0.92);
    } else if (y > 1.4 && roads.trail < 4.5) {
      const trailMask = 1 - smoothstep(2.4, 4.5, roads.trail);
      tmpColor.lerp(cTrail, trailMask * 0.85);
    }

    if (Math.abs(x - 16) < 5.6 && z <= -126 && z >= -153) {
      tmpColor.lerp(cLimestone, 0.85);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const detailTex = createProceduralGrainTexture();
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex,
    roughness: 0.9,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.name = 'SolmareTerrainMesh';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true;
  group.add(terrainMesh);

  const waterGeo = new THREE.PlaneGeometry(2400, 2400, 96, 96);
  waterGeo.rotateX(-Math.PI / 2);
  const waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.58, 0.66, 0.48).normalize() },
    uDeepColor: { value: new THREE.Color('#0c698b') },
    uShallowColor: { value: new THREE.Color('#27c1be') },
    uFoamColor: { value: new THREE.Color('#eefcf9') },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w1 = sin(wp.x * 0.06 + uTime * 1.4) * 0.16;
        float w2 = cos(wp.z * 0.075 - uTime * 1.15) * 0.14;
        wp.y += w1 + w2;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      varying vec3 vWorldPos;
      void main() {
        vec2 p = vWorldPos.xz;
        float ripple1 = sin(p.x * 0.16 + p.y * 0.11 + uTime * 1.9);
        float ripple2 = cos(p.x * 0.24 - p.y * 0.19 - uTime * 1.5);
        float wave = (ripple1 + ripple2) * 0.5;

        float distCenter = length(p);
        float shallowFactor = 1.0 - smoothstep(70.0, 320.0, distCenter);
        vec3 col = mix(uDeepColor, uShallowColor, clamp(shallowFactor * 0.78 + wave * 0.09, 0.0, 1.0));

        vec3 N = normalize(vec3(ripple1 * 0.12, 1.0, ripple2 * 0.12));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 42.0);
        col += vec3(1.0, 0.96, 0.82) * spec * 0.65;

        float foam = smoothstep(0.76, 0.96, wave);
        col = mix(col, uFoamColor, foam * 0.18);

        float fogDist = length(cameraPosition - vWorldPos);
        float fogMix = smoothstep(260.0, 920.0, fogDist);
        col = mix(col, vec3(0.74, 0.90, 0.97), fogMix);
        gl_FragColor = vec4(col, 0.94);
      }
    `,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = SEA_LEVEL;
  group.add(waterMesh);

  const foamGroup = new THREE.Group();
  const foamMat = new THREE.MeshBasicMaterial({ color: '#ecfdfb', transparent: true, opacity: 0.45 });
  for (let gx = -240; gx <= 240; gx += 12) {
    for (let gz = -220; gz <= 220; gz += 12) {
      const h = getTerrainHeight(gx, gz);
      if (h > -0.8 && h < 0.75) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 4.1, 10), foamMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(gx, 0.12, gz);
        foamGroup.add(ring);
      }
    }
  }
  group.add(foamGroup);

  const skyGeo = new THREE.SphereGeometry(1150, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#2378c3') },
      uMidColor: { value: new THREE.Color('#74c2ea') },
      uHorizonColor: { value: new THREE.Color('#fce9c5') },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, h));
        col = mix(col, uTopColor, smoothstep(0.24, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  group.add(new THREE.Mesh(skyGeo, skyMat));

  const clouds = [];
  const cloudMat = new THREE.MeshLambertMaterial({ color: '#fffbf2', transparent: true, opacity: 0.88 });
  const cloudSeeds = [
    [-210, 138, -240, 1.3], [140, 152, -290, 1.5], [270, 132, -80, 1.15],
    [-290, 145, 45, 1.25], [20, 165, -340, 1.6], [230, 140, 175, 1.2],
    [-160, 136, 220, 1.1],
  ];
  for (const [cx, cy, cz, sc] of cloudSeeds) {
    const c = new THREE.Group();
    const puffs = [
      [0, 0, 0, 18], [16, -2, 4, 14], [-15, -3, -3, 13], [6, 5, -5, 12], [-7, 4, 6, 11],
    ];
    for (const [px, py, pz, r] of puffs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat);
      m.position.set(px, py, pz);
      m.scale.set(1.35, 0.56, 1.0);
      c.add(m);
    }
    c.position.set(cx, cy, cz);
    c.scale.setScalar(sc);
    group.add(c);
    clouds.push(c);
  }

  scene.add(group);

  return {
    group,
    update(dt, elapsed) {
      waterUniforms.uTime.value = elapsed;
      for (let i = 0; i < clouds.length; i++) {
        clouds[i].position.x += dt * (2.2 + (i % 3) * 0.7);
        if (clouds[i].position.x > 460) clouds[i].position.x = -460;
      }
    },
  };
}
