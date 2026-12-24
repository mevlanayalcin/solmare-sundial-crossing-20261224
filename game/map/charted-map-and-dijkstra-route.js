import * as THREE from '../vendor/three.module.min.js';
import {
  LANDMARK_DEFS,
  HIGHWAY_NODES,
  OBSERVATORY_ROAD_NODES,
  CAUSEWAY_TRAIL_NODES,
  ARCH_BRIDGE,
  getTerrainHeight,
  getSurfaceHeight,
} from '../world/archipelago-heightfield.js';
import { drawSandbarsOnMap } from '../tide/4-sandbars-dry-at-dawn-and-dusk.js';
import { waterLevel } from '../tide/the-sea-rises-with-the-sun.js';

// The map and the route: a 1:1 heightfield chart, a Dijkstra road graph with 3D chevrons, and the fog-of-war
// atlas that only charts the ground you have crossed, with the vista cairns that chart a ring around them.

const MAP_SPAN = 460;
const MAP_MIN = -230;

// Connected archipelago navigation graph spanning coastal highway, Arch Bridge, Coral Causeway, Windmill Ridge, and Observatory
const NAV_NODES = [
  { id: 'overlook', x: -46, z: 168 },
  { id: 'sw_bend', x: -72, z: 148 },
  { id: 'lighthouse_shrine', x: -88, z: 114 },
  { id: 'harbor_quay', x: -72, z: 94 },
  { id: 'south_approach', x: -54, z: 70 },
  { id: 'bridge_south', x: -44, z: 48 },
  { id: 'bridge_mid', x: -17, z: 2 },
  { id: 'bridge_north', x: 10, z: -44 },
  { id: 'bridge_shrine', x: 24, z: -58 },
  { id: 'north_jct', x: 24, z: -64 },
  { id: 'olive_east', x: -18, z: -86 },
  { id: 'olive_pass', x: -74, z: -84 },
  { id: 'windmills_shrine', x: -130, z: -64 },
  { id: 'obs_bend1', x: 38, z: -96 },
  { id: 'obs_bend2', x: 22, z: -120 },
  { id: 'obs_turnout', x: 16, z: -126 },
  { id: 'observatory_shrine', x: 16, z: -142 },
  { id: 'coral_south', x: 4, z: 142 },
  { id: 'coral_spit', x: 52, z: 110 },
  { id: 'coral_mid', x: 96, z: 74 },
  { id: 'east_ridge', x: 118, z: 44 },
  { id: 'amphitheater_shrine', x: 136, z: 22 },
  { id: 'east_cove', x: 114, z: 8 },
  { id: 'ne_cliff', x: 96, z: -34 },
  { id: 'ne_coast', x: 58, z: -58 },
];

const NAV_EDGES = [
  ['overlook', 'sw_bend'],
  ['sw_bend', 'lighthouse_shrine'],
  ['lighthouse_shrine', 'harbor_quay'],
  ['harbor_quay', 'south_approach'],
  ['south_approach', 'bridge_south'],
  ['bridge_south', 'bridge_mid'],
  ['bridge_mid', 'bridge_north'],
  ['bridge_north', 'bridge_shrine'],
  ['bridge_shrine', 'north_jct'],
  ['north_jct', 'olive_east'],
  ['olive_east', 'olive_pass'],
  ['olive_pass', 'windmills_shrine'],
  ['north_jct', 'obs_bend1'],
  ['obs_bend1', 'obs_bend2'],
  ['obs_bend2', 'obs_turnout'],
  ['obs_turnout', 'observatory_shrine'],
  ['overlook', 'coral_south'],
  ['coral_south', 'coral_spit'],
  ['coral_spit', 'coral_mid'],
  ['coral_mid', 'east_ridge'],
  ['east_ridge', 'amphitheater_shrine'],
  ['amphitheater_shrine', 'east_cove'],
  ['east_ridge', 'east_cove'],
  ['east_cove', 'ne_cliff'],
  ['ne_cliff', 'ne_coast'],
  ['ne_coast', 'bridge_shrine'],
  ['ne_coast', 'north_jct'],
];

const LANDMARK_NODE_ID = {
  lighthouse: 'lighthouse_shrine',
  bridge: 'bridge_shrine',
  amphitheater: 'amphitheater_shrine',
  windmills: 'windmills_shrine',
  observatory: 'observatory_shrine',
};

