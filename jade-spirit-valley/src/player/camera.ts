import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { InputSource } from '../core/input.ts';
import type { CollisionWorld } from '../physics/collision.ts';
import { SPAWN_YAW } from '../shared/layout.ts';

export class ThirdPersonCamera {
  yaw = SPAWN_YAW;
  pitch = -0.06;
  readonly forward = new Vector3(0, 0, -1);
  private distance = 4.8;
  private current = 4.8;
  private focus = new Vector3();
  private back = new Vector3();
  private started = false;
  /** Close-up framing for the menu. */
  portrait = false;

  constructor(private camera: PerspectiveCamera, private world: CollisionWorld, private sensitivity = 0.0022) {}

  update(dt: number, input: InputSource, target: Vector3, speed: number): void {
    const look = input.consumeLook();
    this.yaw -= look.x * this.sensitivity;
    this.pitch = MathUtils.clamp(this.pitch - look.y * this.sensitivity, -1.25, 0.75);
    this.distance = MathUtils.clamp(this.distance + look.zoom * 0.5, 2, 9);

    if (this.portrait) {
      // Wide screens put the character left of the cards, upright ones above them.
      const wide = this.camera.aspect > 1, distance = wide ? 2.75 : 3.3, side = wide ? 0.32 * Math.min(1.78, this.camera.aspect) : 0.05;
      this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.camera.position.set(target.x, target.y + (wide ? 1.2 : 1.02), target.z).addScaledVector(this.forward, -distance);
      this.camera.position.x += Math.cos(this.yaw) * side;
      this.camera.position.z -= Math.sin(this.yaw) * side;
      this.camera.rotation.set(0, this.yaw, 0, 'YXZ');
      this.camera.fov = 30;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      this.started = false;
      return;
    }
    // Upright screens see little to the sides, so the view widens and the character moves to the middle.
    const upright = this.camera.aspect < 1, side = 0.45 * (upright ? 0.25 : 1) * (this.current / 4.8);
    const goal = this.back.set(target.x, target.y + 1.62, target.z);
    if (!this.started) { this.focus.copy(goal); this.started = true; }
    this.focus.x = goal.x; this.focus.z = goal.z;
    // Height lags a little to absorb steps.
    this.focus.y += (goal.y - this.focus.y) * (1 - Math.exp(-dt * 14));

    const cp = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this.back.copy(this.forward).negate();
    const free = Math.max(0.5, this.world.clearance(this.focus, this.back, this.distance + 0.25) - 0.25);
    this.current = free < this.current ? free : this.current + (free - this.current) * (1 - Math.exp(-dt * 5));
    this.camera.position.copy(this.focus).addScaledVector(this.back, this.current);
    this.camera.position.x += Math.cos(this.yaw) * side;
    this.camera.position.z -= Math.sin(this.yaw) * side;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    const fov = (upright ? 64 : 52) + MathUtils.smoothstep(speed, 3, 6) * 6;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 4));
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }
}
