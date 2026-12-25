import * as THREE from './vendor/three.module.min.js';
import {
  LANDMARK_DEFS,
  createTerrainSystem,
  getSurfaceHeight,
  getTerrainHeight,
} from './world/archipelago-heightfield.js';
import { buildArchipelagoLandmarks } from './world/5-landmarks.js';
import { ExplorerCharacter } from './travel/on-foot-with-weight.js';
import { SiroccoRover, SaltSkiff } from './travel/rover-and-skiff.js';
import { CartographyMapSystem } from './map/the-map-is-baked-from-the-world.js';
import { DiscoveryAtlas } from './map/6-vista-cairns-chart-the-coast.js';
import { SundialMissionTracker } from './sundials/each-dial-wakes-at-its-own-hour.js';
import { HourOfTheSun, createSkyAtmosphere, formatHour } from './hour/you-turn-the-sun.js';
import { createSeaSurface, waterLevel, setTideForHour } from './tide/the-sea-rises-with-the-sun.js';
import { buildSandbarMarkers, TIDE_ISLETS, TIDE_WINDOWS, spansText } from './tide/4-bars-dry-at-4-different-hours.js';
import { DayLedger } from './hour/winding-back-costs-the-day.js';
import { LowWaterLog, buildLowWaterFinds, drawFindsOnMap, renderFindTable, findTakenLine, uncoveredCount, LOW_WATER_FINDS } from './tide/24-finds-the-low-sea-uncovers.js';
import { priceTheWays, whatTheHourOpens, WaysFound, WAYS_TO_FIND, renderWaysPanel } from './route/3-ways-priced-in-metres-and-hours.js';
import { proveEveryWay } from './proof/every-way-proven-on-the-heightfield.js';
import { DIAL_HOURS, buildDialFaces, dialHourMatches } from './sundials/each-dial-wakes-at-its-own-hour.js';
import { buildVegetation } from './world/flora-and-rocks.js';
import { ThirdPersonCameraRig } from './feel/camera-frames-the-distance.js';
import { ProceduralAudioEngine } from './sound/sea-wind-steps-and-dial-chords.js';
import { applyUrlShotPreset } from './shots/4-screenshot-poses.js';

export class SolmareGameApp {
  constructor() {
    this.dom = this.collectDom();
    this.canvas = this.dom.canvas;
    this.input = {
      forward: false,
      back: false,
      left: false,
      right: false,
      sprint: false,
      jump: false,
    };
    this.inVehicle = false;
    this.inBoat = false;
    this.mapOpen = false;
    this.started = false;
    this.elapsed = 0;
    this.pointerDragging = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
    this.fixedShotMode = null;
    this.windowFocused = true;

    this.initRendererAndLights();
    this.hour = new HourOfTheSun(6.33);
    this.ledger = new DayLedger(this.hour.hour);
    this.ways = new WaysFound();
    this.finds = new LowWaterLog();
    this.findsList = LOW_WATER_FINDS;
    this.waysTimer = 0;
    this.atmosphere = createSkyAtmosphere(this.scene, this.renderer);
    this.terrain = createTerrainSystem(this.scene);
    this.sea = createSeaSurface(this.scene, getTerrainHeight);
    this.sandbars = buildSandbarMarkers(this.scene, getTerrainHeight);
    this.findMeshes = buildLowWaterFinds(this.scene);
    this.vegetation = buildVegetation(this.scene);
    this.landmarks = buildArchipelagoLandmarks(this.scene);
    this.dialFaces = buildDialFaces(this.scene, this.landmarks.shrines, getSurfaceHeight);
    this.explorer = new ExplorerCharacter(this.scene);
    this.rover = new SiroccoRover(this.scene);
    this.skiff = new SaltSkiff(this.scene);
    this.cameraRig = new ThirdPersonCameraRig(this.camera);
    this.mapSystem = new CartographyMapSystem(this.scene, this.dom.minimapCanvas, this.dom.worldMapCanvas);
    this.atlas = new DiscoveryAtlas(this.scene, this.mapSystem, this.landmarks.shards);
    this.mission = new SundialMissionTracker(this.dom);
    this.audio = new ProceduralAudioEngine();
    this.proof = proveEveryWay(this.mapSystem, { x: -42.5, z: 164.5 });

    this.explorer.placeAt(-42.5, 164.5, Math.PI * 0.92);
    this.rover.placeAt(-49.2, 161.5, Math.PI * 0.94, 0);

    this.bindEvents();
    this.applyHour();
    this.applyUrlShotPreset();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    window.__SOLMARE__ = this;
  }

