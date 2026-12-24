import * as THREE from '../vendor/three.module.min.js';
import { LANDMARK_DEFS, SHARD_SPOTS, getRegionName } from '../world/archipelago-heightfield.js';
import { HOUR_DAWN, HOUR_DUSK, sunDirectionAt, formatHour } from '../hour/you-turn-the-sun.js';

// Each of the 5 sundials wakes only at its own hour. Around every dial stand 13 hour stones, one for each hour
// from 06:00 to 18:00, set where the gnomon's shadow falls at that hour; the dial's own stone is gold. Stand at
// the dial, turn the sun ([R] on, [Q] back, charged to the day) until the shadow touches the gold stone, then press [E].
// The five hours run dawn to dusk, so the order you wake them in is also a choice of tide.

export const DIAL_HOURS = { lighthouse: 7, bridge: 10, amphitheater: 12, windmills: 15, observatory: 17 };
export const HOUR_TOLERANCE = 0.5;
export const HOUR_STONES_PER_DIAL = HOUR_DUSK - HOUR_DAWN + 1;
const STONE_RING = 6.6;

export function dialHourMatches(id, hour) {
  return Math.abs(hour - DIAL_HOURS[id]) <= HOUR_TOLERANCE;
}

export function shadowBearingAt(hour) {
  const d = sunDirectionAt(hour);
  return Math.atan2(-d.x, -d.z);
}

function hourLabelTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 88, 26);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.font = '800 54px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Builds the hour stones and the shadow line of every dial; update(hour) swings each shadow line to the hour.
export function buildDialFaces(scene, shrines, heightAt) {
  const group = new THREE.Group();
  group.name = 'SundialFaces';
  const stoneMat = new THREE.MeshLambertMaterial({ color: '#e8dcc0' });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f5b83d', emissive: '#a86a00', emissiveIntensity: 0.55, metalness: 0.4, roughness: 0.4 });
  const stoneGeo = new THREE.BoxGeometry(0.55, 0.9, 0.55);
  const goldGeo = new THREE.BoxGeometry(0.95, 1.7, 0.95);
  const lineGeo = new THREE.PlaneGeometry(0.5, STONE_RING);
  lineGeo.translate(0, STONE_RING / 2, 0);
  lineGeo.rotateX(-Math.PI / 2);
  const faces = [];
  for (const shrine of shrines.values()) {
    const dialHour = DIAL_HOURS[shrine.id];
    for (let hr = HOUR_DAWN; hr <= HOUR_DUSK; hr++) {
      const b = shadowBearingAt(hr);
      const x = shrine.x + Math.sin(b) * STONE_RING;
      const z = shrine.z + Math.cos(b) * STONE_RING;
      const gold = hr === dialHour;
      const stone = new THREE.Mesh(gold ? goldGeo : stoneGeo, gold ? goldMat : stoneMat);
      stone.position.set(x, heightAt(x, z) + (gold ? 0.85 : 0.45), z);
      stone.castShadow = true;
      group.add(stone);
      if (gold) {
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: hourLabelTexture(formatHour(hr)), depthWrite: false }));
        label.scale.set(4.2, 1.58, 1);
        label.position.set(x, stone.position.y + 2.6, z);
        group.add(label);
      }
    }
    const lineMat = new THREE.MeshBasicMaterial({ color: '#1e293b', transparent: true, opacity: 0.55, depthWrite: false });
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.set(shrine.x, shrine.y + 0.9, shrine.z);
    line.renderOrder = 2;
    group.add(line);
    faces.push({ shrine, line, lineMat });
  }
  scene.add(group);
  return {
    group,
    update(hour) {
      const b = shadowBearingAt(hour);
      for (const f of faces) {
        f.line.rotation.y = b + Math.PI;
        const on = dialHourMatches(f.shrine.id, hour);
        f.lineMat.color.set(on ? '#fbbf24' : '#1e293b');
        f.lineMat.opacity = on ? 0.9 : 0.55;
      }
    },
  };
}

export class SundialMissionTracker {
  constructor(dom) {
    this.dom = dom;
    this.alignedIds = new Set();
    this.collectedShards = 0;
    this.totalShards = SHARD_SPOTS.length;
    this.activeLandmarkId = LANDMARK_DEFS[0].id;
    this.bannerTimer = 0;
    this.completedAll = false;
  }

