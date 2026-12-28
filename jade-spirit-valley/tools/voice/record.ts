/** Records the character's lines with a VOICEVOX engine on port 50021 (voice: WhiteCUL, joyful). Credit VOICEVOX:WhiteCUL wherever they are used. */
import { execFileSync } from 'node:child_process';

const ENGINE = 'http://127.0.0.1:50021', OUT = new URL('../../src/ui/voice/', import.meta.url).pathname, JOYFUL = 24, SAD = 25;
const lines: { file: string; say: string; style?: number; speed?: number; pitch?: number; lift?: number }[] = [
  { file: 'laugh1', say: 'えへへっ、くすぐったいよぉ！', lift: 1.5 },
  { file: 'laugh2', say: 'うふふっ、たのしいねっ！', lift: 1.4 },
  { file: 'laugh3', say: 'もうっ、からかわないでよぉ！', lift: 1.5 },
  { file: 'shy1', say: 'きゃっ、はずかしいよぉ…', style: SAD, speed: 1.05, pitch: 0.06, lift: 1.45 },
  { file: 'shy2', say: 'そ、そんなにみないでぇ…', style: SAD, speed: 1.02, pitch: 0.06, lift: 1.4 },
  { file: 'shy3', say: 'あのね…、ありがとっ。', speed: 0.98, lift: 1.3 },
  { file: 'leave1', say: 'さあ、いっしょにいこっ！', lift: 1.5 },
];
const post = async (path: string, body?: string) => {
  const response = await fetch(ENGINE + path, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response;
};
for (const { file, say, style = JOYFUL, speed = 1.08, pitch = 0.05, lift = 1.3 } of lines) {
  const query = await (await post(`/audio_query?speaker=${style}&text=${encodeURIComponent(say)}`)).json() as Record<string, unknown>;
  Object.assign(query, { speedScale: speed, pitchScale: pitch, intonationScale: lift, prePhonemeLength: 0.03, postPhonemeLength: 0.12, outputSamplingRate: 44100 });
  const wave = Buffer.from(await (await post(`/synthesis?speaker=${style}`, JSON.stringify(query))).arrayBuffer());
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', 'pipe:0', '-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '44100', '-ac', '1', '-b:a', '96k', `${OUT}${file}.mp3`], { input: wave });
  console.log(file, String(query.kana));
}
