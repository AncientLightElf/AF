export const ACTIONS = [
  'jump', 'slash', 'cast', 'use', 'dance', 'laugh', 'smile', 'lounge', 'sit', 'descend', 'fly', 'mount', 'bag', 'craft', 'build', 'map', 'rotate', 'swap',
  'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7', 'slot8', 'slot9',
] as const;
export type Action = (typeof ACTIONS)[number];

/** Device-independent intent, so keyboard, touch or gamepad sources can drive the same player code. */
export interface InputSource {
  /** Strafe (x) and forward (y), length <= 1. */
  readonly move: { x: number; y: number };
  readonly sprint: boolean;
  readonly walk: boolean;
  /** True once for every press. */
  consume(action: Action): boolean;
  /** True while the key or button stays down. */
  holds(action: Action): boolean;
  consumeLook(): { x: number; y: number; zoom: number };
}

const KEYS: Record<string, Action> = {
  Space: 'jump', KeyJ: 'slash', KeyQ: 'cast', KeyE: 'use', KeyG: 'dance', KeyL: 'laugh', KeyV: 'smile', KeyN: 'lounge', KeyX: 'sit', ControlLeft: 'descend', KeyF: 'fly', KeyH: 'mount',
  KeyI: 'bag', Tab: 'bag', KeyC: 'craft', KeyB: 'build', KeyM: 'map', KeyR: 'rotate', KeyT: 'swap',
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`Digit${i + 1}`, `slot${i + 1}` as Action])),
};

/** Keyboard and mouse, plus whatever a touch layer feeds in through `press`, `hold`, `steer`, `turn` and `zoom`. */
export class Input implements InputSource {
  readonly move = { x: 0, y: 0 };
  private keys = new Set<string>();
  private look = { x: 0, y: 0, zoom: 0 };
  private pressed = new Set<Action>();
  private held = new Map<Action, number>();
  private stick = { x: 0, y: 0, sprint: false };
  private dragging = false;
  private toggled = false;
  enabled = false;

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || (e.target as HTMLElement).closest?.('input, select, dialog')) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (KEYS[e.code] && !e.repeat) { this.press(KEYS[e.code]); this.hold(KEYS[e.code], true); }
      if (e.code === 'CapsLock' && !e.repeat) this.toggled = !this.toggled;
      this.keys.add(e.code);
      this.updateMove();
    });
    addEventListener('keyup', (e) => {
      if (KEYS[e.code] && this.keys.has(e.code)) this.hold(KEYS[e.code], false);
      this.keys.delete(e.code);
      this.updateMove();
    });
    addEventListener('blur', () => this.release());
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && (this.locked || this.dragging)) this.turn(e.movementX, e.movementY);
    });
    // Dragging still works where pointer lock is unavailable.
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.dragging = true;
      if (!this.enabled) return;
      if (!this.locked) { this.lock(); return; }
      const action = e.button === 0 ? 'slash' : e.button === 2 ? 'cast' : null;
      if (action) { this.press(action); this.hold(action, true); }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.dragging = false;
      this.held.delete('slash'); this.held.delete('cast');
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.sign(e.deltaY)); }, { passive: false });
  }

  get locked() { return document.pointerLockElement === this.canvas; }
  get sprint() { return this.stick.sprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }
  /** Strolling: Caps Lock on a keyboard, a light push on the stick. */
  get walk() { return this.toggled || (!!(this.stick.x || this.stick.y) && Math.hypot(this.stick.x, this.stick.y) < 0.6); }

  lock(): void {
    // Rejects when the user leaves the lock right away; drag-look covers that case.
    void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => undefined);
  }

  release(): void { this.keys.clear(); this.pressed.clear(); this.held.clear(); this.steer(0, 0, false); }

  press(action: Action): void { if (this.enabled) this.pressed.add(action); }
  hold(action: Action, down: boolean): void { if (down && this.enabled) this.held.set(action, 1); else this.held.delete(action); }
  steer(x: number, y: number, sprint: boolean): void { this.stick = { x, y, sprint }; this.updateMove(); }
  turn(x: number, y: number): void { if (this.enabled) { this.look.x += x; this.look.y += y; } }
  zoom(steps: number): void { if (this.enabled) this.look.zoom += steps; }

  consume(action: Action): boolean { return this.pressed.delete(action); }
  holds(action: Action): boolean { return this.held.has(action); }
  consumeLook() { const l = this.look; this.look = { x: 0, y: 0, zoom: 0 }; return l; }

  private updateMove(): void {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.stick.x, y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + this.stick.y;
    const l = Math.max(1, Math.hypot(x, y));
    this.move.x = x / l; this.move.y = y / l;
  }
}