  getActiveLandmark() {
    const picked = LANDMARK_DEFS.find((l) => l.id === this.activeLandmarkId);
    if (picked && !this.alignedIds.has(picked.id)) return picked;
    const next = LANDMARK_DEFS.find((l) => !this.alignedIds.has(l.id));
    if (next) {
      this.activeLandmarkId = next.id;
      return next;
    }
    return picked || LANDMARK_DEFS[LANDMARK_DEFS.length - 1];
  }

  setTargetLandmark(id) {
    if (LANDMARK_DEFS.some((l) => l.id === id)) {
      this.activeLandmarkId = id;
    }
  }

  // Waking a dial needs its hour: returns false and says which hour when the shadow is off its gold stone.
  alignSundial(landmarkId, landmarksSystem, audioEngine, hour = DIAL_HOURS[landmarkId]) {
    if (this.alignedIds.has(landmarkId)) return false;
    const def = LANDMARK_DEFS.find((l) => l.id === landmarkId);
    if (!def) return false;
    if (!dialHourMatches(landmarkId, hour)) {
      this.showBanner(
        `THIS DIAL WAKES AT ${formatHour(DIAL_HOURS[landmarkId])}`,
        def.name,
        `The sun says ${formatHour(hour)}. Hold [Q] or [R] until the shadow touches the gold stone.`,
        3.2
      );
      return false;
    }

    this.alignedIds.add(landmarkId);
    landmarksSystem.setShrineAligned(landmarkId, true);
    if (audioEngine) audioEngine.playSundialChord(this.alignedIds.size);

    const doneCount = this.alignedIds.size;
    if (doneCount >= LANDMARK_DEFS.length) {
      this.completedAll = true;
      this.showBanner(
        'ALL 5 SUNDIALS AWAKE',
        'Solstice Convergence Activated!',
        'Every archipelago beacon now links to the Solstice Observatory.'
      );
    } else {
      const next = LANDMARK_DEFS.find((l) => !this.alignedIds.has(l.id));
      if (next) this.activeLandmarkId = next.id;
      this.showBanner(
        `SUNDIAL AWAKE AT ${formatHour(DIAL_HOURS[landmarkId])} • ${doneCount} / ${LANDMARK_DEFS.length}`,
        def.name,
        next ? `New route locked: ${next.name}` : 'Archipelago relay synchronized'
      );
    }
    return true;
  }

  collectShard(shard, audioEngine) {
    if (shard.collected) return false;
    shard.collected = true;
    shard.group.visible = false;
    this.collectedShards += 1;
    if (audioEngine) audioEngine.playShardChime();
    this.showBanner(
      `SUN SHARD DISCOVERED • ${this.collectedShards} / ${this.totalShards}`,
      shard.label,
      'Bonus discovery logged in your Solmare Atlas'
    );
    return true;
  }

  showBanner(kicker, heading, detail, duration = 4.2) {
    this.dom.bannerKicker.textContent = kicker;
    this.dom.bannerHeading.textContent = heading;
    this.dom.bannerDetail.textContent = detail;
    this.dom.bannerToast.classList.remove('hidden');
    this.bannerTimer = duration;
  }

