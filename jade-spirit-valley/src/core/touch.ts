import type { Action, Input } from './input.ts';

const REACH = 56, DEAD = 0.14, LOOK_GAIN = 2.1, PINCH_STEP = 42;

/** Phone controls: a stick that appears under the left thumb, drag to look, pinch to zoom, and buttons under the right thumb. */
export class TouchControls {
  private stick?: { id: number; x: number; y: number };
  private fingers = new Map<number, { x: number; y: number }>();
  private spread = 0;

  constructor(private root: HTMLElement, canvas: HTMLCanvasElement, private input: Input, onPause: () => void) {
    const zone = root.querySelector<HTMLElement>('#stick-zone')!, base = root.querySelector<HTMLElement>('#stick')!, knob = base.querySelector<HTMLElement>('i')!;
    const show = () => document.body.classList.add('touch');
    if (matchMedia('(pointer: coarse)').matches) show();
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') show(); }, { capture: true });

    const steer = (e: PointerEvent) => {
      if (this.stick?.id !== e.pointerId) return;
      let x = (e.clientX - this.stick.x) / REACH, y = (this.stick.y - e.clientY) / REACH;
      const length = Math.hypot(x, y), sprint = length > 1.25;
      if (length > 1) { x /= length; y /= length; }
      knob.style.transform = `translate(${x * REACH}px, ${-y * REACH}px)`;
      base.classList.toggle('sprint', sprint);
      if (length < DEAD) input.steer(0, 0, false);
      else input.steer(x, y, sprint);
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.stick) return;
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      zone.setPointerCapture(e.pointerId);
      base.style.left = `${e.clientX}px`; base.style.top = `${e.clientY}px`; base.style.bottom = 'auto';
      base.classList.add('held');
    });
    zone.addEventListener('pointermove', steer);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(type, (e) => { if (e.pointerId === this.stick?.id) this.drop(); });

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.spread = this.gap();
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = this.fingers.get(e.pointerId);
      if (!last) return;
      if (this.fingers.size === 1) input.turn((e.clientX - last.x) * LOOK_GAIN, (e.clientY - last.y) * LOOK_GAIN);
      last.x = e.clientX; last.y = e.clientY;
      if (this.fingers.size > 1) { const now = this.gap(); input.zoom((this.spread - now) / PINCH_STEP); this.spread = now; }
    });
    for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { this.fingers.delete(e.pointerId); this.spread = this.gap(); });

    for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
      const action = button.dataset.action as Action;
      button.addEventListener('pointerdown', (e) => { e.preventDefault(); input.press(action); });
      // Screen readers and keyboards click without a pointer.
      button.addEventListener('click', (e) => { if (e.detail === 0) input.press(action); });
    }
    root.querySelector('#pause')!.addEventListener('click', onPause);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get active(): boolean { return document.body.classList.contains('touch'); }

  set shown(value: boolean) {
    this.root.hidden = !value;
    if (!value) { this.drop(); this.fingers.clear(); }
  }

  private drop(): void {
    this.stick = undefined;
    const base = this.root.querySelector<HTMLElement>('#stick')!;
    base.removeAttribute('style');
    base.className = '';
    base.querySelector<HTMLElement>('i')!.style.transform = '';
    this.input.steer(0, 0, false);
  }

  private gap(): number {
    const [a, b] = this.fingers.values();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
}
