import * as THREE from '../vendor/three.module.min.js';
import { SEA_LEVEL, WORLD_HALF, getTerrainHeight } from './worldTerrain.js';

// The Salt Skiff: a small lateen-sail boat moored at Solmare Quay. It sails only where the water is deep
// enough, heels into turns, leaves a foam wake, and lands the explorer on the nearest beach.

export const SKIFF_MOORING = { x: -11.2, z: 52.1, yaw: 2.47 };
const MIN_DEPTH = 0.7;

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
    return getTerrainHeight(x, z) < SEA_LEVEL - MIN_DEPTH;
  }

  setOccupied(flag) {
    this.occupied = flag;
    this.sailor.visible = flag;
  }

  placeAt(x, z, yaw, speed = 0) {
    this.position.set(x, SEA_LEVEL, z);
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
        if (h > SEA_LEVEL + 0.4 && h < SEA_LEVEL + 12) return { x, z };
      }
    }
    return null;
  }

  spawnWake() {
    const w = this.wake.find((p) => p.life <= 0);
    if (!w) return;
    w.life = 1.6;
    w.mesh.visible = true;
    w.mesh.position.set(this.position.x - Math.sin(this.yaw) * 3, SEA_LEVEL + 0.18, this.position.z - Math.cos(this.yaw) * 3);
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
    this.group.position.set(this.position.x, SEA_LEVEL + bob, this.position.z);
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