  updateHud(dt, focusPos, cameraYaw, inVehicle, speedKmh, boostFrac, walkMeters, driveMeters) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.dom.bannerToast.classList.add('hidden');
      }
    }

    const done = this.alignedIds.size;
    const total = LANDMARK_DEFS.length;
    const active = this.getActiveLandmark();
    const dist = Math.round(Math.hypot(active.shrineX - focusPos.x, active.shrineZ - focusPos.z));

    this.dom.missionCount.textContent = `${done} / ${total}`;
    this.dom.missionBarFill.style.width = `${(done / total) * 100}%`;
    this.dom.missionTarget.textContent = this.completedAll
      ? 'Convergence Complete — Free Roam Solmare'
      : `Next: ${active.name} · wakes ${formatHour(DIAL_HOURS[active.id])} · ${dist}m`;
    this.dom.shardCounter.textContent = `Sun Shards: ${this.collectedShards} / ${this.totalShards}`;
    this.dom.regionLabel.textContent = getRegionName(focusPos.x, focusPos.z);

    this.dom.modeBadge.textContent = inVehicle ? 'SIROCCO ROVER' : 'ON FOOT';
    this.dom.modeBadge.className = `mode-pill ${inVehicle ? 'mode-rover' : 'mode-foot'}`;
    this.dom.speedReadout.textContent = `${Math.round(Math.abs(speedKmh))} KM/H`;
    this.dom.boostFill.style.width = `${Math.round(Math.max(0, Math.min(1, boostFrac)) * 100)}%`;

    this.updateCompass(focusPos, cameraYaw, active);

    // Update World Map sidebar counts
    this.dom.mapProgressBig.textContent = `${done} / ${total} Sundials Awake`;
    this.dom.mapStatsLine.textContent =
      `On foot: ${Math.round(walkMeters)}m • Rover: ${Math.round(driveMeters)}m • Shards: ${this.collectedShards}/${this.totalShards}`;
  }

  updateCompass(focusPos, cameraYaw, active) {
    // Camera looks along (-sin(yaw), -cos(yaw)); North = -Z -> deg 0
    let headingDeg = ((-cameraYaw * 180) / Math.PI) % 360;
    if (headingDeg < 0) headingDeg += 360;

    const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const card = cardinals[Math.round(headingDeg / 45) % 8];
    this.dom.compassHeading.textContent = `${card} • ${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`;

    const strip = this.dom.compassStrip;
    strip.innerHTML = '';

    const items = [
      { deg: 0, label: 'N', cls: 'cardinal' },
      { deg: 45, label: 'NE', cls: '' },
      { deg: 90, label: 'E', cls: 'cardinal' },
      { deg: 135, label: 'SE', cls: '' },
      { deg: 180, label: 'S', cls: 'cardinal' },
      { deg: 225, label: 'SW', cls: '' },
      { deg: 270, label: 'W', cls: 'cardinal' },
      { deg: 315, label: 'NW', cls: '' },
    ];

    for (const lm of LANDMARK_DEFS) {
      const dx = lm.shrineX - focusPos.x;
      const dz = lm.shrineZ - focusPos.z;
      let b = (Math.atan2(dx, -dz) * 180) / Math.PI;
      if (b < 0) b += 360;
      const done = this.alignedIds.has(lm.id);
      const isGoal = active && active.id === lm.id && !done;
      items.push({
        deg: b,
        label: done ? '✓' : (isGoal ? '☀' : '◆'),
        cls: done ? 'marker-done' : (isGoal ? 'marker-goal' : ''),
      });
    }

    for (const it of items) {
      let delta = it.deg - headingDeg;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      if (Math.abs(delta) > 78) continue;
      const el = document.createElement('span');
      el.className = `compass-tick ${it.cls}`;
      el.style.left = `${50 + (delta / 78) * 48}%`;
      el.textContent = it.label;
      strip.appendChild(el);
    }
  }

  renderLandmarkList(focusPos, onSelect, onRelay) {
    const ul = this.dom.landmarkList;
    ul.innerHTML = '';
    const active = this.getActiveLandmark();
    for (const lm of LANDMARK_DEFS) {
      const done = this.alignedIds.has(lm.id);
      const isActive = active && active.id === lm.id;
      const dist = Math.round(Math.hypot(lm.shrineX - focusPos.x, lm.shrineZ - focusPos.z));
      const li = document.createElement('li');
      li.className = `landmark-item${done ? ' aligned' : ''}${isActive ? ' active-route' : ''}`;
      li.innerHTML = `
        <div>
          <div class="landmark-item-name">${lm.name}</div>
          <div class="landmark-item-meta">Wakes ${formatHour(DIAL_HOURS[lm.id])} • ${lm.region} • ${dist}m</div>
        </div>
        ${done ? '<button type="button" class="relay-btn">RELAY ➜</button>' : `<span class="status-tag status-open">${isActive ? 'ROUTE' : 'OPEN'}</span>`}
      `;
      li.addEventListener('click', () => onSelect(lm.id));
      const relay = li.querySelector('.relay-btn');
      if (relay && onRelay) {
        relay.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onRelay(lm.id);
        });
      }
      ul.appendChild(li);
    }
  }
}
