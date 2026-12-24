import * as THREE from '../vendor/three.module.min.js';
import {
  LANDMARK_DEFS,
  HIGHWAY_NODES,
  OBSERVATORY_ROAD_NODES,
  CAUSEWAY_TRAIL_NODES,
  ARCH_BRIDGE,
  getTerrainHeight,
  getSurfaceHeight,
} from './worldTerrain.js';

const MAP_SPAN = 460;
const MAP_MIN = -230;

export class CartographyMapSystem {
  constructor(scene, minimapCanvas, worldMapCanvas) {
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas.getContext('2d');
    this.worldCanvas = worldMapCanvas;
    this.worldCtx = worldMapCanvas.getContext('2d');

    this.topoBase = this.bakeTopographicCanvas(520, 420);
    this.routeGroup = new THREE.Group();
    this.routeGroup.name = 'ActiveRouteTrail';
    this.chevrons = [];
    this.buildRouteChevrons();
    scene.add(this.routeGroup);

    this.routePoints = [];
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

        // Crisp topographic elevation contour lines every 6m
        if (elev > 0.2) {
          const band = elev % 6;
          if (band < 0.35) {
            r = Math.round(r * 0.82);
            g = Math.round(g * 0.82);
            b = Math.round(b * 0.82);
          }
        } else if (elev > -1.2 && elev <= 0.2) {
          // Bright coastline foam line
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

    // Subtle cartographic lat/lon grid lines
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

    // Draw Eastern Causeway & Ridge Trails
    this.strokePolyline(ctx, CAUSEWAY_TRAIL_NODES, w, h, '#d9a46c', 3.4, [6, 4]);
    // Draw Coastal Highway & Observatory Branch
    this.strokePolyline(ctx, HIGHWAY_NODES, w, h, '#f4e3be', 5.0);
    this.strokePolyline(ctx, OBSERVATORY_ROAD_NODES, w, h, '#f4e3be', 4.4);
    // Highlight Solmare Arch Bridge viaduct deck in terracotta + cream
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

  computeRoute(fromPos, targetLandmark) {
    if (!targetLandmark) {
      this.routePoints = [];
      return this.routePoints;
    }
    const start = { x: fromPos.x, z: fromPos.z };
    const goal = { x: targetLandmark.shrineX, z: targetLandmark.shrineZ };

    // Build navigable waypoint chain across Arch Bridge or Eastern Causeway
    const pts = [start];
    const startSouth = start.z > 42 && start.x < 65;
    const goalNorth = goal.z < -20;
    const goalEast = goal.x > 85 && goal.z > -15;

    if (startSouth && goalNorth) {
      pts.push({ x: -54, z: 72 }, { x: -44, z: 48 }, { x: -17, z: 2 }, { x: 10, z: -44 }, { x: 24, z: -64 });
      if (targetLandmark.id === 'windmills') pts.push({ x: -46, z: -84 }, { x: -96, z: -80 });
      if (targetLandmark.id === 'observatory') pts.push({ x: 34, z: -102 }, { x: 16, z: -134 });
    } else if (startSouth && goalEast) {
      pts.push({ x: 4, z: 142 }, { x: 52, z: 110 }, { x: 96, z: 74 }, { x: 118, z: 44 });
    } else if (!startSouth && goalEast) {
      pts.push({ x: 58, z: -58 }, { x: 96, z: -34 }, { x: 114, z: 8 });
    } else if (!startSouth && goal.z > 65) {
      pts.push({ x: 24, z: -64 }, { x: 10, z: -44 }, { x: -17, z: 2 }, { x: -44, z: 48 }, { x: -64, z: 92 });
    } else if (targetLandmark.id === 'observatory' && start.z > -130) {
      pts.push({ x: 24, z: -64 }, { x: 34, z: -102 }, { x: 16, z: -134 });
    } else if (targetLandmark.id === 'windmills' && start.x > -70) {
      pts.push({ x: -24, z: -84 }, { x: -82, z: -82 });
    }

    pts.push(goal);

    // Trim waypoints already behind the player
    const cleaned = [start];
    for (let i = 1; i < pts.length; i++) {
      const prev = cleaned[cleaned.length - 1];
      if (Math.hypot(pts[i].x - prev.x, pts[i].z - prev.z) > 10) {
        cleaned.push(pts[i]);
      }
    }
    this.routePoints = cleaned;
    return cleaned;
  }

  update3DRouteChevrons(fromPos, targetLandmark, elapsed) {
    const pts = this.computeRoute(fromPos, targetLandmark);
    if (pts.length < 2) {
      for (const c of this.chevrons) c.visible = false;
      return;
    }

    // Sample evenly spaced chevrons along the first 150m of the active route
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
    ctx.drawImage(this.topoBase, 0, 0, w, h);

    // Active dashed golden route line
    if (this.routePoints.length >= 2) {
      this.strokePolyline(ctx, this.routePoints, w, h, '#facc15', 2.8, [5, 4]);
    }

    // Sun Shards
    for (const sh of state.shards) {
      if (sh.collected) continue;
      const p = this.worldToCanvas(sh.x, sh.z, w, h);
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5 Landmark Shrine Markers
    for (const lm of LANDMARK_DEFS) {
      const p = this.worldToCanvas(lm.shrineX, lm.shrineZ, w, h);
      const done = state.alignedIds.has(lm.id);
      const active = state.activeLandmark && state.activeLandmark.id === lm.id;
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

    // Parked Rover Marker
    const rv = this.worldToCanvas(state.roverPos.x, state.roverPos.z, w, h);
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.fillRect(rv.x - 4.2, rv.y - 4.2, 8.4, 8.4);
    ctx.strokeRect(rv.x - 4.2, rv.y - 4.2, 8.4, 8.4);

    // Explorer Directional Arrow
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
    ctx.drawImage(this.topoBase, 0, 0, w, h);

    // Subtle sea region labels
    ctx.save();
    ctx.font = 'italic 700 13px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(224, 247, 250, 0.56)';
    ctx.textAlign = 'center';
    const straitPos = this.worldToCanvas(-112, 18, w, h);
    ctx.fillText('STRAIT OF SOLMARE', straitPos.x, straitPos.y);
    const coralPos = this.worldToCanvas(82, 134, w, h);
    ctx.fillText('CORAL CAUSEWAY', coralPos.x, coralPos.y);
    ctx.restore();

    // Active route polyline with warm glow
    if (this.routePoints.length >= 2) {
      this.strokePolyline(ctx, this.routePoints, w, h, 'rgba(250, 204, 21, 0.35)', 9.5);
      this.strokePolyline(ctx, this.routePoints, w, h, '#facc15', 4.0, [10, 7]);
    }

    // Collectible Sun Shards
    for (const sh of state.shards) {
      if (sh.collected) continue;
      const p = this.worldToCanvas(sh.x, sh.z, w, h);
      ctx.fillStyle = '#2dd4bf';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Named Landmark Badges
    for (const lm of LANDMARK_DEFS) {
      const p = this.worldToCanvas(lm.shrineX, lm.shrineZ, w, h);
      const done = state.alignedIds.has(lm.id);
      const active = state.activeLandmark && state.activeLandmark.id === lm.id;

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

      // Label pill beside marker
      ctx.font = '800 11.5px "Segoe UI", sans-serif';
      const label = (done ? '✓ ' : '') + lm.name;
      const tw = ctx.measureText(label).width;
      const lx = p.x > w * 0.68 ? -tw - 18 : 13;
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

    // Sirocco Rover icon
    const rv = this.worldToCanvas(state.roverPos.x, state.roverPos.z, w, h);
    ctx.save();
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.fillRect(rv.x - 6, rv.y - 6, 12, 12);
    ctx.strokeRect(rv.x - 6, rv.y - 6, 12, 12);
    ctx.restore();

    // Explorer directional arrow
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

    // Cartographic Compass Rose in bottom-left corner of atlas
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