const NODE_MAP = new Map(NAV_NODES.map((n) => [n.id, n]));
const ADJ = new Map(NAV_NODES.map((n) => [n.id, []]));
for (const [aId, bId] of NAV_EDGES) {
  const a = NODE_MAP.get(aId);
  const b = NODE_MAP.get(bId);
  const w = Math.hypot(b.x - a.x, b.z - a.z);
  ADJ.get(aId).push({ to: bId, w });
  ADJ.get(bId).push({ to: aId, w });
}

function runDijkstra(startAdj, goalId) {
  const dist = new Map();
  const prev = new Map();
  const visited = new Set();
  dist.set('__start__', 0);
  const queue = [{ id: '__start__', d: 0 }];

  while (queue.length > 0) {
    queue.sort((a, b) => a.d - b.d);
    const cur = queue.shift();
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    if (cur.id === goalId) break;
    const edges = cur.id === '__start__' ? startAdj : (ADJ.get(cur.id) || []);
    for (const e of edges) {
      if (visited.has(e.to)) continue;
      const nd = cur.d + e.w;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, cur.id);
        queue.push({ id: e.to, d: nd });
      }
    }
  }

  const ids = [];
  let walk = goalId;
  while (walk && walk !== '__start__') {
    ids.push(walk);
    walk = prev.get(walk);
  }
  ids.reverse();
  return ids;
}

export class CartographyMapSystem {
  constructor(scene, minimapCanvas, worldMapCanvas) {
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas.getContext('2d');
    this.worldCanvas = worldMapCanvas;
    this.worldCtx = worldMapCanvas.getContext('2d');

    // True 1:1 square topographic bake matching 460m x 460m world bounds
    this.topoBase = this.bakeTopographicCanvas(540, 540);
    this.routeGroup = new THREE.Group();
    this.routeGroup.name = 'ActiveRouteTrail';
    this.chevrons = [];
    this.buildRouteChevrons();
    scene.add(this.routeGroup);

    this.routePoints = [];
    this.fogLayer = null;
  }

  drawAtlasBase(ctx, w, h) {
    ctx.drawImage(this.topoBase, 0, 0, w, h);
    if (this.fogLayer) ctx.drawImage(this.fogLayer, 0, 0, w, h);
  }

