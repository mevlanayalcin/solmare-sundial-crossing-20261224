import { LANDMARK_DEFS, getRegionName } from './worldTerrain.js';

export class SundialMissionTracker {
  constructor(dom) {
    this.dom = dom;
    this.alignedIds = new Set();
    this.collectedShards = 0;
    this.totalShards = 8;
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

  alignSundial(landmarkId, landmarksSystem, audioEngine) {
    if (this.alignedIds.has(landmarkId)) return false;
    const def = LANDMARK_DEFS.find((l) => l.id === landmarkId);
    if (!def) return false;

    this.alignedIds.add(landmarkId);
    landmarksSystem.setShrineAligned(landmarkId, true);
    if (audioEngine) audioEngine.playSundialChord(this.alignedIds.size);

    const doneCount = this.alignedIds.size;
    if (doneCount >= LANDMARK_DEFS.length) {
      this.completedAll = true;
      this.showBanner(
        'ALL 5 SUNDIALS ALIGNED',
        'Solstice Convergence Activated!',
        'Every archipelago beacon now links to the Solstice Observatory.'
      );
    } else {
      const next = LANDMARK_DEFS.find((l) => !this.alignedIds.has(l.id));
      if (next) this.activeLandmarkId = next.id;
      this.showBanner(
        `SUNDIAL ALIGNED • ${doneCount} / ${LANDMARK_DEFS.length}`,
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
      : `Next: ${active.name} • ${dist}m`;
    this.dom.shardCounter.textContent = `Sun Shards: ${this.collectedShards} / ${this.totalShards}`;
    this.dom.regionLabel.textContent = getRegionName(focusPos.x, focusPos.z);

    this.dom.modeBadge.textContent = inVehicle ? 'SIROCCO ROVER' : 'ON FOOT';
    this.dom.modeBadge.className = `mode-pill ${inVehicle ? 'mode-rover' : 'mode-foot'}`;
    this.dom.speedReadout.textContent = `${Math.round(Math.abs(speedKmh))} KM/H`;
    this.dom.boostFill.style.width = `${Math.round(Math.max(0, Math.min(1, boostFrac)) * 100)}%`;

    this.updateCompass(focusPos, cameraYaw, active);

    // Update World Map sidebar counts
    this.dom.mapProgressBig.textContent = `${done} / ${total} Sundials Aligned`;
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
          <div class="landmark-item-meta">${lm.region} • ${dist}m • Elev ${lm.elevationHint}</div>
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
