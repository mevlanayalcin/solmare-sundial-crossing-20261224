import * as THREE from './vendor/three.module.min.js';
import {
  LANDMARK_DEFS,
  createTerrainSystem,
  getSurfaceHeight,
  getTerrainHeight,
} from './world/archipelago-heightfield.js';
import { buildArchipelagoLandmarks } from './world/5-landmarks.js';
import { ExplorerCharacter, SiroccoRover, SaltSkiff } from './travel/walk-drive-sail.js';
import { CartographyMapSystem, DiscoveryAtlas } from './map/charted-map-and-dijkstra-route.js';
import { SundialMissionTracker } from './sundials/each-dial-wakes-at-its-own-hour.js';
import { HourOfTheSun, createSkyAtmosphere, formatHour } from './hour/you-turn-the-sun.js';
import { createSeaSurface, waterLevel, setTideForHour } from './tide/the-sea-rises-with-the-sun.js';
import { buildSandbarMarkers, tideCrossings, TIDE_ISLETS } from './tide/4-sandbars-dry-at-dawn-and-dusk.js';
import { DIAL_HOURS, buildDialFaces, dialHourMatches } from './sundials/each-dial-wakes-at-its-own-hour.js';
import { buildVegetation } from './world/flora-and-rocks.js';

class ThirdPersonCameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = -0.18;
    this.pitch = 0.24;
    this.distance = 11.5;
    this.targetPos = new THREE.Vector3();
    this.currentPos = new THREE.Vector3();
    this.lookTarget = new THREE.Vector3();
    this.initialized = false;
    this.manualOverride = null;
  }

  rotateBy(dx, dy) {
    this.yaw -= dx * 0.0042;
    this.pitch = Math.max(-0.08, Math.min(0.82, this.pitch + dy * 0.0036));
  }

  zoomBy(deltaY) {
    this.distance = Math.max(7.0, Math.min(22.0, this.distance + deltaY * 0.01));
  }

  setPose(camPos, lookAt, fov = 56) {
    this.manualOverride = {
      pos: camPos.clone(),
      look: lookAt.clone(),
      fov,
    };
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(camPos);
    this.camera.lookAt(lookAt);
    const dir = new THREE.Vector3().subVectors(lookAt, camPos);
    this.yaw = Math.atan2(-dir.x, -dir.z);
  }

  clearOverride() {
    this.manualOverride = null;
  }

  update(dt, focusPos, focusYaw, inVehicle, speed) {
    if (this.manualOverride) {
      this.camera.position.copy(this.manualOverride.pos);
      this.camera.lookAt(this.manualOverride.look);
      return;
    }

    // Gently trail behind the Sirocco Rover while driving
    if (inVehicle && Math.abs(speed) > 2.5) {
      const desiredYaw = focusYaw + Math.PI;
      let diff = desiredYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 2.2);
    }

    const baseDist = inVehicle ? Math.max(12.2, this.distance + 1.6) : this.distance;
    const heightBias = inVehicle ? 3.4 : 2.9;

    const horiz = Math.cos(this.pitch) * baseDist;
    const ox = Math.sin(this.yaw) * horiz;
    const oz = Math.cos(this.yaw) * horiz;
    const oy = Math.sin(this.pitch) * baseDist + heightBias;

    this.targetPos.set(focusPos.x + ox, focusPos.y + oy, focusPos.z + oz);

    // Keep camera smoothly above terrain and ocean surface
    const minGround = Math.max(2.2, getSurfaceHeight(this.targetPos.x, this.targetPos.z) + 2.2);
    if (this.targetPos.y < minGround) this.targetPos.y = minGround;

    if (!this.initialized) {
      this.currentPos.copy(this.targetPos);
      this.initialized = true;
    } else {
      this.currentPos.lerp(this.targetPos, Math.min(1, dt * 8.5));
    }

    // Dynamic speed FOV punch in vehicle mode
    const desiredFov = inVehicle ? 56 + Math.min(11, Math.abs(speed) * 0.28) : 55;
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    }

    this.lookTarget.set(
      focusPos.x - Math.sin(this.yaw) * (inVehicle ? 7.5 : 4.2),
      focusPos.y + (inVehicle ? 2.4 : 2.2),
      focusPos.z - Math.cos(this.yaw) * (inVehicle ? 7.5 : 4.2)
    );

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.lookTarget);
  }
}

class ProceduralAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.engineOsc = null;
    this.engineGain = null;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupAmbience();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setupAmbience() {
    if (!this.ctx) return;
    // Soft rover engine purr oscillator
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.frequency.value = 54;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  updateEngine(inVehicle, speed) {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (!inVehicle) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const freq = 52 + Math.min(130, Math.abs(speed) * 3.4);
    const vol = 0.025 + Math.min(0.055, Math.abs(speed) * 0.0018);
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
    this.engineGain.gain.setTargetAtTime(vol, now, 0.1);
  }

  playFootstep() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.07);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playShardChime() {
    if (!this.ctx || !this.enabled) return;
    const notes = [587.33, 880, 1174.66];
    this.playArpeggio(notes, 0.07, 0.28, 0.06);
  }

  playSundialChord(stage) {
    if (!this.ctx || !this.enabled) return;
    const base = 261.63 * Math.pow(1.06, stage);
    const notes = [base, base * 1.25, base * 1.5, base * 2.0, base * 2.5];
    this.playArpeggio(notes, 0.09, 0.65, 0.08);
  }

  playArpeggio(freqs, step, dur, volume) {
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * step);
      gain.gain.setValueAtTime(0.001, now + idx * step);
      gain.gain.linearRampToValueAtTime(volume, now + idx * step + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * step + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * step);
      osc.stop(now + idx * step + dur + 0.05);
    });
  }
}

const PRESET_NODES = {
  overlook: { x: -46, z: 168 }, swBend: { x: -72, z: 148 }, lighthouse: { x: -88, z: 114 }, harbor: { x: -72, z: 94 },
  approach: { x: -54, z: 70 }, bridgeS: { x: -44, z: 48 }, bridgeM: { x: -17, z: 2 }, bridgeN: { x: 10, z: -44 },
  junction: { x: 24, z: -64 }, oliveEast: { x: -18, z: -86 }, olivePass: { x: -74, z: -84 }, windmills: { x: -130, z: -64 },
  coralS: { x: 4, z: 142 }, coralSpit: { x: 52, z: 110 }, coralMid: { x: 96, z: 74 }, eastRidge: { x: 118, z: 44 },
  amphitheater: { x: 136, z: 22 }, eastCove: { x: 114, z: 8 }, neCliff: { x: 96, z: -34 }, neCoast: { x: 58, z: -58 },
  gull: { x: -18, z: 176 }, faro: { x: -124, z: 128 }, coral: { x: 70, z: 118 }, cove: { x: 150, z: -30 }, terrace: { x: -104, z: -98 },
};