  drawSkiffMarker(ctx, pos, w, h, scale) {
    if (!pos) return;
    const p = this.worldToCanvas(pos.x, pos.z, w, h);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1f6f8b';
    ctx.lineWidth = 1.4 * scale;
    ctx.beginPath();
    ctx.moveTo(-5 * scale, 1 * scale);
    ctx.lineTo(5 * scale, 1 * scale);
    ctx.lineTo(3 * scale, 4 * scale);
    ctx.lineTo(-3 * scale, 4 * scale);
    ctx.closePath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -6 * scale);
    ctx.lineTo(4 * scale, -1 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawVistaMarkers(ctx, vistas, w, h, scale) {
    if (!vistas) return;
    for (const v of vistas) {
      const p = this.worldToCanvas(v.def.x, v.def.z, w, h);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (v.found) {
        ctx.strokeStyle = '#3b2a17';
        ctx.lineWidth = 1.4 * scale;
        ctx.beginPath();
        ctx.moveTo(0, 4 * scale);
        ctx.lineTo(0, -7 * scale);
        ctx.stroke();
        ctx.fillStyle = '#f6bf4f';
        ctx.beginPath();
        ctx.moveTo(0, -7 * scale);
        ctx.lineTo(7 * scale, -4.5 * scale);
        ctx.lineTo(0, -2 * scale);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(92, 64, 34, 0.75)';
        ctx.setLineDash([2 * scale, 2 * scale]);
        ctx.lineWidth = 1.2 * scale;
        ctx.beginPath();
        ctx.arc(0, 0, 4.5 * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(92, 64, 34, 0.85)';
        ctx.font = `800 ${Math.round(7 * scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 0.5);
      }
      ctx.restore();
    }
  }

  worldToCanvas(wx, wz, width, height) {
    const u = (wx - MAP_MIN) / MAP_SPAN;
    const v = (wz - MAP_MIN) / MAP_SPAN;
    return { x: u * width, y: v * height };
  }

  canvasToWorld(cx, cy, width, height) {
    return {
      x: MAP_MIN + (cx / width) * MAP_SPAN,
      z: MAP_MIN + (cy / height) * MAP_SPAN,
    };
  }

  bakeTopographicCanvas(w, h) {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    const img = ctx.createImageData(w, h);
    const data = img.data;

    for (let py = 0; py < h; py++) {
      const wz = MAP_MIN + (py / h) * MAP_SPAN;
      for (let px = 0; px < w; px++) {
        const wx = MAP_MIN + (px / w) * MAP_SPAN;
        const elev = getTerrainHeight(wx, wz);
        let r, g, b;
        if (elev < -4.0) {
          r = 14; g = 92; b = 124;
        } else if (elev < -0.2) {
          const t = (elev + 4.0) / 3.8;
          r = Math.round(14 + t * 26);
          g = Math.round(92 + t * 88);
          b = Math.round(124 + t * 62);
        } else if (elev < 2.6) {
          r = 232; g = 211; b = 165;
        } else if (elev < 14) {
          const t = (elev - 2.6) / 11.4;
          r = Math.round(124 - t * 24);
          g = Math.round(162 - t * 26);
          b = Math.round(92 - t * 14);
        } else if (elev < 28) {
          const t = (elev - 14) / 14;
          r = Math.round(108 + t * 68);
          g = Math.round(138 + t * 26);
          b = Math.round(80 + t * 38);
        } else {
          const t = Math.min(1, (elev - 28) / 18);
          r = Math.round(182 + t * 48);
          g = Math.round(170 + t * 46);
          b = Math.round(136 + t * 48);
        }

        if (elev > 0.2) {
          const band = elev % 6;
          if (band < 0.35) {
            r = Math.round(r * 0.82);
            g = Math.round(g * 0.82);
            b = Math.round(b * 0.82);
          }
        } else if (elev > -1.2 && elev <= 0.2) {
          r = 225; g = 250; b = 248;
        }

        const idx = (py * w + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.strokeStyle = 'rgba(255, 250, 236, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((w * i) / 6, 0);
      ctx.lineTo((w * i) / 6, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (h * i) / 6);
      ctx.lineTo(w, (h * i) / 6);
      ctx.stroke();
    }

    this.strokePolyline(ctx, CAUSEWAY_TRAIL_NODES, w, h, '#d9a46c', 3.4, [6, 4]);
    this.strokePolyline(ctx, HIGHWAY_NODES, w, h, '#f4e3be', 5.0);
    this.strokePolyline(ctx, OBSERVATORY_ROAD_NODES, w, h, '#f4e3be', 4.4);
    this.strokePolyline(ctx, [ARCH_BRIDGE.start, ARCH_BRIDGE.end], w, h, '#c85a38', 7.5);
    this.strokePolyline(ctx, [ARCH_BRIDGE.start, ARCH_BRIDGE.end], w, h, '#fbf2dd', 3.5);

    return off;
  }

  strokePolyline(ctx, pts, w, h, color, width, dash = []) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const c = this.worldToCanvas(pt.x, pt.z, w, h);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  buildRouteChevrons() {
    const geo = new THREE.ConeGeometry(0.65, 1.85, 4);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffd166',
      emissive: '#f59e0b',
      emissiveIntensity: 1.05,
      roughness: 0.25,
    });
    const ringGeo = new THREE.RingGeometry(0.85, 1.15, 14);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < 18; i++) {
      const g = new THREE.Group();
      const arrow = new THREE.Mesh(geo, mat);
      arrow.position.y = 1.65;
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.25;
      g.add(arrow, ring);
      g.visible = false;
      this.routeGroup.add(g);
      this.chevrons.push(g);
    }
  }

  computeRoute(fromPos, targetLandmark, completedAll = false) {
    if (!targetLandmark || completedAll) {
      this.routePoints = [];
      return this.routePoints;
    }
    const start = { x: fromPos.x, z: fromPos.z };
    const goal = { x: targetLandmark.shrineX, z: targetLandmark.shrineZ };
    const directDist = Math.hypot(goal.x - start.x, goal.z - start.z);
    if (directDist <= 28) {
      this.routePoints = [start, goal];
      return this.routePoints;
    }

    // Project player onto the nearest navigable road/bridge/causeway edge
    let bestEdge = null;
    let bestDist = Infinity;
    let bestProj = null;
    for (const [aId, bId] of NAV_EDGES) {
      const a = NODE_MAP.get(aId);
      const b = NODE_MAP.get(bId);
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((start.x - a.x) * abx + (start.z - a.z) * abz) / lenSq)) : 0;
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const d = Math.hypot(start.x - px, start.z - pz);
      if (d < bestDist) {
        bestDist = d;
        bestEdge = [aId, bId];
        bestProj = { x: px, z: pz };
      }
    }

    const goalNodeId = LANDMARK_NODE_ID[targetLandmark.id];
    const [aId, bId] = bestEdge;
    const a = NODE_MAP.get(aId);
    const b = NODE_MAP.get(bId);

    // Connect projected point to both endpoints of its road segment so Dijkstra always picks the forward endpoint
    const startAdj = [
      { to: aId, w: bestDist + Math.hypot(a.x - bestProj.x, a.z - bestProj.z) },
      { to: bId, w: bestDist + Math.hypot(b.x - bestProj.x, b.z - bestProj.z) },
    ];

    const nodeIds = runDijkstra(startAdj, goalNodeId);
    const pts = [start];
    if (bestDist > 8 && nodeIds.length > 0) {
      const firstNode = NODE_MAP.get(nodeIds[0]);
      if (Math.hypot(bestProj.x - firstNode.x, bestProj.z - firstNode.z) > 6) {
        pts.push(bestProj);
      }
    }
    for (const id of nodeIds) {
      const n = NODE_MAP.get(id);
      const prev = pts[pts.length - 1];
      if (Math.hypot(n.x - prev.x, n.z - prev.z) > 5) {
        pts.push({ x: n.x, z: n.z });
      }
    }
    const last = pts[pts.length - 1];
    if (Math.hypot(goal.x - last.x, goal.z - last.z) > 3) {
      pts.push(goal);
    }

    this.routePoints = pts;
    return pts;
  }

  update3DRouteChevrons(fromPos, targetLandmark, elapsed, completedAll = false) {
    const pts = this.computeRoute(fromPos, targetLandmark, completedAll);
    if (pts.length < 2) {
      for (const c of this.chevrons) c.visible = false;
      return;
    }

    const samples = [];
    let accDist = 0;
    let nextTarget = 12;
    for (let i = 0; i < pts.length - 1 && samples.length < this.chevrons.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 0.1) continue;
      while (accDist + segLen >= nextTarget && samples.length < this.chevrons.length) {
        const t = (nextTarget - accDist) / segLen;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        samples.push({ x, z, yaw });
        nextTarget += 12.5;
      }
      accDist += segLen;
    }

    for (let i = 0; i < this.chevrons.length; i++) {
      const ch = this.chevrons[i];
      if (i < samples.length) {
        const s = samples[i];
        const y = getSurfaceHeight(s.x, s.z);
        ch.visible = true;
        ch.position.set(s.x, y + Math.sin(elapsed * 3.4 - i * 0.55) * 0.25, s.z);
        ch.rotation.y = s.yaw;
      } else {
        ch.visible = false;
      }
    }
  }

  renderMinimap(state) {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    this.drawAtlasBase(ctx, w, h);
    drawSandbarsOnMap(ctx, (x, z) => this.worldToCanvas(x, z, w, h), waterLevel(), 0.8);

    if (this.routePoints.length >= 2) {
      this.strokePolyline(ctx, this.routePoints, w, h, '#facc15', 2.8, [5, 4]);
    }

    this.drawVistaMarkers(ctx, state.vistas, w, h, 1);
    for (const sh of state.shards) {
      if (sh.collected || sh.hinted === false) continue;
      const p = this.worldToCanvas(sh.x, sh.z, w, h);
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const lm of LANDMARK_DEFS) {
      const p = this.worldToCanvas(lm.shrineX, lm.shrineZ, w, h);
      const done = state.alignedIds.has(lm.id);
      const active = state.activeLandmark && state.activeLandmark.id === lm.id && !state.completedAll;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = done ? '#2dd4bf' : (active ? '#facc15' : '#fb923c');
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (active) {
        ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
        ctx.strokeStyle = '#fef08a';
        ctx.stroke();
        ctx.beginPath();
      }
      ctx.moveTo(0, -5);
      ctx.lineTo(5, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    this.drawSkiffMarker(ctx, state.skiffPos, w, h, 1);
    const rv = this.worldToCanvas(state.roverPos.x, state.roverPos.z, w, h);
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.fillRect(rv.x - 4.2, rv.y - 4.2, 8.4, 8.4);
    ctx.strokeRect(rv.x - 4.2, rv.y - 4.2, 8.4, 8.4);

    const pl = this.worldToCanvas(state.focusPos.x, state.focusPos.z, w, h);
    ctx.save();
    ctx.translate(pl.x, pl.y);
    ctx.rotate(-state.headingYaw + Math.PI);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.2, 5.8);
    ctx.lineTo(0, 3.0);
    ctx.lineTo(-5.2, 5.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  renderWorldMap(state) {
    const ctx = this.worldCtx;
    const w = this.worldCanvas.width;
    const h = this.worldCanvas.height;
    ctx.clearRect(0, 0, w, h);
    this.drawAtlasBase(ctx, w, h);
    drawSandbarsOnMap(ctx, (x, z) => this.worldToCanvas(x, z, w, h), waterLevel(), w / 260);

    ctx.save();
    ctx.font = 'italic 700 12.5px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(224, 247, 250, 0.56)';
    ctx.textAlign = 'center';
    const straitPos = this.worldToCanvas(-112, 18, w, h);
    ctx.fillText('STRAIT OF SOLMARE', straitPos.x, straitPos.y);
    const coralPos = this.worldToCanvas(82, 134, w, h);
    ctx.fillText('CORAL CAUSEWAY', coralPos.x, coralPos.y);
    ctx.restore();

    if (this.routePoints.length >= 2) {
      this.strokePolyline(ctx, this.routePoints, w, h, 'rgba(250, 204, 21, 0.35)', 9.5);
      this.strokePolyline(ctx, this.routePoints, w, h, '#facc15', 4.0, [10, 7]);
    }

    this.drawVistaMarkers(ctx, state.vistas, w, h, 1.7);
    for (const sh of state.shards) {
      if (sh.collected || sh.hinted === false) continue;
      const p = this.worldToCanvas(sh.x, sh.z, w, h);
      ctx.fillStyle = '#2dd4bf';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const lm of LANDMARK_DEFS) {
      const p = this.worldToCanvas(lm.shrineX, lm.shrineZ, w, h);
      const done = state.alignedIds.has(lm.id);
      const active = state.activeLandmark && state.activeLandmark.id === lm.id && !state.completedAll;

      ctx.save();
      ctx.translate(p.x, p.y);
      if (active) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = done ? '#2dd4bf' : (active ? '#facc15' : '#f97316');
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 9);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 11px "Segoe UI", sans-serif';
      const label = (done ? '✓ ' : '') + lm.name;
      const tw = ctx.measureText(label).width;
      const lx = p.x > w * 0.65 ? -tw - 18 : 13;
      const ly = -9;
      ctx.fillStyle = 'rgba(12, 26, 42, 0.88)';
      ctx.strokeStyle = done ? '#2dd4bf' : (active ? '#facc15' : 'rgba(255,255,255,0.35)');
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(lx, ly, tw + 12, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#faf5e8';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx + 6, ly + 10);
      ctx.restore();
    }

    this.drawSkiffMarker(ctx, state.skiffPos, w, h, 1.7);
    const rv = this.worldToCanvas(state.roverPos.x, state.roverPos.z, w, h);
    ctx.save();
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.fillRect(rv.x - 6, rv.y - 6, 12, 12);
    ctx.strokeRect(rv.x - 6, rv.y - 6, 12, 12);
    ctx.restore();

    const pl = this.worldToCanvas(state.focusPos.x, state.focusPos.z, w, h);
    ctx.save();
    ctx.translate(pl.x, pl.y);
    ctx.rotate(-state.headingYaw + Math.PI);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7.5, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7.5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(46, h - 46);
    ctx.strokeStyle = 'rgba(246, 191, 79, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f6bf4f';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, -4);
    ctx.lineTo(-5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.font = '900 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -25);
    ctx.restore();
  }
}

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
