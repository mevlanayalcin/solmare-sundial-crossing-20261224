import * as THREE from '../vendor/three.module.min.js';
import { LANDMARK_DEFS, getTerrainHeight } from '../world/archipelago-heightfield.js';

// Exploration layer: the atlas starts as uncharted parchment and is inked in wherever the explorer travels.
// Six vista cairns chart a wide circle and mark the Sun Shards nearby; aligned sundials become relay points.

export const ATLAS_MIN = -230;
export const ATLAS_SPAN = 460;
const FOG_RES = 540;
const WALK_REVEAL_R = 34;
const VISTA_REVEAL_R = 105;
const GRID = 46;

export const VISTA_DEFS = [
  { id: 'v-gull', name: "Gull's Rest Point", x: -18, z: 176 },
  { id: 'v-faro', name: 'Faro Headland', x: -124, z: 128 },
  { id: 'v-coral', name: 'Coral Watch', x: 70, z: 118 },
  { id: 'v-terrace', name: 'Terrace of Winds', x: -104, z: -98 },
  { id: 'v-saddle', name: 'Olive Saddle', x: -40, z: -128 },
  { id: 'v-cove', name: 'Cove Belvedere', x: 150, z: -30 },
];

function buildVistaCairn(def) {
  const g = new THREE.Group();
  const y = getTerrainHeight(def.x, def.z);
  g.position.set(def.x, y, def.z);
  const stone = new THREE.MeshStandardMaterial({ color: '#efe3c8', roughness: 0.85, flatShading: true });
  const sizes = [1.5, 1.15, 0.85, 0.55];
  let h = 0;
  sizes.forEach((r, i) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), stone);
    m.scale.y = 0.62;
    m.position.set(Math.sin(i * 2.1) * 0.15, h + r * 0.55, Math.cos(i * 1.7) * 0.15);
    m.rotation.y = i * 0.9;
    m.castShadow = true;
    g.add(m);
    h += r * 1.0;
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 6), new THREE.MeshStandardMaterial({ color: '#6b4a2e' }));
  pole.position.y = h + 1.9;
  g.add(pole);
  const pennant = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.9, 6, 1),
    new THREE.MeshStandardMaterial({ color: '#2f9fd0', side: THREE.DoubleSide, roughness: 0.6 })
  );
  pennant.geometry.translate(0.95, 0, 0);
  pennant.position.y = h + 3.5;
  g.add(pennant);
  return { group: g, pennant, topY: h + 4 };
}