  // One hour drives the sun, the shadows, the sea level, the sundial shadow lines and the tide readout.
  applyHour() {
    const h = this.hour.hour;
    this.atmosphere.applyHour(h);
    const level = setTideForHour(h);
    this.dialFaces.update(h);
    this.ledger.note(h);
    const opens = whatTheHourOpens(level, h);
    this.dom.hourClock.textContent = formatHour(h);
    this.dom.hourCaption.textContent = this.hour.describe();
    this.dom.hourHand.style.transform = `rotate(${((h - 12) / 12) * 180}deg)`;
    const shown = Math.abs(level) < 0.05 ? '0.0' : `${level > 0 ? '+' : ''}${level.toFixed(1)}`;
    this.dom.tideLevel.textContent = `Sea ${shown} m`;
    this.dom.tideWay.textContent = `${opens.bars}/${opens.of} bars dry · ${opens.reefs}/${opens.of} reefs open`;
    this.dom.tideWay.className = opens.bars > 0 ? 'tide-dry' : opens.reefs > 0 ? 'tide-sail' : 'tide-wait';
    this.dom.dayLedger.textContent = this.ledger.describe();
    this.dom.dayLedger.className = this.ledger.woundBack > 0.017 ? 'ledger-cost' : 'ledger-clean';
    this.refreshWaysPanel();
  }

  // The rule, said once at the start and on the cover: big, with the state of the sea under it, never the answer.
  showRuleBanner(duration = 6) {
    const opens = whatTheHourOpens(this.sea ? setTideForHour(this.hour.hour) : 0, this.hour.hour);
    this.mission.showBanner(
      'THE ONE RULE OF SOLMARE',
      'YOU TURN THE SUN. THE SEA FOLLOWS.',
      `${formatHour(this.hour.hour)} · ${opens.bars} of ${opens.of} bars above the sea · ${opens.reefs} of ${opens.of} reefs deep enough to sail · ` +
        `${uncoveredCount(waterLevel())} of ${LOW_WATER_FINDS.length} seabed finds dry`,
      duration
    );
    this.dom.bannerToast.classList.add('rule');
  }

  refreshWaysPanel() {
    if (!this.mapSystem || !this.mission) return;
    const focusPos = this.getFocusPosition();
    const dial = this.mission.completedAll ? null : this.mission.getActiveLandmark();
    const dialRoute = dial ? this.mapSystem.computeRoute(focusPos, dial, false).slice() : [];
    const ways = priceTheWays({
      hour: this.hour.hour, focusPos, dial, dialRoute, skiffPos: this.skiff.position,
      shardTaken: (id) => this.landmarks.shards.some((sh) => sh.collected && sh.id === `t${TIDE_ISLETS.findIndex((t) => t.id === id) + 1}`),
    });
    renderWaysPanel(this.dom.waysPanel, {
      hour: this.hour.hour, opens: whatTheHourOpens(setTideForHour(this.hour.hour), this.hour.hour), ways, found: this.ways.count,
      finds: { dry: uncoveredCount(setTideForHour(this.hour.hour)), taken: this.finds.count, of: LOW_WATER_FINDS.length },
    });
  }

  onDialWoken(id, hour, live = true) {
    const def = LANDMARK_DEFS.find((l) => l.id === id);
    this.ways.dialWoken(id);
    this.ledger.logStop(hour, def.name, 'wake the dial');
    if (live && this.mission.completedAll) this.showVictory(1800);
  }

