import * as THREE from '../vendor/three.module.min.js';
import { WORLD_HALF, getSurfaceHeight } from '../world/archipelago-heightfield.js';
import { waterLevel } from '../tide/the-sea-rises-with-the-sun.js';
import { FOOTING } from '../tide/4-bars-dry-at-4-different-hours.js';

// The explorer on foot, with weight: speed builds and bleeds off instead of snapping, sprinting spends stamina,
// slopes slow the climb and speed the descent, wet sand by the waterline drags, gravity pulls a jump back down,
// and the body leans and swings with speed. The tide's only rule here: ground less than FOOTING above the sea
// is not ground, so a flooded bar turns you back at the waterline.

export const UPHILL_SLOWEST = 0.55;
export const DOWNHILL_FASTEST = 1.15;
export const WET_SAND_PACE = 0.82;

export class ExplorerCharacter {
  constructor(scene) {
    this.position = new THREE.Vector3(-42, 0, 166);
    this.position.y = getSurfaceHeight(this.position.x, this.position.z);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI * 0.92;
    this.grounded = true;
    this.stamina = 1.0;
    this.pace = 1;
    this.walkPhase = 0;
    this.interactTimer = 0;
    this.speed = 0;
    this.distanceWalked = 0;
    this.visible = true;

    this.group = this.buildMesh();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    scene.add(this.group);
  }