// The expedition the screenshot presets replay: south coast, causeway east, the amphitheater, then north over the ridge.
const EXPEDITION_ROUTE = [
  ['overlook', 'swBend', 'lighthouse', 'harbor', 'approach', 'bridgeS', 'bridgeM', 'bridgeN', 'junction'],
  ['overlook', 'gull'], ['swBend', 'faro'],
  ['overlook', 'coralS', 'coralSpit', 'coral', 'coralMid', 'eastRidge', 'amphitheater', 'eastCove', 'cove', 'neCliff', 'neCoast', 'junction'],
  ['junction', 'oliveEast', 'olivePass', 'windmills'],
];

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
    this.hour = new HourOfTheSun(9);
    this.atmosphere = createSkyAtmosphere(this.scene, this.renderer);
    this.terrain = createTerrainSystem(this.scene);
    this.sea = createSeaSurface(this.scene, getTerrainHeight);
    this.sandbars = buildSandbarMarkers(this.scene, getTerrainHeight);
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
    const crossing = tideCrossings(level)[0];
    this.dom.hourClock.textContent = formatHour(h);
    this.dom.hourCaption.textContent = this.hour.describe();
    this.dom.hourHand.style.transform = `rotate(${((h - 12) / 12) * 180}deg)`;
    const shown = Math.abs(level) < 0.05 ? '0.0' : `${level > 0 ? '+' : ''}${level.toFixed(1)}`;
    this.dom.tideLevel.textContent = `Sea ${shown} m`;
    this.dom.tideWay.textContent = crossing.dry
      ? `${TIDE_ISLETS.length} sandbars DRY · walk or drive out`
      : crossing.sail ? `${TIDE_ISLETS.length} sandbars FLOODED · sail the reefs` : `Sandbars flooded · reefs too shallow`;
    this.dom.tideWay.className = crossing.dry ? 'tide-dry' : crossing.sail ? 'tide-sail' : 'tide-wait';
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
      if (aligned && this.mission.completedAll) {
        this.dom.victorySummary.textContent =
          `You woke all 5 sundials, each at its own hour, collected ${this.mission.collectedShards}/${this.mission.totalShards} Sun Shards, ` +
          `walked ${Math.round(this.explorer.distanceWalked)}m on foot, drove ${Math.round(this.rover.distanceDriven)}m in the Sirocco Rover and sailed ${Math.round(this.skiff.distanceSailed)}m in the Salt Skiff.`;
        setTimeout(() => this.dom.victoryOverlay.classList.remove('hidden'), 1800);
      }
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

  stageExpedition({ aligned, shards, target, walked, driven, charted, vistas }) {
    for (const id of aligned) this.mission.alignSundial(id, this.landmarks, null);
    this.markShardsCollected(shards);
    this.mission.setTargetLandmark(target);
    this.explorer.distanceWalked = walked;
    this.rover.distanceDriven = driven;
    const nodes = (ids) => ids.map((i) => PRESET_NODES[i]);
    for (const path of charted) this.atlas.revealPath(nodes(path));
    for (const v of this.atlas.vistas) if (vistas.includes(v.def.id)) this.atlas.discoverVista(v, null, null);
    for (const sh of this.landmarks.shards) if (!sh.collected && Math.hypot(sh.x + 60, sh.z + 40) < 120) sh.hinted = true;
    this.dom.bannerToast.classList.add('hidden');
  }

  applyUrlShotPreset() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (!['dawn', 'noon', 'vista', 'drive', 'shrine', 'map'].includes(shot)) return;
    this.fixedShotMode = shot;
    this.started = true;
    this.dom.titleOverlay.classList.add('hidden');
    const V = THREE.Vector3;
    const south = ['overlook', 'swBend', 'lighthouse', 'harbor', 'approach', 'bridgeS'];

    if (shot === 'dawn' || shot === 'noon') {
      // The same shore at two hours: at 06:40 Faro Bar is dry and the explorer walks it; at 12:10 the sea covers
      // it and the Salt Skiff sails the reef to Faro Rock.
      const dawn = shot === 'dawn';
      this.stageExpedition({
        aligned: [], shards: 3, target: 'lighthouse', walked: 520, driven: 410,
        charted: [south, ['overlook', 'gull'], ['swBend', 'faro']], vistas: ['v-gull', 'v-faro'],
      });
      this.hour.setHour(dawn ? 6.67 : 12.17);
      this.applyHour();
      this.sea.update(0, this.atmosphere.sunDir, this.atmosphere.haze);
      const bar = TIDE_ISLETS[0];
      const at = (f) => ({ x: bar.shore.x + (bar.islet.x - bar.shore.x) * f, z: bar.shore.z + (bar.islet.z - bar.shore.z) * f });
      const towardIslet = Math.atan2(bar.islet.x - bar.shore.x, bar.islet.z - bar.shore.z);
      this.rover.placeAt(bar.shore.x + 5, bar.shore.z - 4, towardIslet, 0);
      if (dawn) {
        const p = at(0.7);
        this.explorer.placeAt(p.x, p.z, towardIslet + 0.5);
      } else {
        const p = at(0.8);
        this.explorer.placeAt(bar.shore.x + 1, bar.shore.z + 1, towardIslet);
        this.inBoat = true;
        this.skiff.placeAt(p.x + 6, p.z + 8, towardIslet + 0.6, 9);
        this.skiff.setOccupied(true);
        this.explorer.setVisible(false);
      }
      const fy = getSurfaceHeight(bar.shore.x, bar.shore.z);
      this.cameraRig.setPose(new V(-204, fy + 15, 124), new V(-129, fy - 3, 76), 60);
      this.mission.showBanner(
        dawn ? 'LOW SUN · THE SEA DRAWS BACK' : 'HIGH SUN · THE SEA COVERS THE BAR',
        dawn ? 'Faro Bar is dry: walk out to Faro Rock' : 'Faro Bar is gone: sail the reef',
        dawn ? 'Turn the sun past 07:30 [R] and the tide takes the bar back.' : 'The bar lies 1.2 m under the noon sea. Only the Salt Skiff crosses now.',
        9999
      );
    } else if (shot === 'vista') {
      this.stageExpedition({
        aligned: ['lighthouse'], shards: 2, target: 'bridge', walked: 412, driven: 260,
        charted: [south, ['overlook', 'gull'], ['swBend', 'faro']], vistas: ['v-gull', 'v-faro'],
      });
      this.explorer.placeAt(-31, 150, Math.PI * 1.05);
      this.rover.placeAt(-24.5, 145.5, Math.PI * 0.97, 0);
      const ey = this.explorer.position.y;
      this.cameraRig.setPose(new V(-26, ey + 11.5, 171), new V(-12, ey - 13, 62), 58);
    } else if (shot === 'drive') {
      this.stageExpedition({
        aligned: ['lighthouse'], shards: 3, target: 'bridge', walked: 430, driven: 640,
        charted: [south, ['overlook', 'gull'], ['swBend', 'faro'], ['bridgeS', 'bridgeM']], vistas: ['v-gull', 'v-faro'],
      });
      this.inVehicle = true;
      this.explorer.setVisible(false);
      this.rover.setOccupied(true);
      const bridgeYaw = Math.atan2(10 - (-44), -44 - 48);
      this.rover.placeAt(-23.5, 13.0, bridgeYaw, 20.5);
      this.rover.boost = 0.62;
      for (let i = 0; i < 10; i++) {
        this.rover.spawnDust(i % 2 === 0);
        this.rover.update(0.03, { forward: true, sprint: true }, 2.0 + i * 0.03);
      }
      this.rover.placeAt(-21.5, 9.5, bridgeYaw, 20.8);
      const ry = this.rover.position.y;
      this.cameraRig.setPose(new V(-33, ry + 8.5, 31), new V(-2, ry + 1.5, -46), 62);
    } else if (shot === 'shrine') {
      this.stageExpedition({
        aligned: ['lighthouse', 'bridge', 'amphitheater'], shards: 4, target: 'windmills', walked: 760, driven: 1380,
        charted: EXPEDITION_ROUTE, vistas: ['v-gull', 'v-faro', 'v-coral', 'v-cove'],
      });
      this.hour.setHour(15.0);
      this.applyHour();
      this.explorer.placeAt(-124.5, -59.5, Math.atan2(-130 + 124.5, -64 + 59.5));
      this.explorer.triggerInteractPose();
      this.explorer.interactTimer = 0.48;
      this.rover.placeAt(-112, -60, 1.2, 0);
      this.mission.alignSundial('windmills', this.landmarks, null);
      this.mission.setTargetLandmark('observatory');
      const sy = this.explorer.position.y;
      this.cameraRig.setPose(new V(-110, sy + 6.5, -47), new V(-140, sy + 3.5, -74), 60);
    } else if (shot === 'map') {
      this.stageExpedition({
        aligned: ['lighthouse', 'bridge', 'amphitheater', 'windmills'], shards: 5, target: 'observatory', walked: 905, driven: 1640,
        charted: [...EXPEDITION_ROUTE, ['olivePass', 'terrace']], vistas: ['v-gull', 'v-faro', 'v-coral', 'v-cove', 'v-terrace'],
      });
      this.hour.setHour(16.8);
      this.applyHour();
      this.explorer.placeAt(-74, -84, -1.2);
      this.rover.placeAt(-66, -82, -1.55, 0);
      const wy = getSurfaceHeight(-74, -84);
      this.cameraRig.setPose(new V(-56, wy + 14, -72), new V(-140, 22, -74), 58);
      this.toggleMap(true);
    }
  }

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.started && !this.mapOpen && !this.fixedShotMode && this.hour.update(dt)) this.applyHour();
    this.terrain.update(dt, this.elapsed);
    this.sea.update(this.elapsed, this.atmosphere.sunDir, this.atmosphere.haze);
    this.sandbars.update(this.elapsed);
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
      this.atlas.update(dt, this.elapsed, this.getFocusPosition(), this.mission, this.audio);
      this.audio.updateEngine(this.inVehicle && this.windowFocused, this.rover.speed);
    } else if (this.fixedShotMode === 'shrine') {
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
