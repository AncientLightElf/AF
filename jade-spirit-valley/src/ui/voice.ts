import type { Settings } from '../core/settings.ts';

export interface Line { file: string; text: string }

const CLIPS = import.meta.glob<string>('./voice/*.mp3', { eager: true, query: '?url', import: 'default' });

/** Short Japanese lines with their Indonesian captions. `tools/voice` lists what is spoken. */
export const LINES: Record<'laugh' | 'shy' | 'leave', Line[]> = {
  laugh: [{ file: 'laugh1', text: 'Ehehe, geli tahu!' }, { file: 'laugh2', text: 'Ufufu, seru ya!' }, { file: 'laugh3', text: 'Ih, jangan godain aku dong!' }],
  shy: [{ file: 'shy1', text: 'Kyaa, aku jadi malu…' }, { file: 'shy2', text: 'Ja-jangan dilihat terus…' }, { file: 'shy3', text: 'Emm… makasih, ya.' }],
  leave: [{ file: 'leave1', text: 'Ayo, kita berangkat!' }],
};

/** Plays one line at a time. Browsers allow it because every line answers a tap. */
export class Voice {
  private audio = new Audio();
  private last = '';

  constructor(private settings: Settings) { this.audio.preload = 'auto'; }

  say(mood: keyof typeof LINES): Line {
    const lines = LINES[mood], fresh = lines.filter((line) => line.file !== this.last), line = (fresh.length ? fresh : lines)[Math.floor(Math.random() * (fresh.length || lines.length))];
    this.last = line.file;
    const url = CLIPS[`./voice/${line.file}.mp3`];
    if (this.settings.voice && url) {
      this.audio.src = url;
      // Blocked or missing sound leaves the caption to speak for her.
      void this.audio.play().catch(() => undefined);
    }
    return line;
  }

  hush(): void { this.audio.pause(); }
}
