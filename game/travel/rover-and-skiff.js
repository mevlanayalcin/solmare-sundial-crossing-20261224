import * as THREE from '../vendor/three.module.min.js';
import {
  WORLD_HALF,
  getTerrainHeight,
  getSurfaceHeight,
  getSurfaceNormal,
  getRoadDistance,
  isOnArchBridge,
} from '../world/archipelago-heightfield.js';
import { waterLevel } from '../tide/the-sea-rises-with-the-sun.js';
import { WHEEL_FOOTING, SKIFF_DRAFT } from '../tide/4-bars-dry-at-4-different-hours.js';

// Two vehicles that split the archipelago between them by the hour. The Sirocco Rover drives the roads, the Arch
// Bridge and any bar with WHEEL_FOOTING of dry sand, with boost, drift and dust; it stops at the waterline. The Salt
// Skiff sails only where the sea is deeper than its SKIFF_DRAFT at the hour you set, so it runs aground on a reef at
// low sun and floats over the same reef at noon.

export class SiroccoRover {
  constructor(scene) {
    this.position = new THREE.Vector3(-48, 0, 165);
    this.position.y = getSurfaceHeight(this.position.x, this.position.z);
    this.yaw = Math.PI * 1.06;
    this.speed = 0;
    this.steerAngle = 0;
    this.boost = 1.0;
    this.occupied = false;
    this.distanceDriven = 0;
    this.wheelSpin = 0;

    this.group = this.buildMesh();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    scene.add(this.group);

    this.dustPool = [];
    this.dustCursor = 0;
    const dustGeo = new THREE.SphereGeometry(0.42, 6, 5);
    for (let i = 0; i < 42; i++) {
      const m = new THREE.Mesh(
        dustGeo,
        new THREE.MeshBasicMaterial({ color: '#f2dec0', transparent: true, opacity: 0.0 })
      );
      m.visible = false;
      scene.add(m);
      this.dustPool.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.85 });
    }
    this.dustTimer = 0;
    this._normal = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._quatAlign = new THREE.Quaternion();
    this._quatYaw = new THREE.Quaternion();
  }

  buildMesh() {
    const g = new THREE.Group();
    g.name = 'SiroccoRover';

    const bodyMat = new THREE.MeshStandardMaterial({ color: '#df5c35', roughness: 0.36, metalness: 0.22 });
    const creamMat = new THREE.MeshStandardMaterial({ color: '#faf2df', roughness: 0.48 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#e6b24c', roughness: 0.28, metalness: 0.78 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#202b38', roughness: 0.75 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#1b222a', roughness: 0.92 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#fff4c2',
      emissive: '#fbbf24',
      emissiveIntensity: 1.15,
    });
    const boostMat = new THREE.MeshStandardMaterial({
      color: '#4ef2de',
      emissive: '#14b8a6',
      emissiveIntensity: 1.2,
    });

    this.chassis = new THREE.Group();
    this.chassis.position.y = 0.78;
    g.add(this.chassis);

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 4.1), darkMat);
    base.castShadow = true;
    this.chassis.add(base);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.62, 3.65), bodyMat);
    hull.position.set(0, 0.42, -0.05);
    hull.castShadow = true;
    hull.receiveShadow = true;
    this.chassis.add(hull);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.36, 1.55), bodyMat);
    hood.position.set(0, 0.76, 1.0);
    hood.rotation.x = 0.16;
    hood.castShadow = true;
    this.chassis.add(hood);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.39, 1.58), creamMat);
    stripe.position.set(0, 0.77, 1.0);
    stripe.rotation.x = 0.16;
    this.chassis.add(stripe);

    const cageGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.5, 8);
    const posts = [
      [-0.86, 1.32, 0.25, -0.25], [0.86, 1.32, 0.25, -0.25],
      [-0.86, 1.32, -1.25, 0.18], [0.86, 1.32, -1.25, 0.18],
    ];
    for (const [px, py, pz, tilt] of posts) {
      const p = new THREE.Mesh(cageGeo, brassMat);
      p.position.set(px, py, pz);
      p.rotation.x = tilt;
      p.castShadow = true;
      this.chassis.add(p);
    }
    const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 1.48), creamMat);
    roofBar.position.set(0, 2.04, -0.52);
    roofBar.castShadow = true;
    this.chassis.add(roofBar);

    for (const s of [-0.62, 0.62]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.24, 12), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(s, 0.72, 1.88);
      this.chassis.add(lamp);

      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.45, 10), boostMat);
      thruster.rotation.x = Math.PI / 2;
      thruster.position.set(s * 0.75, 0.66, -1.92);
      this.chassis.add(thruster);
    }

    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.36, 14), tireMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, 1.05, -1.96);
    this.chassis.add(spare);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.5, 6), brassMat);
    pole.position.set(0.88, 2.2, -1.65);
    this.chassis.add(pole);
    this.pennant = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.42),
      new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide })
    );
    this.pennant.position.set(0.88, 3.22, -2.12);
    this.pennant.rotation.y = Math.PI / 2;
    this.chassis.add(this.pennant);

    this.seatedDriver = new THREE.Group();
    this.seatedDriver.position.set(0, 0.85, -0.35);
    const dTorso = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.76, 0.42),
      new THREE.MeshStandardMaterial({ color: '#1b6d85', roughness: 0.6 })
    );
    dTorso.position.y = 0.4;
    const dScarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.08, 6, 12), creamMat);
    dScarf.rotation.x = Math.PI / 2;
    dScarf.position.y = 0.8;
    const dHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#e6b896', roughness: 0.7 })
    );
    dHead.position.y = 0.98;
    const dBrim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.54, 0.06, 14),
      new THREE.MeshStandardMaterial({ color: '#d49d54', roughness: 0.75 })
    );
    dBrim.position.y = 1.13;
    const dCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.27, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: '#d49d54', roughness: 0.75 })
    );
    dCrown.position.y = 1.24;
    this.seatedDriver.add(dTorso, dScarf, dHead, dBrim, dCrown);
    this.seatedDriver.visible = false;
    this.chassis.add(this.seatedDriver);

    this.wheels = [];
    this.frontPivots = [];
    const tireGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.52, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.55, 10);
    rimGeo.rotateZ(Math.PI / 2);
    const wheelOffsets = [
      [-1.22, 0.62, 1.35, true],
      [1.22, 0.62, 1.35, true],
      [-1.24, 0.62, -1.32, false],
      [1.24, 0.62, -1.32, false],
    ];
    for (const [wx, wy, wz, isFront] of wheelOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wy, wz);
      const wheelMesh = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, brassMat);
      wheelMesh.add(tire, rim);
      pivot.add(wheelMesh);
      g.add(pivot);
      this.wheels.push(wheelMesh);
      if (isFront) this.frontPivots.push(pivot);
    }

    return g;
  }

  setOccupied(flag) {
    this.occupied = flag;
    this.seatedDriver.visible = flag;
  }

  placeAt(x, z, yaw, speed = 0) {
    this.position.set(x, getSurfaceHeight(x, z), z);
    this.yaw = yaw;
    this.speed = speed;
    this.alignToTerrain(1.0);
  }

  spawnDust(boosting) {
    const p = this.dustPool[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % this.dustPool.length;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const side = (this.dustCursor % 2 === 0 ? -1 : 1) * 1.1;
    p.mesh.position.set(
      this.position.x - sin * 1.9 + cos * side,
      this.position.y + 0.45,
      this.position.z - cos * 1.9 - sin * side
    );
    p.vel.set(
      (Math.random() - 0.5) * 1.8 - sin * 2.2,
      1.6 + Math.random() * 1.4,
      (Math.random() - 0.5) * 1.8 - cos * 2.2
    );
    p.mesh.material.color.set(boosting ? '#5ef2df' : '#f2dec0');
    p.mesh.scale.setScalar(boosting ? 1.15 : 0.85);
    p.mesh.visible = true;
    p.life = p.maxLife;
  }

  alignToTerrain(blend = 0.2) {
    const n = getSurfaceNormal(this.position.x, this.position.z, this._normal);
    this._quatYaw.setFromAxisAngle(this._up, this.yaw);
    this._quatAlign.setFromUnitVectors(this._up, n);
    this._quatAlign.multiply(this._quatYaw);
    if (blend >= 1) {
      this.group.quaternion.copy(this._quatAlign);
    } else {
      this.group.quaternion.slerp(this._quatAlign, blend);
    }
    this.group.position.copy(this.position);
  }

  update(dt, input, elapsed) {
    const onBridge = isOnArchBridge(this.position.x, this.position.z);
    const rd = getRoadDistance(this.position.x, this.position.z);
    const onHighway = onBridge || rd.highway < 5.5;
    const boosting = this.occupied && input.sprint && input.forward && this.boost > 0.05;

    if (this.occupied) {
      const maxSpeed = (onHighway ? 32 : 24) * (boosting ? 1.38 : 1.0);
      const accel = (onHighway ? 22 : 17) * (boosting ? 1.55 : 1.0);

      if (input.forward) {
        this.speed += accel * dt;
      } else if (input.back) {
        this.speed -= 18 * dt;
      } else {
        this.speed *= Math.max(0, 1 - dt * 2.1);
      }

      if (input.jump) {
        this.speed *= Math.max(0, 1 - dt * 5.8);
      }

      this.speed = Math.max(-10, Math.min(maxSpeed, this.speed));

      const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      this.steerAngle += (steerInput * 0.56 - this.steerAngle) * Math.min(1, dt * 10);
      const speedFactor = Math.min(1, Math.abs(this.speed) / 6.5);
      const dirSign = this.speed >= -0.1 ? 1 : -1;
      this.yaw += this.steerAngle * 2.25 * speedFactor * dirSign * dt;

      if (boosting) {
        this.boost = Math.max(0, this.boost - dt * 0.34);
      } else {
        this.boost = Math.min(1, this.boost + dt * 0.2);
      }
    } else {
      this.speed *= Math.max(0, 1 - dt * 4.5);
      this.steerAngle *= Math.max(0, 1 - dt * 8);
      this.boost = Math.min(1, this.boost + dt * 0.25);
    }

    const vx = Math.sin(this.yaw) * this.speed;
    const vz = Math.cos(this.yaw) * this.speed;
    const nextX = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.position.x + vx * dt));
    const nextZ = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.position.z + vz * dt));
    const nextY = getSurfaceHeight(nextX, nextZ);

    const slopeDelta = nextY - this.position.y;
    if (nextY < waterLevel() + WHEEL_FOOTING || slopeDelta > 1.85) {
      this.speed *= -0.3;
    } else {
      const moved = Math.hypot(nextX - this.position.x, nextZ - this.position.z);
      this.position.set(nextX, nextY, nextZ);
      if (this.occupied) this.distanceDriven += moved;
    }

    this.wheelSpin += (this.speed / 0.62) * dt;
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    for (const fp of this.frontPivots) fp.rotation.y = this.steerAngle * 0.9;
    this.chassis.position.y = 0.78 + Math.sin(elapsed * 14) * Math.min(0.06, Math.abs(this.speed) * 0.002);
    this.chassis.rotation.z = -this.steerAngle * Math.min(0.14, Math.abs(this.speed) * 0.005);
    this.pennant.rotation.y = Math.PI / 2 + Math.sin(elapsed * (6 + Math.abs(this.speed) * 0.4)) * 0.28;

    this.alignToTerrain(Math.min(1, dt * 10));

    if (Math.abs(this.speed) > 4.5) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.spawnDust(boosting);
        this.dustTimer = boosting ? 0.032 : 0.065;
      }
    }
    for (const p of this.dustPool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
      } else {
        const k = p.life / p.maxLife;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(0.55 + (1 - k) * 1.45);
        p.mesh.material.opacity = k * 0.55;
      }
    }
  }
}

