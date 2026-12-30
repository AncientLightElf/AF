export type Cue = 'chop' | 'wood' | 'stone' | 'metal' | 'dig' | 'pick' | 'fall' | 'crumble' | 'swing' | 'hurt' | 'craft' | 'smelt' | 'build' | 'break' | 'eat' | 'level' | 'door' | 'splash' | 'reel' | 'growl' | 'deny' | 'whoosh' | 'open';
type Tone = { from: number; to?: number; time: number; gain: number; wave?: OscillatorType; delay?: number };
type Hiss = { band: number; q?: number; time: number; gain: number; delay?: number; to?: number };

/** Short sounds of work, made in code: a burst of filtered noise for matter, a few tones for body. */
const CUES: Record<Cue, { hiss?: Hiss[]; tone?: Tone[] }> = {
  chop: { hiss: [{ band: 1500, q: 1.2, time: 0.07, gain: 0.5 }, { band: 420, q: 2, time: 0.13, gain: 0.7 }], tone: [{ from: 190, to: 95, time: 0.11, gain: 0.45, wave: 'triangle' }] },
  wood: { hiss: [{ band: 700, q: 1.5, time: 0.09, gain: 0.5 }], tone: [{ from: 240, to: 140, time: 0.09, gain: 0.35, wave: 'triangle' }] },
  stone: { hiss: [{ band: 3600, q: 1, time: 0.05, gain: 0.35 }, { band: 900, q: 1.4, time: 0.12, gain: 0.5 }], tone: [{ from: 1250, to: 1100, time: 0.09, gain: 0.08 }] },
  metal: { hiss: [{ band: 5200, q: 2, time: 0.05, gain: 0.3 }], tone: [{ from: 1870, time: 0.38, gain: 0.1 }, { from: 2790, time: 0.26, gain: 0.06 }, { from: 720, time: 0.16, gain: 0.12, wave: 'triangle' }] },
  dig: { hiss: [{ band: 480, q: 0.8, time: 0.2, gain: 0.6, to: 260 }] },
  pick: { hiss: [{ band: 2300, q: 0.8, time: 0.08, gain: 0.18 }], tone: [{ from: 660, to: 880, time: 0.08, gain: 0.1 }] },
  fall: { hiss: [{ band: 900, q: 0.6, time: 1.3, gain: 0.32, to: 300 }, { band: 180, q: 0.9, time: 0.6, gain: 1, delay: 1.25 }], tone: [{ from: 70, to: 38, time: 0.4, gain: 0.7, delay: 1.25 }, { from: 310, to: 170, time: 0.5, gain: 0.05, wave: 'sawtooth' }] },
  crumble: { hiss: [{ band: 1200, q: 0.7, time: 0.4, gain: 0.55, to: 400 }, { band: 260, q: 1, time: 0.5, gain: 0.8, delay: 0.05 }], tone: [{ from: 95, to: 45, time: 0.25, gain: 0.5 }] },
  swing: { hiss: [{ band: 900, q: 1.6, time: 0.16, gain: 0.16, to: 2200 }] },
  hurt: { hiss: [{ band: 300, q: 1, time: 0.16, gain: 0.6 }], tone: [{ from: 160, to: 70, time: 0.16, gain: 0.45 }] },
  craft: { hiss: [{ band: 1300, q: 1.4, time: 0.07, gain: 0.4 }, { band: 1300, q: 1.4, time: 0.07, gain: 0.4, delay: 0.16 }], tone: [{ from: 523, time: 0.24, gain: 0.1, delay: 0.3 }, { from: 784, time: 0.34, gain: 0.1, delay: 0.38 }] },
  smelt: { hiss: [{ band: 600, q: 0.6, time: 0.6, gain: 0.3 }], tone: [{ from: 392, time: 0.3, gain: 0.08, delay: 0.1 }, { from: 587, time: 0.4, gain: 0.08, delay: 0.2 }] },
  build: { hiss: [{ band: 520, q: 1.6, time: 0.12, gain: 0.8 }], tone: [{ from: 150, to: 80, time: 0.16, gain: 0.5, wave: 'triangle' }] },
  break: { hiss: [{ band: 2500, q: 0.8, time: 0.22, gain: 0.5, to: 700 }], tone: [{ from: 480, to: 120, time: 0.25, gain: 0.16, wave: 'square' }] },
  eat: { hiss: [{ band: 1700, q: 1.4, time: 0.06, gain: 0.3 }, { band: 1500, q: 1.4, time: 0.06, gain: 0.3, delay: 0.14 }, { band: 1300, q: 1.4, time: 0.07, gain: 0.25, delay: 0.28 }] },
  level: { tone: [523, 659, 784, 1047, 1319].map((from, i) => ({ from, time: 0.9 - i * 0.08, gain: 0.1, delay: i * 0.1 })) },
  door: { hiss: [{ band: 380, q: 3, time: 0.3, gain: 0.35 }], tone: [{ from: 210, to: 260, time: 0.26, gain: 0.05, wave: 'sawtooth' }] },
  splash: { hiss: [{ band: 1100, q: 0.6, time: 0.45, gain: 0.5, to: 380 }] },
  reel: { hiss: [{ band: 3000, q: 4, time: 0.025, gain: 0.2 }] },
  growl: { hiss: [{ band: 240, q: 2.2, time: 0.6, gain: 0.7 }], tone: [{ from: 92, to: 62, time: 0.6, gain: 0.35, wave: 'sawtooth' }] },
  deny: { tone: [{ from: 220, time: 0.09, gain: 0.12, wave: 'triangle' }, { from: 175, time: 0.14, gain: 0.12, wave: 'triangle', delay: 0.09 }] },
  whoosh: { hiss: [{ band: 420, q: 0.8, time: 0.7, gain: 0.45, to: 1500 }] },
  open: { hiss: [{ band: 1500, q: 0.8, time: 0.09, gain: 0.14 }] },
};

export class Sound {
  private ctx?: AudioContext;
  private noise?: AudioBuffer;
  private out?: GainNode;
  constructor(private on: () => boolean) {}

  /** `far` in metres softens it. */
  play(cue: Cue, far = 0, pitch = 0.94 + Math.random() * 0.12): void {
    if (!this.on() || far > 45) return;
    try { this.ready(); } catch { return; }
    const ctx = this.ctx!, now = ctx.currentTime + 0.005, level = 1 / (1 + far * 0.12);
    if (ctx.state === 'suspended') void ctx.resume();
    const envelope = (gain: number, start: number, time: number) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(gain * level, start + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, start + time); g.connect(this.out!); return g; };
    for (const { band, q = 1, time, gain, delay = 0, to } of CUES[cue].hiss ?? []) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), start = now + delay;
      source.buffer = this.noise!; filter.type = 'bandpass'; filter.Q.value = q; filter.frequency.setValueAtTime(band * pitch, start);
      if (to) filter.frequency.exponentialRampToValueAtTime(to * pitch, start + time);
      source.connect(filter).connect(envelope(gain, start, time)); source.start(start, Math.random()); source.stop(start + time + 0.02);
    }
    for (const { from, to, time, gain, wave = 'sine', delay = 0 } of CUES[cue].tone ?? []) {
      const osc = ctx.createOscillator(), start = now + delay;
      osc.type = wave; osc.frequency.setValueAtTime(from * pitch, start);
      if (to) osc.frequency.exponentialRampToValueAtTime(to * pitch, start + time);
      osc.connect(envelope(gain, start, time)); osc.start(start); osc.stop(start + time + 0.02);
    }
  }
  private ready(): void {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain(); this.out.gain.value = 0.5; this.out.connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
}
