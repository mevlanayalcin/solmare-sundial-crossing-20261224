import * as THREE from '../vendor/three.module.min.js';
import {
  LANDMARK_DEFS,
  SEA_LEVEL,
  createTerrainSystem,
  getSurfaceHeight,
} from './worldTerrain.js';
import { buildArchipelagoLandmarks } from './landmarks.js';
import { ExplorerCharacter } from './characterController.js';
import { SiroccoRover } from './vehicleController.js';
import { ThirdPersonCameraRig } from './cameraRig.js';
import { CartographyMapSystem } from './navigationMap.js';
import { SundialMissionTracker } from './missionSystem.js';
import { ProceduralAudioEngine } from './audioEngine.js';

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
    this.mapOpen = false;
    this.started = false;
    this.elapsed = 0;
    this.pointerDragging = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
    this.fixedShotMode = null;
    this.windowFocused = true;

    this.initRendererAndLights();
    this.terrain = createTerrainSystem(this.scene);
    this.landmarks = buildArchipelagoLandmarks(this.scene);
    this.explorer = new ExplorerCharacter(this.scene);
    this.rover = new SiroccoRover(this.scene);
    this.cameraRig = new ThirdPersonCameraRig(this.camera);
    this.mapSystem = new CartographyMapSystem(this.scene, this.dom.minimapCanvas, this.dom.worldMapCanvas);
    this.mission = new SundialMissionTracker(this.dom);
    this.audio = new ProceduralAudioEngine();

    this.explorer.placeAt(-42.5, 164.5, Math.PI * 0.92);
    this.rover.placeAt(-49.2, 161.5, Math.PI * 0.94, 0);

    this.bindEvents();
    this.applyUrlShotPreset();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    window.__SOLMARE__ = this;
  }

  collectDom() {
    const id = (k) => document.getElementById(k);
    return {
      canvas: id('game-canvas'),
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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7ecae9');
    this.scene.fog = new THREE.FogExp2('#c8e7f4', 0.00145);

    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 1600);

    const hemi = new THREE.HemisphereLight('#bfe9ff', '#3a8c84', 0.88);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff2d4', 2.25);
    sun.position.set(170, 210, 145);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 680;
    const d = 240;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#6bd5e8', 0.48);
    fill.position.set(-140, 80, -160);
    this.scene.add(fill);
  }

  clearHeldInputs() {
    this.input.forward = false;
    this.input.back = false;
    this.input.left = false;
    this.input.right = false;
    this.input.sprint = false;
    this.input.jump = false;
    this.pointerDragging = false;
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
    this.mission.showBanner(
      'EXPEDITION STARTED',
      'Solmare Archipelago',
      'Board the Sirocco Rover [E] or follow the golden route toward Cape Faro.',
      4.5
    );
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
    return this.inVehicle ? this.rover.position : this.explorer.position;
  }

  getFocusHeading() {
    return this.inVehicle ? this.rover.yaw : this.explorer.yaw;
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
      if (cy >= SEA_LEVEL + 0.35 && Math.abs(cy - ry) <= 2.2) {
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
      const aligned = this.mission.alignSundial(nearShrine.id, this.landmarks, this.audio);
      if (aligned && this.mission.completedAll) {
        this.dom.victorySummary.textContent =
          `You aligned all 5 Sundial Beacons across Solmare Archipelago, collected ${this.mission.collectedShards}/${this.mission.totalShards} Sun Shards, ` +
          `walked ${Math.round(this.explorer.distanceWalked)}m on foot, and drove ${Math.round(this.rover.distanceDriven)}m in the Sirocco Rover.`;
        setTimeout(() => this.dom.victoryOverlay.classList.remove('hidden'), 1800);
      }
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
      this.dom.interactText.textContent = `Align ${shrine.def.name} Sundial`;
      this.dom.interactPrompt.classList.remove('hidden');
      return;
    }
    if (this.inVehicle) {
      this.dom.interactPrompt.classList.add('hidden');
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
    });
    this.mapSystem.renderWorldMap({
      focusPos,
      headingYaw: this.getFocusHeading(),
      roverPos: this.rover.position,
      alignedIds: this.mission.alignedIds,
      activeLandmark: this.mission.getActiveLandmark(),
      completedAll: this.mission.completedAll,
      shards: this.landmarks.shards,
    });
  }

  applyUrlShotPreset() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (!['vista', 'drive', 'shrine', 'map'].includes(shot)) return;
    this.fixedShotMode = shot;
    this.started = true;
    this.dom.titleOverlay.classList.add('hidden');

    if (shot === 'vista') {
      this.mission.alignSundial('lighthouse', this.landmarks, null);
      this.dom.bannerToast.classList.add('hidden');
      this.mission.setTargetLandmark('bridge');
      this.markShardsCollected(2);
      this.explorer.distanceWalked = 142;
      this.rover.distanceDriven = 310;

      this.inVehicle = false;
      this.rover.setOccupied(false);
      this.explorer.setVisible(true);
      this.explorer.placeAt(-39.5, 161.8, Math.PI * 0.88);
      this.rover.placeAt(-45.2, 159.2, Math.PI * 0.82, 0);

      const camY = getSurfaceHeight(-35, 175) + 6.4;
      this.cameraRig.setPose(
        new THREE.Vector3(-34.5, camY, 175.5),
        new THREE.Vector3(-48.0, 15.2, 34.0),
        60
      );
    } else if (shot === 'drive') {
      this.mission.alignSundial('lighthouse', this.landmarks, null);
      this.dom.bannerToast.classList.add('hidden');
      this.mission.setTargetLandmark('bridge');
      this.markShardsCollected(3);
      this.explorer.distanceWalked = 165;
      this.rover.distanceDriven = 620;

      this.inVehicle = true;
      this.explorer.setVisible(false);
      this.rover.setOccupied(true);
      const bridgeYaw = Math.atan2(10 - (-44), -44 - 48);
      this.rover.placeAt(-23.5, 13.0, bridgeYaw, 20.5);
      this.rover.boost = 0.78;
      for (let i = 0; i < 14; i++) {
        this.rover.spawnDust(i % 2 === 0);
        this.rover.update(0.03, { forward: true, sprint: true }, 2.0 + i * 0.03);
      }
      this.rover.placeAt(-21.5, 9.5, bridgeYaw, 20.8);
      const ry = this.rover.position.y;
      this.cameraRig.setPose(
        new THREE.Vector3(-29.5, ry + 5.8, 25.0),
        new THREE.Vector3(-4.0, ry + 2.4, -46.0),
        60
      );
    } else if (shot === 'shrine') {
      this.mission.alignSundial('lighthouse', this.landmarks, null);
      this.mission.alignSundial('bridge', this.landmarks, null);
      this.mission.alignSundial('amphitheater', this.landmarks, null);
      this.markShardsCollected(4);
      this.explorer.distanceWalked = 290;
      this.rover.distanceDriven = 940;

      this.inVehicle = false;
      this.rover.setOccupied(false);
      this.explorer.setVisible(true);
      this.explorer.placeAt(131.8, 25.4, Math.atan2(136 - 131.8, 22 - 25.4));
      this.explorer.triggerInteractPose();
      this.explorer.interactTimer = 0.48;
      this.rover.placeAt(120.5, 20.0, 1.35, 0);

      const ay = getSurfaceHeight(136, 22);
      this.cameraRig.setPose(
        new THREE.Vector3(120.5, ay + 7.2, 34.0),
        new THREE.Vector3(141.0, ay + 6.6, 16.0),
        58
      );
    } else if (shot === 'map') {
      this.mission.alignSundial('lighthouse', this.landmarks, null);
      this.mission.alignSundial('bridge', this.landmarks, null);
      this.mission.alignSundial('amphitheater', this.landmarks, null);
      this.dom.bannerToast.classList.add('hidden');
      this.mission.setTargetLandmark('windmills');
      this.markShardsCollected(5);
      this.explorer.distanceWalked = 340;
      this.rover.distanceDriven = 1280;

      this.inVehicle = false;
      this.rover.setOccupied(false);
      this.explorer.setVisible(true);
      this.explorer.placeAt(-46, -84, -1.45);
      this.rover.placeAt(-36, -82, -1.55, 0);
      const wy = getSurfaceHeight(-46, -84);
      this.cameraRig.setPose(
        new THREE.Vector3(-28, wy + 14, -72),
        new THREE.Vector3(-120, 22, -74),
        58
      );
      this.toggleMap(true);
    }
  }

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    this.terrain.update(dt, this.elapsed);
    this.landmarks.update(dt, this.elapsed);

    if (this.started && !this.mapOpen && !this.fixedShotMode) {
      if (this.inVehicle) {
        this.rover.update(dt, this.input, this.elapsed);
        this.explorer.position.copy(this.rover.position);
      } else {
        const res = this.explorer.update(dt, this.input, this.cameraRig.yaw);
        if (res.stepped) this.audio.playFootstep();
        this.rover.update(dt, { forward: false, back: false, left: false, right: false, sprint: false, jump: false }, this.elapsed);
      }
      this.checkSunShardPickup(this.getFocusPosition());
      this.audio.updateEngine(this.inVehicle && this.windowFocused, this.rover.speed);
    } else if (this.fixedShotMode === 'shrine') {
      this.explorer.rightArm.rotation.x = -1.55;
      this.explorer.leftArm.rotation.x = -0.82;
    }

    const focusPos = this.getFocusPosition();
    const focusYaw = this.getFocusHeading();
    const speedMps = this.inVehicle ? this.rover.speed : this.explorer.speed;
    const speedKmh = speedMps * 3.6;
    const boostFrac = this.inVehicle ? this.rover.boost : this.explorer.stamina;

    this.cameraRig.update(dt, focusPos, focusYaw, this.inVehicle, this.rover.speed);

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
    this.updateInteractPrompt();

    const mapState = {
      focusPos,
      headingYaw: focusYaw,
      roverPos: this.rover.position,
      alignedIds: this.mission.alignedIds,
      activeLandmark: activeLm,
      completedAll: this.mission.completedAll,
      shards: this.landmarks.shards,
    };
    this.mapSystem.renderMinimap(mapState);
    if (this.mapOpen) {
      // Redraw map canvas only without rebuilding #landmark-list DOM so clicks work reliably
      this.mapSystem.renderWorldMap(mapState);
    }

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }
}

new SolmareGameApp();
