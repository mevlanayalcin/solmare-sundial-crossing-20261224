import * as THREE from '../vendor/three.module.min.js';
import {
  WORLD_HALF,
  SEA_LEVEL,
  getSurfaceHeight,
  getSurfaceNormal,
  getRoadDistance,
  isOnArchBridge,
} from './worldTerrain.js';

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
    if (nextY < SEA_LEVEL + 0.35 || slopeDelta > 1.85) {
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
