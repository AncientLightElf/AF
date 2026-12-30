import { MathUtils } from 'three';
import type { ThirdPersonCamera } from '../player/camera.ts';
import type { Player } from '../player/player.ts';

const DRAG = 8, TURN = 0.011, TILT = 0.004;

/** Main screen: dragging turns the character all the way round, a pinch or the wheel moves closer, a tap greets her. */
export class Turntable {
  private pointers = new Map<number, { x: number; y: number }>();
  private travel = 0;
  private speed = 0;
  private gap = 0;

  constructor(canvas: HTMLCanvasElement, private player: Player, private rig: ThirdPersonCamera) {
    canvas.addEventListener('pointerdown', (e) => {
      if (!rig.portrait) return;
      if (!this.pointers.size) this.travel = 0;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.speed = this.gap = 0;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = this.pointers.get(e.pointerId);
      if (!last || !rig.portrait) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      last.x = e.clientX;
      last.y = e.clientY;
      this.travel += Math.hypot(dx, dy);
      if (this.pointers.size > 1) {
        const [a, b] = this.pointers.values(), gap = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.gap) this.zoom((this.gap - gap) * 0.0035);
        this.gap = gap;
      } else if (this.travel > DRAG) {
        this.speed = MathUtils.lerp(this.speed, dx * TURN * 60, 0.4);
        this.turn(dx * TURN, dy * TILT);
      }
    });
    const end = (e: PointerEvent) => { this.pointers.delete(e.pointerId); this.gap = 0; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    // Without this the browser takes a flick for a scroll, and swallows the next tap to stop it.
    canvas.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('wheel', (e) => { if (rig.portrait) this.zoom(Math.sign(e.deltaY) * 0.05); }, { passive: true });
    canvas.addEventListener('keydown', (e) => {
      const turn = { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.code];
      if (rig.portrait && turn) this.turn(turn, 0);
    });
  }

  /** Faces the hero forward at this distance. */
  reset(reach: number): void {
    this.player.spin = this.rig.tilt = this.speed = 0;
    this.rig.reach = reach;
  }

  /** False after a drag, so letting go does not count as a tap. */
  get tapped(): boolean { return this.travel <= DRAG; }

  /** Lets a flick run out, and faces her forward again when the main screen returns. */
  update(dt: number): void {
    this.rig.room = 0.75 * (1 - Math.cos(this.player.spin));
    if (!this.rig.portrait) { this.player.spin = this.rig.tilt = this.speed = 0; this.pointers.clear(); return; }
    if (this.pointers.size) { this.speed *= Math.exp(-dt * 6); return; }
    this.turn(this.speed * dt, 0);
    this.speed *= Math.exp(-dt * 3);
  }

  private turn(x: number, y: number): void {
    this.player.spin = (this.player.spin + x) % (Math.PI * 2);
    this.rig.tilt = MathUtils.clamp(this.rig.tilt - y, -0.45, 0.3);
  }

  private zoom(step: number): void { this.rig.reach = MathUtils.clamp(this.rig.reach + step, 0, 1); }
}
