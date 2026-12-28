import type { Settings } from './settings.ts';

const STEPS = [1, 0.88, 0.77, 0.68, 0.6], SOFTEST_AT_60 = 2, WINDOW = 0.8, HITCH = 0.6;

/**
 * Keeps motion even on slow devices: frames are released on a fixed beat, and when they arrive late the resolution
 * drops step by step. `auto` gives up 60 for a steady 30 early, because a sharp picture matters more than the last frames.
 */
export class Pacer {
  /** Current resolution factor. */
  scale = 1;
  /** Frames per second over the last window. */
  rate = 0;
  private level = 0;
  private limit = 0;
  private due = 0;
  private last = 0;
  private total = 0;
  private count = 0;
  private calm = 0;
  /** Calm windows to wait before trying a sharper step; doubles after each failed try. */
  private patience = 4;
  private raised = false;

  constructor(private settings: Settings, private onScale: () => void) { this.reset(); }

  reset(): void {
    this.limit = this.settings.fps === 'auto' ? 60 : this.settings.fps;
    this.due = this.total = this.count = this.calm = 0;
    this.patience = 4;
    this.raised = false;
    this.setLevel(0);
  }

  /** Seconds since the last released frame, or 0 when this one should be skipped. */
  tick(now: number): number {
    const beat = this.limit ? 1000 / this.limit : 0;
    // Displays tick slightly unevenly, so a frame may run a little early.
    if (beat && now < this.due - beat * 0.2) return 0;
    // Keeps the beat through small delays and starts a new one after a long gap.
    this.due = now - this.due > beat ? now + beat : this.due + beat;
    const dt = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    if (dt < HITCH) this.measure(dt);
    return Math.min(Math.max(dt, 1e-4), 0.1);
  }

  private measure(dt: number): void {
    this.total += dt;
    this.count++;
    if (this.total < WINDOW) return;
    const mean = this.total / this.count, goal = 1 / (this.limit || 60);
    this.rate = 1 / mean;
    this.total = this.count = 0;
    if (!this.settings.adaptive) return;
    if (mean > goal * 1.15) {
      this.calm = 0;
      if (this.raised) this.patience = Math.min(this.patience * 2, 64);
      this.raised = false;
      const flexible = this.settings.fps === 'auto' && this.limit === 60, most = flexible ? SOFTEST_AT_60 : STEPS.length - 1;
      if (this.level < most) this.setLevel(Math.min(this.level + (mean > goal * 1.6 ? 2 : 1), most));
      else if (flexible) { this.limit = 30; this.due = 0; this.setLevel(0); }
    } else if (++this.calm >= this.patience && this.level > 0) {
      this.calm = 0;
      this.raised = true;
      this.setLevel(this.level - 1);
    }
  }

  private setLevel(level: number): void {
    this.level = level;
    if (this.scale === STEPS[level]) return;
    this.scale = STEPS[level];
    this.onScale();
  }
}
