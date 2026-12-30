import type { Settings } from '../core/settings.ts';
import type { HeroId } from '../shared/roster.ts';
import { HERO_LINES, type HeroLine } from './voice/heroes/lines.ts';

export interface Line { file: string; text: string }

const CLIPS = import.meta.glob<string>(['./voice/*.mp3', './voice/heroes/*.mp3'], { eager: true, query: '?url', import: 'default' });

/** Short Japanese lines with their Indonesian captions. `tools/voice` lists what is spoken. */
export const LINES: Record<'laugh' | 'shy' | 'leave', Line[]> = {
  laugh: [{ file: 'laugh1', text: 'Ehehe, geli tahu!' }, { file: 'laugh2', text: 'Ufufu, seru ya!' }, { file: 'laugh3', text: 'Ih, jangan godain aku dong!' }],
  shy: [{ file: 'shy1', text: 'Kyaa, aku jadi malu…' }, { file: 'shy2', text: 'Ja-jangan dilihat terus…' }, { file: 'shy3', text: 'Emm… makasih, ya.' }],
  leave: [{ file: 'leave1', text: 'Ayo, kita berangkat!' }],
};

export type Moment = 'greet0' | 'greet1' | 'chosen' | 'leave' | 'level' | 'find' | 'hurt' | 'rest' | 'fly';
const MOODS: Record<Moment, keyof typeof LINES> = { greet0: 'laugh', greet1: 'shy', chosen: 'shy', leave: 'leave', level: 'laugh', find: 'laugh', hurt: 'shy', rest: 'shy', fly: 'laugh' };
const SPOKEN: Record<Moment, HeroLine> = { greet0: 'win', greet1: 'dodge', chosen: 'select', leave: 'select', level: 'level', find: 'mine', hurt: 'low', rest: 'rest', fly: 'fly' };

/** Plays one line at a time. Browsers allow it because every line answers a tap. */
export class Voice {
  private audio = new Audio();
  private last = '';

  constructor(private settings: Settings) { this.audio.preload = 'auto'; }

  /** The fox speaks by mood; the others have one line for each occasion. */
  say(hero: HeroId, moment: Moment): Line | null {
    const own = HERO_LINES[hero]?.[SPOKEN[moment]], lines = hero === 'fox' ? LINES[MOODS[moment]] : own ? [{ file: `heroes/${hero}_${SPOKEN[moment]}`, text: own }] : [];
    if (!lines.length) return null;
    const fresh = lines.filter((line) => line.file !== this.last), line = (fresh.length ? fresh : lines)[Math.floor(Math.random() * (fresh.length || lines.length))];
    this.last = line.file;
    const url = CLIPS[`./voice/${line.file}.mp3`];
    if (this.settings.voice && url) {
      this.audio.src = url;
      // Blocked or missing sound leaves the caption to speak for her.
      void this.audio.play().catch(() => undefined);
    }
    return line;
  }

  /** A short cry with a blow; the fox and quiet moods stay silent, and not every blow is shouted. */
  cry(hero: HeroId, blow: 'hit1' | 'hit2' | 'cast'): void {
    const url = CLIPS[`./voice/heroes/${hero}_${blow}.mp3`];
    if (!url || !this.settings.voice || !this.audio.paused || (blow !== 'cast' && Math.random() < 0.35)) return;
    this.audio.src = url;
    void this.audio.play().catch(() => undefined);
  }

  hush(): void { this.audio.pause(); }
}
