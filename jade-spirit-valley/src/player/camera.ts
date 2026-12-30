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
  /** Close-up framing for the main screen. */
  portrait = false;
  /** Main screen: height of the view around the hero, and distance from the face (0) to the whole figure (1). */
  tilt = 0;
  reach = 0.36;
  /** Steps back, in metres, to leave room for tails when the hero faces away. */
  room = 0;
  /** Height of the hero's eyes and top, in metres. */
  subject = { face: 1.56, tall: 1.8 };
  /** Extra distance and height while riding or flying. */
  widen = 0;
  /** Kicks on impacts; fades by itself. */
  shake = 0;

  constructor(private camera: PerspectiveCamera, private world: CollisionWorld, private sensitivity = 0.0022) {}

  /** Starts afresh at a new place instead of gliding there. */
  cut(): void { this.started = false; }

  update(dt: number, input: InputSource, target: Vector3, speed: number): void {
    const look = input.consumeLook();
    this.yaw -= look.x * this.sensitivity;
    this.pitch = MathUtils.clamp(this.pitch - look.y * this.sensitivity, -1.25, 0.75);
    this.distance = MathUtils.clamp(this.distance + look.zoom * 0.5, 2, 9);

    if (this.portrait) {
      // From a close look at the face to the whole figure.
      const { face, tall } = this.subject, size = Math.max(1, tall / 1.8);
      const distance = MathUtils.lerp(1, 4.6 * size, this.reach) + this.room, height = MathUtils.lerp(face, tall * 0.53, MathUtils.smoothstep(this.reach, 0, 0.95)), cos = Math.cos(this.tilt);
      this.forward.set(-Math.sin(this.yaw) * cos, Math.sin(this.tilt), -Math.cos(this.yaw) * cos);
      this.camera.position.set(target.x, target.y + height, target.z).addScaledVector(this.forward, -distance);
      this.camera.rotation.set(this.tilt, this.yaw, 0, 'YXZ');
      this.camera.fov = 30;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      this.started = false;
      return;
    }
    // Upright screens see little to the sides, so the view widens and the character moves to the middle.
    const upright = this.camera.aspect < 1, side = 0.45 * (upright ? 0.25 : 1) * (this.current / 4.8);
    const goal = this.back.set(target.x, target.y + 1.62 + this.widen * 0.25, target.z);
    if (!this.started) { this.focus.copy(goal); this.started = true; }
    this.focus.x = goal.x; this.focus.z = goal.z;
    // Height lags a little to absorb steps.
    this.focus.y += (goal.y - this.focus.y) * (1 - Math.exp(-dt * 14));

    const cp = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this.back.copy(this.forward).negate();
    const free = Math.max(0.5, this.world.clearance(this.focus, this.back, this.distance + this.widen + 0.25) - 0.25);
    this.current = free < this.current ? free : this.current + (free - this.current) * (1 - Math.exp(-dt * 5));
    this.camera.position.copy(this.focus).addScaledVector(this.back, this.current);
    this.camera.position.x += Math.cos(this.yaw) * side;
    this.camera.position.z -= Math.sin(this.yaw) * side;
    this.shake *= Math.exp(-dt * 9);
    if (this.shake > 0.002) this.camera.position.y += (Math.random() - 0.5) * this.shake;
    // Never below the surface of the ground or the water.
    this.camera.position.y = Math.max(this.camera.position.y, 0.15, this.world.ground.height(this.camera.position.x, this.camera.position.z) + 0.2);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    const fov = (upright ? 64 : 52) + MathUtils.smoothstep(speed, 4.5, 14) * 9;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 4));
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }
}