// The Salt Skiff: a small lateen-sail boat moored at Solmare Quay. It sails only where the water is deep
// enough, heels into turns, leaves a foam wake, and lands the explorer on the nearest beach.

export const SKIFF_MOORING = { x: -11.2, z: 52.1, yaw: 2.47 };
const MIN_DEPTH = SKIFF_DRAFT;

export class SaltSkiff {
  constructor(scene) {
    this.position = new THREE.Vector3();
    this.yaw = 0;
    this.speed = 0;
    this.rudder = 0;
    this.occupied = false;
    this.distanceSailed = 0;
    this.group = new THREE.Group();
    this.group.name = 'SaltSkiff';
    this.buildMesh();
    this.wake = [];
    this.wakeTimer = 0;
    const foam = new THREE.MeshBasicMaterial({ color: '#f4fffd', transparent: true, opacity: 0.6, depthWrite: false });
    const ring = new THREE.RingGeometry(0.5, 1.1, 14);
    ring.rotateX(-Math.PI / 2);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(ring, foam.clone());
      m.visible = false;
      scene.add(m);
      this.wake.push({ mesh: m, life: 0 });
    }
    scene.add(this.group);
    this.placeAt(SKIFF_MOORING.x, SKIFF_MOORING.z, SKIFF_MOORING.yaw);
  }

  buildMesh() {
    const wood = new THREE.MeshStandardMaterial({ color: '#2f7fa6', roughness: 0.6 });
    const trim = new THREE.MeshStandardMaterial({ color: '#f4ead3', roughness: 0.7 });
    const deck = new THREE.MeshStandardMaterial({ color: '#a8743f', roughness: 0.85 });
    const sailMat = new THREE.MeshStandardMaterial({ color: '#f7e7c4', roughness: 0.8, side: THREE.DoubleSide });
    this.hull = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 5.6), wood);
    body.position.y = 0.35;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.16, 2.2, 4), wood);
    bow.rotation.set(Math.PI / 2, Math.PI / 4, 0);
    bow.scale.set(1, 1, 0.62);
    bow.position.set(0, 0.35, 3.7);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.18, 5.7), trim);
    rail.position.y = 0.9;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 5.0), deck);
    floor.position.y = 0.82;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6.2, 6), deck);
    mast.position.set(0, 3.9, 0.9);
    const sailGeo = new THREE.BufferGeometry();
    sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.3, 3.2, 0, 6.9, 0.7, 0, 1.2, -1.9], 3));
    sailGeo.computeVertexNormals();
    this.sail = new THREE.Mesh(sailGeo, sailMat);
    this.sail.position.y = 0.2;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.2, 5.64), new THREE.MeshStandardMaterial({ color: '#e0623b' }));
    stripe.position.y = 0.55;
    this.hull.add(body, bow, rail, floor, mast, this.sail, stripe);
    for (const m of this.hull.children) m.castShadow = true;
    this.helm = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.7), deck);
    seat.position.set(0, 1.1, -1.9);
    this.helm.add(seat);
    this.sailor = new THREE.Group();
    const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.6, 4, 8), new THREE.MeshStandardMaterial({ color: '#1f6f8b' }));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshStandardMaterial({ color: '#e7b48a' }));
    head.position.y = 0.72;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 14), new THREE.MeshStandardMaterial({ color: '#d9a55b' }));
    brim.position.y = 0.9;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.26, 12), brim.material);
    crown.position.y = 1.04;
    this.sailor.add(coat, head, brim, crown);
    this.sailor.position.set(0, 1.75, -1.9);
    this.sailor.visible = false;
    this.helm.add(this.sailor);
    this.hull.add(this.helm);
    this.group.add(this.hull);
  }

  static isSailable(x, z) {
    return getTerrainHeight(x, z) < waterLevel() - MIN_DEPTH;
  }

  setOccupied(flag) {
    this.occupied = flag;
    this.sailor.visible = flag;
  }

  placeAt(x, z, yaw, speed = 0) {
    this.position.set(x, waterLevel(), z);
    this.yaw = yaw;
    this.speed = speed;
    this.group.position.copy(this.position);
    this.group.rotation.y = yaw;
  }

  findLanding() {
    for (let r = 3; r <= 20; r += 1.5) {
      for (let k = 0; k < 16; k++) {
        const a = this.yaw + (k / 16) * Math.PI * 2;
        const x = this.position.x + Math.sin(a) * r;
        const z = this.position.z + Math.cos(a) * r;
        const h = getTerrainHeight(x, z);
        if (h > waterLevel() + 0.4 && h < waterLevel() + 12) return { x, z };
      }
    }
    return null;
  }

  spawnWake() {
    const w = this.wake.find((p) => p.life <= 0);
    if (!w) return;
    w.life = 1.6;
    w.mesh.visible = true;
    w.mesh.position.set(this.position.x - Math.sin(this.yaw) * 3, waterLevel() + 0.18, this.position.z - Math.cos(this.yaw) * 3);
    w.mesh.scale.setScalar(0.6);
  }

  update(dt, input, elapsed) {
    if (this.occupied) {
      const gust = input.sprint ? 1.35 : 1.0;
      if (input.forward) this.speed += 9 * gust * dt;
      else if (input.back) this.speed -= 7 * dt;
      else this.speed *= Math.max(0, 1 - dt * 0.6);
      this.speed = Math.max(-4, Math.min(19 * gust, this.speed));
      const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      this.rudder += (steer - this.rudder) * Math.min(1, dt * 4);
      this.yaw += this.rudder * 0.9 * Math.min(1, Math.abs(this.speed) / 4) * dt;
    } else {
      this.speed *= Math.max(0, 1 - dt * 1.5);
      this.rudder *= Math.max(0, 1 - dt * 3);
    }
    const nx = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.position.x + Math.sin(this.yaw) * this.speed * dt));
    const nz = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.position.z + Math.cos(this.yaw) * this.speed * dt));
    if (SaltSkiff.isSailable(nx, nz)) {
      if (this.occupied) this.distanceSailed += Math.hypot(nx - this.position.x, nz - this.position.z);
      this.position.x = nx;
      this.position.z = nz;
    } else {
      this.speed *= -0.25;
    }
    const bob = Math.sin(elapsed * 1.7 + this.position.x * 0.1) * 0.14;
    this.group.position.set(this.position.x, waterLevel() + bob, this.position.z);
    this.group.rotation.set(Math.sin(elapsed * 1.3) * 0.03 - this.speed * 0.004, this.yaw, -this.rudder * Math.min(0.22, Math.abs(this.speed) * 0.015));
    this.sail.rotation.y = -this.rudder * 0.35 + Math.sin(elapsed * 2.1) * 0.04;

    if (Math.abs(this.speed) > 3) {
      this.wakeTimer -= dt;
      if (this.wakeTimer <= 0) {
        this.spawnWake();
        this.wakeTimer = 0.09;
      }
    }
    for (const w of this.wake) {
      if (w.life <= 0) continue;
      w.life -= dt;
      w.mesh.visible = w.life > 0;
      w.mesh.scale.setScalar(0.6 + (1.6 - w.life) * 2.2);
      w.mesh.material.opacity = Math.max(0, w.life / 1.6) * 0.6;
    }
  }
}