export class DiscoveryAtlas {
  constructor(scene, mapSystem, shards) {
    this.mapSystem = mapSystem;
    this.shards = shards;
    this.fog = document.createElement('canvas');
    this.fog.width = FOG_RES;
    this.fog.height = FOG_RES;
    this.fogCtx = this.fog.getContext('2d');
    this.paintParchment();
    mapSystem.fogLayer = this.fog;

    this.cells = new Uint8Array(GRID * GRID);
    this.landCells = 0;
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const x = ATLAS_MIN + ((i + 0.5) / GRID) * ATLAS_SPAN;
        const z = ATLAS_MIN + ((j + 0.5) / GRID) * ATLAS_SPAN;
        if (getTerrainHeight(x, z) > 0.5) this.landCells += 1;
        else this.cells[j * GRID + i] = 2;
      }
    }
    this.chartedCells = 0;

    this.vistas = VISTA_DEFS.map((def) => {
      const cairn = buildVistaCairn(def);
      scene.add(cairn.group);
      return { def, ...cairn, found: false };
    });
    this.seenLandmarks = new Set();
    this.revealTimer = 0;
    for (const sh of shards) sh.hinted = false;
  }

  paintParchment() {
    const ctx = this.fogCtx;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#e9dcbc';
    ctx.fillRect(0, 0, FOG_RES, FOG_RES);
    let s = 77;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(${150 + rnd() * 50},${120 + rnd() * 40},${80 + rnd() * 30},${0.03 + rnd() * 0.04})`;
      ctx.beginPath();
      ctx.arc(rnd() * FOG_RES, rnd() * FOG_RES, 4 + rnd() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(120, 88, 52, 0.12)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 14; k++) {
      ctx.beginPath();
      ctx.moveTo(0, k * 40 + 10);
      ctx.bezierCurveTo(180, k * 40 - 12, 360, k * 40 + 30, FOG_RES, k * 40 + 6);
      ctx.stroke();
    }
  }

  worldToFog(x, z) {
    return { x: ((x - ATLAS_MIN) / ATLAS_SPAN) * FOG_RES, y: ((z - ATLAS_MIN) / ATLAS_SPAN) * FOG_RES };
  }

  revealCircle(x, z, radius) {
    const ctx = this.fogCtx;
    const c = this.worldToFog(x, z);
    const r = (radius / ATLAS_SPAN) * FOG_RES;
    const grad = ctx.createRadialGradient(c.x, c.y, r * 0.55, c.x, c.y, r);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const cr = Math.ceil((radius / ATLAS_SPAN) * GRID);
    const ci = Math.floor(((x - ATLAS_MIN) / ATLAS_SPAN) * GRID);
    const cj = Math.floor(((z - ATLAS_MIN) / ATLAS_SPAN) * GRID);
    for (let j = cj - cr; j <= cj + cr; j++) {
      for (let i = ci - cr; i <= ci + cr; i++) {
        if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue;
        const wx = ATLAS_MIN + ((i + 0.5) / GRID) * ATLAS_SPAN;
        const wz = ATLAS_MIN + ((j + 0.5) / GRID) * ATLAS_SPAN;
        const k = j * GRID + i;
        if (this.cells[k] === 0 && Math.hypot(wx - x, wz - z) <= radius * 0.85) {
          this.cells[k] = 1;
          this.chartedCells += 1;
        }
      }
    }
  }

  revealPath(points, radius = WALK_REVEAL_R) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 10));
      for (let s = 0; s <= steps; s++) this.revealCircle(a.x + ((b.x - a.x) * s) / steps, a.z + ((b.z - a.z) * s) / steps, radius);
    }
  }

  get chartedPercent() {
    return Math.min(100, Math.round((this.chartedCells / Math.max(1, this.landCells)) * 100));
  }

  get vistasFound() {
    return this.vistas.filter((v) => v.found).length;
  }

  discoverVista(vista, mission, audio) {
    if (vista.found) return false;
    vista.found = true;
    vista.pennant.material.color.set('#f6bf4f');
    this.revealCircle(vista.def.x, vista.def.z, VISTA_REVEAL_R);
    let hinted = 0;
    for (const sh of this.shards) {
      if (!sh.collected && !sh.hinted && Math.hypot(sh.x - vista.def.x, sh.z - vista.def.z) < VISTA_REVEAL_R + 25) {
        sh.hinted = true;
        hinted += 1;
      }
    }
    if (audio) audio.playShardChime();
    if (mission) {
      mission.showBanner(
        `VISTA CHARTED • ${this.vistasFound} / ${this.vistas.length}`,
        vista.def.name,
        hinted > 0 ? `${hinted} Sun Shard${hinted > 1 ? 's' : ''} spotted below — marked on your atlas` : 'The surrounding coast is inked into your atlas'
      );
    }
    return true;
  }

  update(dt, elapsed, focusPos, mission, audio) {
    for (const v of this.vistas) {
      v.pennant.rotation.y = Math.sin(elapsed * 2.4 + v.def.x) * 0.35;
      if (!v.found && Math.hypot(focusPos.x - v.def.x, focusPos.z - v.def.z) < 9) this.discoverVista(v, mission, audio);
    }
    this.revealTimer -= dt;
    if (this.revealTimer > 0) return;
    this.revealTimer = 0.25;
    this.revealCircle(focusPos.x, focusPos.z, WALK_REVEAL_R);
    for (const lm of LANDMARK_DEFS) {
      if (!this.seenLandmarks.has(lm.id) && Math.hypot(focusPos.x - lm.x, focusPos.z - lm.z) < 60) {
        this.seenLandmarks.add(lm.id);
        this.revealCircle(lm.x, lm.z, 48);
      }
    }
  }

  renderVistaList(ul) {
    ul.innerHTML = '';
    for (const v of this.vistas) {
      const li = document.createElement('li');
      li.className = `vista-item${v.found ? ' found' : ''}`;
      li.textContent = v.found ? `⚑ ${v.def.name}` : '? Uncharted cairn';
      ul.appendChild(li);
    }
  }

  describe() {
    return `Charted ${this.chartedPercent}% • Vistas ${this.vistasFound}/${this.vistas.length}`;
  }
}
