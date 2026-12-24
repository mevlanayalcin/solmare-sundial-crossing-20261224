import * as THREE from '../vendor/three.module.min.js';
import { getSurfaceHeight } from '../world/archipelago-heightfield.js';

// A third-person camera that frames the distance: it trails the rover through turns, widens its field of view
// with speed, keeps above the ground and the sea, and pulls back on high ground so the horizon stays in shot.

export class ThirdPersonCameraRig {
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

    // Frame the distance: the higher the ground you stand on, the further the camera pulls back and up, so a
    // ridge or a lighthouse cape shows the horizon and the next landmark instead of your own boots.
    const lift = Math.max(0, Math.min(1, (focusPos.y - 6) / 26));
    const baseDist = (inVehicle ? Math.max(12.2, this.distance + 1.6) : this.distance) + lift * 5.5;
    const heightBias = (inVehicle ? 3.4 : 2.9) + lift * 2.2;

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