  buildMesh() {
    const g = new THREE.Group();
    g.name = 'ExplorerKael';

    const jacketMat = new THREE.MeshStandardMaterial({ color: '#1b6d85', roughness: 0.62 });
    const scarfMat = new THREE.MeshStandardMaterial({ color: '#f8ebd1', roughness: 0.72 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#8a6f52', roughness: 0.8 });
    const bootMat = new THREE.MeshStandardMaterial({ color: '#3b291d', roughness: 0.75 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e6b896', roughness: 0.7 });
    const hatMat = new THREE.MeshStandardMaterial({ color: '#d49d54', roughness: 0.74 });
    const bandMat = new THREE.MeshStandardMaterial({ color: '#c85a38', roughness: 0.65 });
    const packMat = new THREE.MeshStandardMaterial({ color: '#61412b', roughness: 0.78 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#f5be48', metalness: 0.7, roughness: 0.3 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#4ef2de',
      emissive: '#14b8a6',
      emissiveIntensity: 1.0,
    });

    this.bodyPivot = new THREE.Group();
    g.add(this.bodyPivot);

    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.22, 0.98, 0);
    const legGeo = new THREE.CapsuleGeometry(0.14, 0.56, 6, 8);
    const bootGeo = new THREE.BoxGeometry(0.26, 0.24, 0.42);
    const lLegMesh = new THREE.Mesh(legGeo, pantsMat);
    lLegMesh.position.y = -0.38;
    lLegMesh.castShadow = true;
    const lBoot = new THREE.Mesh(bootGeo, bootMat);
    lBoot.position.set(0, -0.84, 0.06);
    lBoot.castShadow = true;
    this.leftLeg.add(lLegMesh, lBoot);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.22, 0.98, 0);
    const rLegMesh = new THREE.Mesh(legGeo, pantsMat);
    rLegMesh.position.y = -0.38;
    rLegMesh.castShadow = true;
    const rBoot = new THREE.Mesh(bootGeo, bootMat);
    rBoot.position.set(0, -0.84, 0.06);
    rBoot.castShadow = true;
    this.rightLeg.add(rLegMesh, rBoot);

    this.torso = new THREE.Group();
    this.torso.position.y = 1.0;
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.88, 0.46), jacketMat);
    chest.position.y = 0.46;
    chest.castShadow = true;
    this.torso.add(chest);

    const coatHem = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.47, 0.36, 10), jacketMat);
    coatHem.position.y = 0.05;
    coatHem.castShadow = true;
    this.torso.add(coatHem);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.12, 0.49), bootMat);
    belt.position.y = 0.12;
    this.torso.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.52), brassMat);
    buckle.position.y = 0.12;
    this.torso.add(buckle);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.09, 8, 14), scarfMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.92;
    this.torso.add(collar);

    this.scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 0.08), scarfMat);
    this.scarfTail.position.set(0.14, 0.64, -0.29);
    this.scarfTail.rotation.x = 0.25;
    this.torso.add(this.scarfTail);

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.66, 0.32), packMat);
    pack.position.set(0, 0.48, -0.35);
    pack.castShadow = true;
    this.torso.add(pack);
    const compassRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 6, 14), brassMat);
    compassRing.position.set(0, 0.54, -0.52);
    const compassGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), crystalMat);
    compassGem.position.set(0, 0.54, -0.53);
    this.torso.add(compassRing, compassGem);

    const armGeo = new THREE.CapsuleGeometry(0.11, 0.48, 6, 8);
    const handGeo = new THREE.SphereGeometry(0.11, 8, 8);

    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.48, 0.82, 0);
    const lArmM = new THREE.Mesh(armGeo, jacketMat);
    lArmM.position.y = -0.32;
    lArmM.castShadow = true;
    const lHand = new THREE.Mesh(handGeo, skinMat);
    lHand.position.y = -0.66;
    this.leftArm.add(lArmM, lHand);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.48, 0.82, 0);
    const rArmM = new THREE.Mesh(armGeo, jacketMat);
    rArmM.position.y = -0.32;
    rArmM.castShadow = true;
    const rHand = new THREE.Mesh(handGeo, skinMat);
    rHand.position.y = -0.66;
    this.rightArm.add(rArmM, rHand);
    this.torso.add(this.leftArm, this.rightArm);

    this.head = new THREE.Group();
    this.head.position.y = 1.04;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), skinMat);
    skull.position.y = 0.2;
    skull.castShadow = true;
    this.head.add(skull);

    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.58, 0.06, 16), hatMat);
    hatBrim.position.y = 0.36;
    hatBrim.castShadow = true;
    const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.26, 14), hatMat);
    hatCrown.position.y = 0.49;
    const hatRibbon = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.31, 0.08, 14), bandMat);
    hatRibbon.position.y = 0.40;
    this.head.add(hatBrim, hatCrown, hatRibbon);

    this.torso.add(this.head);
    this.bodyPivot.add(this.leftLeg, this.rightLeg, this.torso);

    g.scale.setScalar(1.22);
    return g;
  }

  triggerInteractPose() {
    this.interactTimer = 0.85;
  }

  setVisible(flag) {
    this.visible = flag;
    this.group.visible = flag;
  }

  placeAt(x, z, yaw) {
    this.position.set(x, getSurfaceHeight(x, z), z);
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    if (typeof yaw === 'number') this.yaw = yaw;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
  }

  update(dt, input, cameraYaw) {
    if (!this.visible) return { stepped: false };

    let moveX = 0;
    let moveZ = 0;
    if (input.forward) moveZ += 1;
    if (input.back) moveZ -= 1;
    if (input.left) moveX -= 1;
    if (input.right) moveX += 1;

    const moving = moveX !== 0 || moveZ !== 0;
    const sprinting = moving && input.sprint && this.stamina > 0.08;
    const targetSpeed = moving ? (sprinting ? 14.5 : 8.6) : 0;

    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 0.28);
    } else {
      this.stamina = Math.min(1, this.stamina + dt * 0.24);
    }

    if (moving) {
      const len = Math.hypot(moveX, moveZ);
      moveX /= len;
      moveZ /= len;
      const fwdX = -Math.sin(cameraYaw);
      const fwdZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      const dirX = fwdX * moveZ + rightX * moveX;
      const dirZ = fwdZ * moveZ + rightZ * moveX;

      // Weight: the ground decides the pace. Climbing a slope slows you, running downhill carries you on, and
      // the wet sand of a bar near the waterline drags at your boots.
      const here = getSurfaceHeight(this.position.x, this.position.z);
      const slope = getSurfaceHeight(this.position.x + dirX, this.position.z + dirZ) - here;
      const wetSand = here - waterLevel() < 0.6 ? WET_SAND_PACE : 1;
      const pace = Math.max(UPHILL_SLOWEST, Math.min(DOWNHILL_FASTEST, 1 - slope * 0.9)) * wetSand;
      this.pace = pace;
      const accel = (this.grounded ? 14 : 6) * (sprinting ? 0.8 : 1);
      this.velocity.x += (dirX * targetSpeed * pace - this.velocity.x) * Math.min(1, dt * accel);
      this.velocity.z += (dirZ * targetSpeed * pace - this.velocity.z) * Math.min(1, dt * accel);

      const desiredYaw = Math.atan2(dirX, dirZ);
      let diff = desiredYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 11);
    } else {
      const drag = this.grounded ? 11 : 2.5;
      this.velocity.x *= Math.max(0, 1 - dt * drag);
      this.velocity.z *= Math.max(0, 1 - dt * drag);
    }

    if (input.jump && this.grounded) {
      this.velocity.y = 10.8;
      this.grounded = false;
    }

    this.velocity.y -= 27.5 * dt;

    const nextX = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.position.x + this.velocity.x * dt));
    const nextZ = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.position.z + this.velocity.z * dt));
    const nextGround = getSurfaceHeight(nextX, nextZ);

    if (nextGround < waterLevel() + FOOTING) {
      this.velocity.x *= -0.35;
      this.velocity.z *= -0.35;
    } else {
      const prevX = this.position.x;
      const prevZ = this.position.z;
      this.position.x = nextX;
      this.position.z = nextZ;
      this.distanceWalked += Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    }

    this.position.y += this.velocity.y * dt;
    const groundY = getSurfaceHeight(this.position.x, this.position.z);
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
    }

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    const prevCycle = Math.floor(this.walkPhase / Math.PI);
    if (this.grounded && this.speed > 0.6) {
      this.walkPhase += dt * (4.2 + this.speed * 0.58);
    } else {
      this.walkPhase *= Math.max(0, 1 - dt * 8);
    }
    const curCycle = Math.floor(this.walkPhase / Math.PI);
    const stepped = this.grounded && this.speed > 1.2 && curCycle !== prevCycle;

    const swing = this.grounded ? Math.sin(this.walkPhase) * Math.min(1, this.speed / 9.5) * 0.72 : 0.45;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.78;
    this.rightArm.rotation.x = swing * 0.78;
    this.bodyPivot.position.y = this.grounded ? Math.abs(Math.sin(this.walkPhase)) * 0.08 : 0;
    this.torso.rotation.x = Math.min(0.18, this.speed * 0.011);
    this.scarfTail.rotation.x = 0.25 + Math.min(0.9, this.speed * 0.06) + Math.sin(this.walkPhase * 1.4) * 0.14;

    if (this.interactTimer > 0) {
      this.interactTimer = Math.max(0, this.interactTimer - dt);
      const lift = Math.sin((this.interactTimer / 0.85) * Math.PI);
      this.rightArm.rotation.x = -1.65 * lift;
      this.leftArm.rotation.x = -0.85 * lift;
    }

    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    return { stepped };
  }
}
