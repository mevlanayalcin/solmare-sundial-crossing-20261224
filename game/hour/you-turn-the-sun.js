import * as THREE from '../vendor/three.module.min.js';

// The hour is yours: Solmare has no clock but the one you turn. [Q] winds the sun back toward dawn, [R] on
// toward dusk, and everything that reads the sun follows it: the sky dome, the sunlight and its shadows, the
// gnomon shadows on the 5 sundials and the height of the sea (tide/the-sea-rises-with-the-sun.js).
// Also here: the sky dome, drifting clouds, hazy horizon isles and the light rig, all driven by one sun.

export class HourOfTheSun {
  constructor(startHour = 9) {
    this.hour = startHour;
    this.turning = 0;
    this.listeners = [];
  }

  // Held keys turn the sun; a fixed hour (a screenshot preset, a test) sets it outright.
  hold(direction) {
    this.turning = direction;
  }

  setHour(hour) {
    this.hour = Math.max(HOUR_DAWN, Math.min(HOUR_DUSK, hour));
  }

  update(dt) {
    if (this.turning === 0) return false;
    const before = this.hour;
    this.setHour(this.hour + this.turning * HOUR_TURN_RATE * dt);
    return this.hour !== before;
  }

  get sunHeight() {
    return sunHeightAt(this.hour);
  }

  describe() {
    const e = this.sunHeight;
    if (e < 0.26) return this.hour < 12 ? 'Dawn sun · low tide' : 'Dusk sun · low tide';
    if (e > 0.8) return 'High sun · high tide';
    return this.hour < 12 ? 'Morning sun · tide rising' : 'Afternoon sun · tide falling';
  }
}

export const HOUR_DAWN = 6;
export const HOUR_DUSK = 18;
export const HOURS_OF_SUN = HOUR_DUSK - HOUR_DAWN;
export const HOUR_TURN_RATE = 1.6; // hours of sun per second while [Q] or [R] is held

// 0 at dawn and dusk, 1 at noon: how high the sun stands. The tide reads this same number.
export function sunHeightAt(hour) {
  const t = Math.max(0, Math.min(1, (hour - HOUR_DAWN) / HOURS_OF_SUN));
  return Math.sin(t * Math.PI);
}

// The sun rises in the east (+x), crosses the south (+z) at noon and sets in the west (-x).
export function sunDirectionAt(hour, target = new THREE.Vector3()) {
  const t = Math.max(0, Math.min(1, (hour - HOUR_DAWN) / HOURS_OF_SUN));
  const azimuth = t * Math.PI;
  const elevation = THREE.MathUtils.degToRad(9 + 61 * sunHeightAt(hour));
  const flat = Math.cos(elevation);
  return target.set(Math.cos(azimuth) * flat, Math.sin(elevation), Math.sin(azimuth) * flat * 0.82 + 0.18 * flat).normalize();
}

export function formatHour(hour) {
  const h = Math.floor(hour + 1e-6);
  const m = Math.floor((hour - h) * 60 + 1e-6);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const SUN_DIRECTION = sunDirectionAt(9);
export const HAZE_COLOR = new THREE.Color('#d9ecf1');
export const FOG_DENSITY = 0.00135;

const DISTANT_ISLES = [
  { name: 'Isola Vento', angle: -1.95, dist: 640, w: 150, h: 78 },
  { name: 'Kaldera Rock', angle: -1.35, dist: 760, w: 110, h: 104 },
  { name: 'Mirta Isle', angle: -0.62, dist: 600, w: 190, h: 56 },
  { name: 'Lumen Shoals', angle: 0.25, dist: 700, w: 130, h: 42 },
  { name: 'Corvo Peak', angle: 1.05, dist: 820, w: 170, h: 120 },
  { name: 'Sabbia Key', angle: 1.9, dist: 620, w: 120, h: 34 },
  { name: 'Ostro Isle', angle: 2.65, dist: 720, w: 160, h: 70 },
  { name: 'Aurin Cliffs', angle: -2.75, dist: 680, w: 140, h: 88 },
];

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSkyDome() {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
    uZenith: { value: new THREE.Color('#0b5ec4') },
    uMid: { value: new THREE.Color('#3f9fe4') },
    uHorizon: { value: HAZE_COLOR.clone() },
    uWarm: { value: new THREE.Color('#ffe2b0') },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir, uZenith, uMid, uHorizon, uWarm;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.14, h));
        col = mix(col, uZenith, smoothstep(0.16, 0.7, h));
        float sunDot = max(dot(d, uSunDir), 0.0);
        float towardSun = pow(max(dot(normalize(vec2(d.x, d.z) + 1e-4), normalize(uSunDir.xz)), 0.0), 3.0);
        col = mix(col, uWarm, (1.0 - smoothstep(0.0, 0.16, h)) * towardSun * 0.55);
        col += vec3(1.0, 0.86, 0.6) * pow(sunDot, 9.0) * 0.32;
        col += vec3(1.0, 0.95, 0.82) * pow(sunDot, 90.0) * 0.8;
        col = mix(col, vec3(1.0, 0.99, 0.94), smoothstep(0.9993, 0.9997, sunDot));
        if (d.y > 0.02) {
          vec2 uv = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(uv);
          float cover = smoothstep(0.56, 0.8, c) * smoothstep(0.03, 0.22, d.y);
          vec3 cloudCol = mix(vec3(0.83, 0.88, 0.94), vec3(1.0, 0.99, 0.96), smoothstep(0.55, 0.85, c));
          cloudCol += vec3(1.0, 0.9, 0.7) * pow(sunDot, 6.0) * 0.25;
          col = mix(col, cloudCol, cover * 0.85);
        }
        if (d.y < 0.0) col = mix(uHorizon, vec3(0.55, 0.74, 0.82), smoothstep(0.0, -0.3, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), mat);
  dome.name = 'SkyDome';
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return { dome, uniforms };
}

