export const ACTIONS = ['jump', 'slash', 'cast', 'dance', 'laugh', 'smile', 'lounge'] as const;
export type Action = (typeof ACTIONS)[number];

/** Device-independent intent, so keyboard, touch or gamepad sources can drive the same player code. */
export interface InputSource {
  /** Strafe (x) and forward (y), length <= 1. */
  readonly move: { x: number; y: number };
  readonly sprint: boolean;
  /** True once for every press. */
  consume(action: Action): boolean;
  consumeLook(): { x: number; y: number; zoom: number };
}

const KEYS: Record<string, Action> = { Space: 'jump', KeyJ: 'slash', KeyF: 'cast', KeyG: 'dance', KeyH: 'laugh', KeyV: 'smile', KeyR: 'lounge' };

/** Keyboard and mouse, plus whatever a touch layer feeds in through `press`, `steer`, `turn` and `zoom`. */
export class Input implements InputSource {
  readonly move = { x: 0, y: 0 };
  private keys = new Set<string>();
  private look = { x: 0, y: 0, zoom: 0 };
  private pressed = new Set<Action>();
  private stick = { x: 0, y: 0, sprint: false };
  private dragging = false;
  enabled = false;

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (KEYS[e.code] && !e.repeat) this.press(KEYS[e.code]);
      this.keys.add(e.code);
      this.updateMove();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.updateMove(); });
    addEventListener('blur', () => this.release());
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && (this.locked || this.dragging)) this.turn(e.movementX, e.movementY);
    });
    // Dragging still works where pointer lock is unavailable.
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.dragging = true;
      if (!this.enabled) return;
      if (!this.locked) this.lock();
      else if (e.button === 0) this.press('slash');
      else if (e.button === 2) this.press('cast');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('pointerup', () => { this.dragging = false; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.sign(e.deltaY)); }, { passive: false });
  }

  get locked() { return document.pointerLockElement === this.canvas; }
  get sprint() { return this.stick.sprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }

  lock(): void {
    // Rejects when the user leaves the lock right away; drag-look covers that case.
    void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => undefined);
  }

  release(): void { this.keys.clear(); this.pressed.clear(); this.steer(0, 0, false); }

  press(action: Action): void { if (this.enabled) this.pressed.add(action); }
  steer(x: number, y: number, sprint: boolean): void { this.stick = { x, y, sprint }; this.updateMove(); }
  turn(x: number, y: number): void { if (this.enabled) { this.look.x += x; this.look.y += y; } }
  zoom(steps: number): void { if (this.enabled) this.look.zoom += steps; }

  consume(action: Action): boolean { return this.pressed.delete(action); }
  consumeLook() { const l = this.look; this.look = { x: 0, y: 0, zoom: 0 }; return l; }

  private updateMove(): void {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.stick.x, y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + this.stick.y;
    const l = Math.max(1, Math.hypot(x, y));
    this.move.x = x / l; this.move.y = y / l;
  }
}
