/** Device-independent intent, so touch or gamepad sources can drive the same player code. */
export interface InputSource {
  /** Strafe (x) and forward (y), length <= 1. */
  readonly move: { x: number; y: number };
  readonly sprint: boolean;
  consumeJump(): boolean;
  consumeCast(): boolean;
  consumeLook(): { x: number; y: number; zoom: number };
}

export class DesktopInput implements InputSource {
  readonly move = { x: 0, y: 0 };
  private keys = new Set<string>();
  private look = { x: 0, y: 0, zoom: 0 };
  private jump = false;
  private cast = false;
  private dragging = false;
  enabled = false;

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.jump = true;
      if (e.code === 'KeyF' && !e.repeat) this.cast = true;
      this.keys.add(e.code);
      this.updateMove();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.updateMove(); });
    addEventListener('blur', () => this.release());
    addEventListener('mousemove', (e) => {
      if (!this.enabled || !(this.locked || this.dragging)) return;
      this.look.x += e.movementX;
      this.look.y += e.movementY;
    });
    // Dragging still works where pointer lock is unavailable.
    canvas.addEventListener('mousedown', (e) => {
      this.dragging = true;
      if (!this.enabled) return;
      if (!this.locked) this.lock();
      else if (e.button === 0) this.cast = true;
    });
    addEventListener('mouseup', () => { this.dragging = false; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.look.zoom += Math.sign(e.deltaY); }, { passive: false });
  }

  get locked() { return document.pointerLockElement === this.canvas; }
  get sprint() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }

  lock(): void {
    // Rejects when the user leaves the lock right away; drag-look covers that case.
    void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => undefined);
  }

  release(): void { this.keys.clear(); this.jump = this.cast = false; this.updateMove(); }

  consumeJump(): boolean { const j = this.jump; this.jump = false; return j; }

  consumeCast(): boolean { const c = this.cast; this.cast = false; return c; }

  consumeLook() { const l = this.look; this.look = { x: 0, y: 0, zoom: 0 }; return l; }

  private updateMove(): void {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    const l = Math.hypot(x, y) || 1;
    this.move.x = x / l; this.move.y = y / l;
  }
}