function buildHorizonIsle(def, rand, mats) {
  const geo = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ridge = 0.72 + 0.28 * Math.sin(x * 5.3 + z * 3.1 + def.angle * 4.0) + 0.12 * Math.sin(x * 13.0 - z * 9.0);
    pos.setXYZ(i, x * def.w, Math.pow(y, 1.35) * def.h * ridge, z * def.w * 0.55);
  }
  geo.computeVertexNormals();
  const isle = new THREE.Group();
  isle.name = `HorizonIsle:${def.name}`;
  const hill = new THREE.Mesh(geo, mats.isle);
  isle.add(hill);
  const beach = new THREE.Mesh(new THREE.CylinderGeometry(def.w * 1.04, def.w * 1.08, 2.4, 28), mats.beach);
  beach.scale.z = 0.56;
  beach.position.y = 0.4;
  isle.add(beach);
  const houses = 3 + Math.floor(rand() * 5);
  for (let i = 0; i < houses; i++) {
    const hx = (rand() - 0.5) * def.w * 0.9;
    const hz = def.w * 0.5 * (0.35 + rand() * 0.2);
    const house = new THREE.Mesh(new THREE.BoxGeometry(7 + rand() * 6, 6 + rand() * 4, 6), mats.house);
    house.position.set(hx, 3 + rand() * def.h * 0.25, hz);
    isle.add(house);
  }
  isle.position.set(Math.sin(def.angle) * def.dist, -1.2, -Math.cos(def.angle) * def.dist);
  isle.rotation.y = -def.angle;
  return isle;
}

export function createSkyAtmosphere(scene, renderer) {
  scene.background = HAZE_COLOR.clone();
  scene.fog = new THREE.FogExp2(HAZE_COLOR.clone(), FOG_DENSITY);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const group = new THREE.Group();
  group.name = 'SkyAtmosphere';
  const sky = buildSkyDome();
  group.add(sky.dome);

  const rand = seededRandom(240612);
  const mats = {
    isle: new THREE.MeshLambertMaterial({ color: '#6f8f74' }),
    beach: new THREE.MeshLambertMaterial({ color: '#e7d6ae' }),
    house: new THREE.MeshLambertMaterial({ color: '#f7f1e3' }),
  };
  for (const def of DISTANT_ISLES) group.add(buildHorizonIsle(def, rand, mats));

  const hemi = new THREE.HemisphereLight('#cde9ff', '#5d8f6a', 0.95);
  group.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d2', 2.6);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(300);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 760;
  const d = 250;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  group.add(sun);
  group.add(sun.target);
  const bounce = new THREE.DirectionalLight('#7fd8e6', 0.42);
  bounce.position.set(-160, 70, -120);
  group.add(bounce);

  scene.add(group);

  const noonSun = new THREE.Color('#fff0d2');
  const lowSun = new THREE.Color('#ffb36b');
  const noonWarm = new THREE.Color('#ffe2b0');
  const lowWarm = new THREE.Color('#ff9a5c');
  const noonHaze = HAZE_COLOR.clone();
  const lowHaze = new THREE.Color('#f3d2b4');
  const noonZenith = new THREE.Color('#0b5ec4');
  const lowZenith = new THREE.Color('#2d5fa8');
  const sunDir = SUN_DIRECTION.clone();
  const haze = HAZE_COLOR.clone();

  return {
    group,
    sun,
    sunDir,
    haze,
    // Moves the sun to the hour: light direction and colour, shadows, sky dome and haze all follow.
    applyHour(hour) {
      sunDirectionAt(hour, sunDir);
      const low = 1 - Math.min(1, sunHeightAt(hour) / 0.55);
      sun.position.copy(sunDir).multiplyScalar(300);
      sun.color.copy(noonSun).lerp(lowSun, low);
      sun.intensity = 2.6 - 0.7 * low;
      hemi.intensity = 0.95 - 0.25 * low;
      sky.uniforms.uSunDir.value.copy(sunDir);
      sky.uniforms.uWarm.value.copy(noonWarm).lerp(lowWarm, low);
      sky.uniforms.uZenith.value.copy(noonZenith).lerp(lowZenith, low * 0.7);
      haze.copy(noonHaze).lerp(lowHaze, low * 0.8);
      sky.uniforms.uHorizon.value.copy(haze);
      scene.fog.color.copy(haze);
      scene.background.copy(haze);
    },
    update(elapsed, camera) {
      sky.uniforms.uTime.value = elapsed;
      sky.dome.position.copy(camera.position);
    },
  };
}