  showVictory(delay) {
    const g = this.ledger.grade;
    this.dom.victoryGrade.textContent = g.name;
    this.dom.victoryLedger.textContent = `${this.ledger.describe()} · ${g.note}`;
    this.dom.victoryTimeline.innerHTML = this.ledger.stops
      .map((s) => `<li><b>${formatHour(s.hour)}</b>${s.what}<em>${s.how}</em></li>`).join('');
    this.dom.victorySummary.textContent =
      `Ways found ${this.ways.count}/${WAYS_TO_FIND} · Sun Shards ${this.mission.collectedShards}/${this.mission.totalShards} · ` +
      `${this.finds.describe()} · ` +
      `${Math.round(this.explorer.distanceWalked)} m on foot · ${Math.round(this.rover.distanceDriven)} m by rover · ${Math.round(this.skiff.distanceSailed)} m by skiff`;
    this.dom.victoryProof.textContent = this.proof.line;
    const show = () => {
      this.dom.victoryOverlay.classList.remove('hidden');
      this.dom.waysPanel.classList.add('hidden');
    };
    if (delay > 0) setTimeout(show, delay);
    else show();
  }

  collectDom() {
    const id = (k) => document.getElementById(k);
    return {
      canvas: id('game-canvas'),
      hourClock: id('hour-clock'),
      hourCaption: id('hour-caption'),
      hourHand: id('hour-hand'),
      tideLevel: id('tide-level'),
      tideWay: id('tide-way'),
      missionTitle: id('mission-title'),
      missionCount: id('mission-count'),
      missionTarget: id('mission-target'),
      missionBarFill: id('mission-bar-fill'),
      shardCounter: id('shard-counter'),
      regionLabel: id('region-label'),
      compassStrip: id('compass-strip'),
      compassHeading: id('compass-heading'),
      minimapShell: id('minimap-shell'),
      minimapCanvas: id('minimap-canvas'),
      worldMapOverlay: id('world-map-overlay'),
      worldMapCanvas: id('world-map-canvas'),
      mapProgressBig: id('map-progress-big'),
      mapStatsLine: id('map-stats-line'),
      landmarkList: id('landmark-list'),
      vistaList: id('vista-list'),
      bannerToast: id('banner-toast'),
      bannerKicker: id('banner-kicker'),
      bannerHeading: id('banner-heading'),
      bannerDetail: id('banner-detail'),
      interactPrompt: id('interact-prompt'),
      interactText: id('interact-text'),
      modeBadge: id('mode-badge'),
      speedReadout: id('speed-readout'),
      boostFill: id('boost-fill'),
      btnToggleMap: id('btn-toggle-map'),
      btnCloseMap: id('btn-close-map'),
      btnToggleAudio: id('btn-toggle-audio'),
      titleOverlay: id('title-overlay'),
      btnStartGame: id('btn-start-game'),
      victoryOverlay: id('victory-overlay'),
      victorySummary: id('victory-summary'),
      victoryGrade: id('victory-grade'),
      victoryLedger: id('victory-ledger'),
      victoryTimeline: id('victory-timeline'),
      victoryProof: id('victory-proof'),
      waysPanel: id('ways-panel'),
      dayLedger: id('day-ledger'),
      tideTable: id('tide-table'),
      findTable: id('find-table'),
      findHead: id('find-head'),
      btnKeepExploring: id('btn-keep-exploring'),
      btnRestartGame: id('btn-restart-game'),
    };
  }

  initRendererAndLights() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 1800);
  }

  clearHeldInputs() {
    this.input.forward = false;
    this.input.back = false;
    this.input.left = false;
    this.input.right = false;
    this.input.sprint = false;
    this.input.jump = false;
    this.pointerDragging = false;
    if (this.hour) this.hour.hold(0);
  }

  bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('blur', () => { this.windowFocused = false; this.clearHeldInputs(); this.audio.updateEngine(false, 0); });
    window.addEventListener('focus', () => { this.windowFocused = true; });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (!this.started && (code === 'Enter' || code === 'Space')) {
        this.startGame();
        return;
      }
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = true;
      if (code === 'KeyS' || code === 'ArrowDown') this.input.back = true;
      if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
      if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = true;
      if (code === 'Space') this.input.jump = true;
      if (code === 'KeyQ') this.hour.hold(-1);
      if (code === 'KeyR') this.hour.hold(1);
      if (!e.repeat && (code === 'KeyE' || code === 'KeyF')) this.handleInteract();
      if (!e.repeat && (code === 'KeyM' || code === 'Tab')) {
        e.preventDefault();
        this.toggleMap();
      }
      if (!e.repeat && code === 'Escape' && this.mapOpen) this.toggleMap(false);
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = false;
      if (code === 'KeyS' || code === 'ArrowDown') this.input.back = false;
      if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
      if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = false;
      if (code === 'Space') this.input.jump = false;
      if ((code === 'KeyQ' && this.hour.turning < 0) || (code === 'KeyR' && this.hour.turning > 0)) this.hour.hold(0);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.started || this.mapOpen) return;
      this.audio.unlock();
      this.cameraRig.clearOverride();
      this.pointerDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('mouseup', () => {
      this.pointerDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.started || this.mapOpen) return;
      if (document.pointerLockElement === this.canvas) {
        this.cameraRig.clearOverride();
        this.cameraRig.rotateBy(e.movementX, e.movementY);
      } else if (this.pointerDragging) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.cameraRig.rotateBy(dx, dy);
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (!this.started || this.mapOpen) return;
      this.cameraRig.zoomBy(e.deltaY);
    }, { passive: true });

    this.dom.btnStartGame.addEventListener('click', () => this.startGame());
    this.dom.btnToggleMap.addEventListener('click', () => this.toggleMap());
    this.dom.btnCloseMap.addEventListener('click', () => this.toggleMap(false));
    this.dom.minimapShell.addEventListener('click', () => this.toggleMap());
    this.dom.btnToggleAudio.addEventListener('click', () => {
      this.audio.unlock();
      const on = this.audio.toggle();
      this.dom.btnToggleAudio.textContent = on ? 'Audio On' : 'Audio Off';
    });
    this.dom.btnKeepExploring.addEventListener('click', () => {
      this.dom.victoryOverlay.classList.add('hidden');
      this.dom.waysPanel.classList.remove('hidden');
    });
    this.dom.btnRestartGame.addEventListener('click', () => window.location.reload());

    this.dom.worldMapCanvas.addEventListener('click', (e) => {
      const rect = this.dom.worldMapCanvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * this.dom.worldMapCanvas.width;
      const cy = ((e.clientY - rect.top) / rect.height) * this.dom.worldMapCanvas.height;
      const wp = this.mapSystem.canvasToWorld(cx, cy, this.dom.worldMapCanvas.width, this.dom.worldMapCanvas.height);
      let nearest = null;
      let bestD = 55;
      for (const lm of LANDMARK_DEFS) {
        const d = Math.hypot(wp.x - lm.shrineX, wp.z - lm.shrineZ);
        if (d < bestD) {
          bestD = d;
          nearest = lm;
        }
      }
      if (nearest) {
        this.mission.setTargetLandmark(nearest.id);
        this.refreshWorldMapUI();
      }
    });
  }

  startGame() {
    this.started = true;
    this.audio.unlock();
    this.dom.titleOverlay.classList.add('hidden');
    this.cameraRig.clearOverride();
    this.showRuleBanner(6);
  }

  toggleMap(force) {
    if (!this.started) return;
    this.mapOpen = typeof force === 'boolean' ? force : !this.mapOpen;
    this.dom.worldMapOverlay.classList.toggle('hidden', !this.mapOpen);
    if (this.mapOpen) {
      this.clearHeldInputs();
      this.audio.updateEngine(false, 0);
      this.refreshWorldMapUI();
    }
  }

  getFocusPosition() {
    if (this.inBoat) return this.skiff.position;
    return this.inVehicle ? this.rover.position : this.explorer.position;
  }

  getFocusHeading() {
    if (this.inBoat) return this.skiff.yaw;
    return this.inVehicle ? this.rover.yaw : this.explorer.yaw;
  }

  skiffWithinReach() {
    const dSkiff = Math.hypot(this.explorer.position.x - this.skiff.position.x, this.explorer.position.z - this.skiff.position.z);
    const dRover = Math.hypot(this.explorer.position.x - this.rover.position.x, this.explorer.position.z - this.rover.position.z);
    return dSkiff <= 9 && (dSkiff < dRover || dRover > 8.5);
  }

  toggleSkiff() {
    if (this.inBoat) {
      const land = this.skiff.findLanding();
      if (!land) {
        this.mission.showBanner('NO LANDING HERE', 'Salt Skiff', 'Sail closer to a beach to step ashore.', 2.4);
        return;
      }
      this.inBoat = false;
      this.skiff.setOccupied(false);
      this.explorer.placeAt(land.x, land.z, this.skiff.yaw);
      this.explorer.setVisible(true);
    } else {
      this.inBoat = true;
      this.skiff.setOccupied(true);
      this.explorer.setVisible(false);
    }
  }

  findNearbyShrine(pos, maxDist = 11.5) {
    for (const shrine of this.landmarks.shrines.values()) {
      if (shrine.aligned) continue;
      if (Math.hypot(pos.x - shrine.x, pos.z - shrine.z) <= maxDist) {
        return shrine;
      }
    }
    return null;
  }

  findSafeVehicleExit() {
    const rx = this.rover.position.x;
    const ry = this.rover.position.y;
    const rz = this.rover.position.z;
    const cos = Math.cos(this.rover.yaw);
    const sin = Math.sin(this.rover.yaw);
    // Test right, left, rear, front offsets; reject water or drop-offs (e.g. off Arch Bridge parapet)
    const candidates = [
      { x: rx + cos * 3.1, z: rz - sin * 3.1 },
      { x: rx - cos * 3.1, z: rz + sin * 3.1 },
      { x: rx - sin * 3.4, z: rz - cos * 3.4 },
      { x: rx + sin * 3.4, z: rz + cos * 3.4 },
      { x: rx, z: rz },
    ];
    for (const c of candidates) {
      const cy = getSurfaceHeight(c.x, c.z);
      if (cy >= waterLevel() + 0.35 && Math.abs(cy - ry) <= 2.2) {
        return c;
      }
    }
    return { x: rx, z: rz };
  }

  handleInteract() {
    if (!this.started || this.mapOpen) return;
    this.audio.unlock();
    this.cameraRig.clearOverride();
    const pos = this.getFocusPosition();

    const nearShrine = this.findNearbyShrine(pos, 11.5);
    if (nearShrine) {
      if (!this.inVehicle) this.explorer.triggerInteractPose();
      const aligned = this.mission.alignSundial(nearShrine.id, this.landmarks, this.audio, this.hour.hour);
      if (aligned) this.onDialWoken(nearShrine.id, this.hour.hour);
      return;
    }

    if (this.inBoat || (!this.inVehicle && this.skiffWithinReach())) {
      this.toggleSkiff();
      return;
    }

    if (this.inVehicle) {
      this.inVehicle = false;
      this.rover.setOccupied(false);
      const exitPos = this.findSafeVehicleExit();
      this.explorer.placeAt(exitPos.x, exitPos.z, this.rover.yaw);
      this.explorer.setVisible(true);
    } else {
      const distToRover = Math.hypot(
        this.explorer.position.x - this.rover.position.x,
        this.explorer.position.z - this.rover.position.z
      );
      if (distToRover <= 8.5) {
        this.inVehicle = true;
        this.explorer.setVisible(false);
        this.rover.setOccupied(true);
      }
    }
  }

  updateInteractPrompt() {
    if (!this.started || this.mapOpen) {
      this.dom.interactPrompt.classList.add('hidden');
      return;
    }
    const pos = this.getFocusPosition();
    const shrine = this.findNearbyShrine(pos, 11.5);
    if (shrine) {
      const want = formatHour(DIAL_HOURS[shrine.id]);
      this.dom.interactText.textContent = dialHourMatches(shrine.id, this.hour.hour)
        ? `Wake ${shrine.def.name} Sundial · ${want}`
        : `Turn the sun to ${want} · hold Q / R`;
      this.dom.interactPrompt.classList.remove('hidden');
      return;
    }
    if (this.inVehicle || this.inBoat) {
      this.dom.interactText.textContent = this.inBoat ? 'Step Ashore' : 'Leave Rover';
      this.dom.interactPrompt.classList.toggle('hidden', this.inVehicle);
      return;
    }
    if (this.skiffWithinReach()) {
      this.dom.interactText.textContent = 'Sail Salt Skiff';
      this.dom.interactPrompt.classList.remove('hidden');
      return;
    }
    const dRover = Math.hypot(
      this.explorer.position.x - this.rover.position.x,
      this.explorer.position.z - this.rover.position.z
    );
    if (dRover <= 8.5) {
      this.dom.interactText.textContent = 'Drive Sirocco Rover';
      this.dom.interactPrompt.classList.remove('hidden');
    } else {
      this.dom.interactPrompt.classList.add('hidden');
    }
  }

  checkSunShardPickup(pos) {
    for (const sh of this.landmarks.shards) {
      if (sh.collected) continue;
      if (Math.hypot(pos.x - sh.x, pos.z - sh.z) <= 5.2) {
        this.mission.collectShard(sh, this.audio);
      }
    }
  }

  markShardsCollected(count) {
    this.mission.collectedShards = count;
    for (let i = 0; i < this.landmarks.shards.length; i++) {
      const got = i < count;
      this.landmarks.shards[i].collected = got;
      this.landmarks.shards[i].group.visible = !got;
    }
  }

  refreshWorldMapUI() {
    const focusPos = this.getFocusPosition();
    this.mission.renderLandmarkList(focusPos, (id) => {
      this.mission.setTargetLandmark(id);
      this.mapSystem.update3DRouteChevrons(focusPos, this.mission.getActiveLandmark(), this.elapsed, this.mission.completedAll);
      this.refreshWorldMapUI();
    }, (id) => this.relayToSundial(id));
    this.atlas.renderVistaList(this.dom.vistaList);
    this.dom.tideTable.innerHTML = TIDE_ISLETS.map((t, i) => `<li><b>${t.name}</b>` +
      `<span>walk ${spansText(TIDE_WINDOWS[i].walk)}</span><span>sail ${spansText(TIDE_WINDOWS[i].sail)}</span></li>`).join('');
    renderFindTable(this.dom.findTable, setTideForHour(this.hour.hour), this.finds);
    this.dom.findHead.textContent = `LOW-WATER FINDS · ${this.finds.count}/${LOW_WATER_FINDS.length} TAKEN · ${uncoveredCount(setTideForHour(this.hour.hour))} DRY AT ${formatHour(this.hour.hour)}`;
    this.mapSystem.renderWorldMap({
      focusPos,
      headingYaw: this.getFocusHeading(),
      roverPos: this.rover.position,
      alignedIds: this.mission.alignedIds,
      activeLandmark: this.mission.getActiveLandmark(),
      completedAll: this.mission.completedAll,
      shards: this.landmarks.shards,
      vistas: this.atlas.vistas,
      skiffPos: this.skiff.position,
      drawFinds: (ctx, toCanvas, scale) => drawFindsOnMap(ctx, toCanvas, waterLevel(), this.finds, scale),
    });
  }

  relayToSundial(id) {
    const def = LANDMARK_DEFS.find((l) => l.id === id);
    if (!def || !this.mission.alignedIds.has(id)) return false;
    const spots = [[6, 6], [-6, 6], [6, -6], [-6, -6], [0, 9], [9, 0], [0, -9], [-9, 0]];
    const free = spots.map(([dx, dz]) => ({ x: def.shrineX + dx, z: def.shrineZ + dz }))
      .filter((p) => getSurfaceHeight(p.x, p.z) > waterLevel() + 0.8);
    const foot = free[0] || { x: def.shrineX, z: def.shrineZ + 3 };
    const car = free[1] || foot;
    if (this.inBoat) this.toggleSkiff();
    this.inBoat = false;
    this.skiff.setOccupied(false);
    this.inVehicle = false;
    this.rover.setOccupied(false);
    this.rover.placeAt(car.x, car.z, 0, 0);
    this.explorer.placeAt(foot.x, foot.z, Math.atan2(def.shrineX - foot.x, def.shrineZ - foot.z));
    this.explorer.setVisible(true);
    this.cameraRig.clearOverride();
    this.toggleMap(false);
    this.mission.showBanner('SUNDIAL RELAY', def.name, 'The aligned beacon carried you and the Rover across Solmare.');
    return true;
  }

  applyUrlShotPreset() {
    applyUrlShotPreset(this);
  }

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.started && !this.mapOpen && !this.fixedShotMode && this.hour.update(dt)) this.applyHour();
    this.terrain.update(dt, this.elapsed);
    this.sea.update(this.elapsed, this.atmosphere.sunDir, this.atmosphere.haze);
    this.sandbars.update(this.elapsed);
    this.findMeshes.update(this.elapsed, waterLevel(), this.finds);
    this.landmarks.update(dt, this.elapsed);

    if (this.started && !this.mapOpen && !this.fixedShotMode) {
      const idle = { forward: false, back: false, left: false, right: false, sprint: false, jump: false };
      this.skiff.update(dt, this.inBoat ? this.input : idle, this.elapsed);
      if (this.inBoat) {
        this.explorer.position.copy(this.skiff.position);
        this.rover.update(dt, idle, this.elapsed);
      } else if (this.inVehicle) {
        this.rover.update(dt, this.input, this.elapsed);
        this.explorer.position.copy(this.rover.position);
      } else {
        const res = this.explorer.update(dt, this.input, this.cameraRig.yaw);
        if (res.stepped) this.audio.playFootstep();
        this.rover.update(dt, { forward: false, back: false, left: false, right: false, sprint: false, jump: false }, this.elapsed);
      }
      this.checkSunShardPickup(this.getFocusPosition());
      const taken = this.finds.update(this.getFocusPosition(), !this.inBoat && !this.inVehicle, this.hour.hour, waterLevel());
      if (taken) {
        const t = findTakenLine(taken, this.hour.hour, this.finds.count);
        this.mission.showBanner(t.kicker, t.heading, t.detail);
        this.audio.playShardChime();
      }
      this.ways.update(this.getFocusPosition(), this.inBoat, this.hour.hour, this.ledger);
      this.waysTimer -= dt;
      if (this.waysTimer <= 0) {
        this.waysTimer = 0.3;
        this.refreshWaysPanel();
      }
      this.atlas.update(dt, this.elapsed, this.getFocusPosition(), this.mission, this.audio);
      this.audio.updateEngine(this.inVehicle && this.windowFocused, this.rover.speed);
    } else if (this.fixedShotMode === 'victory') {
      this.explorer.rightArm.rotation.x = -1.55;
      this.explorer.leftArm.rotation.x = -0.82;
    }

    const focusPos = this.getFocusPosition();
    const focusYaw = this.getFocusHeading();
    const speedMps = this.inBoat ? this.skiff.speed : (this.inVehicle ? this.rover.speed : this.explorer.speed);
    const speedKmh = speedMps * 3.6;
    const boostFrac = this.inVehicle ? this.rover.boost : this.explorer.stamina;

    this.cameraRig.update(dt, focusPos, focusYaw, this.inVehicle || this.inBoat, this.inBoat ? this.skiff.speed : this.rover.speed);

    const activeLm = this.mission.getActiveLandmark();
    this.mapSystem.update3DRouteChevrons(focusPos, activeLm, this.elapsed, this.mission.completedAll);
    this.mission.updateHud(
      dt,
      focusPos,
      this.cameraRig.yaw,
      this.inVehicle,
      speedKmh,
      boostFrac,
      this.explorer.distanceWalked,
      this.rover.distanceDriven
    );
    if (this.inBoat) {
      this.dom.modeBadge.textContent = 'SALT SKIFF';
      this.dom.modeBadge.className = 'mode-pill mode-boat';
    }
    this.dom.shardCounter.textContent = `Shards ${this.mission.collectedShards}/${this.mission.totalShards} · Map ${this.atlas.chartedPercent}%`;
    this.dom.mapStatsLine.textContent += ` • ${this.atlas.describe()}`;
    this.updateInteractPrompt();

    const mapState = {
      vistas: this.atlas.vistas,
      skiffPos: this.skiff.position,
      focusPos,
      headingYaw: focusYaw,
      roverPos: this.rover.position,
      alignedIds: this.mission.alignedIds,
      activeLandmark: activeLm,
      completedAll: this.mission.completedAll,
      shards: this.landmarks.shards,
      drawFinds: (ctx, toCanvas, scale) => drawFindsOnMap(ctx, toCanvas, waterLevel(), this.finds, scale),
    };
    this.mapSystem.renderMinimap(mapState);
    if (this.mapOpen) {
      // Redraw map canvas only without rebuilding #landmark-list DOM so clicks work reliably
      this.mapSystem.renderWorldMap(mapState);
    }

    this.atmosphere.update(this.elapsed, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }
}

new SolmareGameApp();
