/**
 * Records the lines of every hero but the fox with a VOICEVOX engine on port 50021, and writes their captions.
 *   node tools/voice/heroes.ts [ids…]
 * Each voice needs its credit, listed in ASSETS.md.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

const ENGINE = 'http://127.0.0.1:50021', OUT = new URL('../../src/ui/voice/heroes/', import.meta.url).pathname, run = promisify(execFile);
/** `loud` styles take the lines that are shouted. */
interface Cast { style: number; loud?: number; soft?: number; speed?: number; pitch?: number; lift?: number; sound?: string; lines: Record<string, [say: string, caption: string]> }
const HALL = 'aecho=0.8:0.6:28|61:0.16|0.09', DEEP = 'bass=g=5:f=110,aecho=0.8:0.7:40|95:0.22|0.13';
const CAST: Record<string, Cast> = {
  swordsman: { style: 11, loud: 40, soft: 41, speed: 1.02, lift: 1.25, sound: HALL, lines: {
    select: ['…行くか。', '…Ayo.'], win: ['ふん。造作もない。', 'Hmph. Mudah saja.'], dodge: ['遅いッ！', 'Lambat!'], rest: ['ふう…静かだな。', 'Fuh… tenang sekali.'], mine: ['ほう、いい石だ。', 'Hoo, batu bagus.'],
    level: ['まだだ…まだ、上がある。', 'Belum… masih ada puncak di atas.'], low: ['くっ…かすり傷だ！', 'Kh… cuma luka gores!'], fly: ['剣よ、風に乗れッ！', 'Pedangku, tunggangi angin!'], hit1: ['せいッ！', ''], hit2: ['はああッ！', ''], cast: ['断つッ！', ''] } },
  maiden: { style: 8, speed: 1.1, pitch: 0.02, lift: 1.5, lines: {
    select: ['はいはーい！あたしの出番だねっ！', 'Hai haaai! Giliranku, kan!'], win: ['やったぁ！ど真ん中ぁ！', 'Yattaa! Tepat di tengah!'], dodge: ['ひゃっ！あっぶなーい！', 'Hyaa! Nyaris saja!'], rest: ['ふわぁ…ねむーい。', 'Huaa… ngantuk.'], mine: ['わぁ！きらっきら！', 'Waa! Kinclong!'],
    level: ['えっへん！強くなっちゃった！', 'Ehem! Aku tambah kuat!'], low: ['いったぁい！もう怒った！', 'Sakiiit! Aku marah nih!'], fly: ['うわぁ、たっかーい！', 'Uwaa, tinggi bangeeet!'], hit1: ['えいっ！', ''], hit2: ['とりゃあ！', ''], cast: ['当たれぇっ！', ''] } },
  fenwillow: { style: 70, soft: 69, speed: 1.08, lift: 1.4, lines: {
    select: ['よーし！いっちょ、やりますか！', 'Yosh! Mari kita mulai!'], win: ['へへーん、どんなもんだい！', 'Hehe, gimana? Hebat kan!'], dodge: ['おおっとぉ！', 'O-oops!'], rest: ['はぁ〜、いい天気だなぁ。', 'Haaa, cuacanya enak ya.'], mine: ['おっ、見っけ！', 'Oh, ketemu!'],
    level: ['きたきたきたぁ！', 'Datang, datang, datang!'], low: ['うぐっ…まだ、いける！', 'Ugh… aku masih bisa!'], fly: ['ひゃっほーう！', 'Yahooo!'], hit1: ['そりゃあ！', ''], hit2: ['もう一丁ッ！', ''], cast: ['くらえーっ！', ''] } },
  shirayume: { style: 109, speed: 0.93, pitch: -0.02, lift: 1.45, sound: HALL, lines: {
    select: ['あら…妾を、呼んだかえ？', 'Ara… kau memanggilku?'], win: ['ふふ…もう、おしまい？', 'Fufu… sudah selesai?'], dodge: ['ほほほ、残念。', 'Hohoho, sayang sekali.'], rest: ['ふう…月が、きれいじゃのう。', 'Fuh… bulannya indah.'], mine: ['おや、きれいな石じゃ。', 'Oya, batu yang cantik.'],
    level: ['思い出してきたわ…昔の力を。', 'Aku mulai ingat… kekuatan lamaku.'], low: ['おのれ…よくも、尾を！', 'Berani-beraninya… ekorku!'], fly: ['さあ、風よ。運んでおくれ。', 'Nah, angin. Bawa aku.'], hit1: ['しゃあっ！', ''], hit2: ['お退き！', ''], cast: ['燃えよ、狐火！', ''] } },
  exorcist: { style: 14, speed: 0.98, lift: 1.35, sound: HALL, lines: {
    select: ['ふふ。一曲、いかが？', 'Fufu. Mau berdansa satu lagu?'], win: ['はい、おしまい。お粗末さま。', 'Ya, selesai. Terima kasih.'], dodge: ['あら、足もとに、ご注意を。', 'Ara, awas kakimu.'], rest: ['少しだけ…休ませてね。', 'Sebentar saja… biar aku istirahat.'], mine: ['まあ…髪飾りに、ちょうどいい。', 'Wah… pas buat hiasan rambut.'],
    level: ['花は、咲くたびに、強くなるの。', 'Bunga makin kuat tiap kali mekar.'], low: ['っ…やってくれたわね。', 'Kh… berani juga ya kamu.'], fly: ['花びらみたい…ふふっ。', 'Seperti kelopak bunga… fufu.'], hit1: ['はっ！', ''], hit2: ['舞えっ！', ''], cast: ['祓い、清めよ！', ''] } },
  assassin: { style: 36, loud: 6, soft: 37, speed: 1.05, lift: 1.3, lines: {
    select: ['しっ…後ろよ。', 'Ssst… di belakangmu.'], win: ['ふん、つまんない。', 'Hmph, membosankan.'], dodge: ['はずれ。', 'Meleset.'], rest: ['見張ってて。…五分だけ。', 'Kamu jaga. …Lima menit saja.'], mine: ['これ、もーらった。', 'Ini jadi punyaku.'],
    level: ['ふーん…悪くないわね。', 'Hmm… lumayan juga.'], low: ['ちっ…油断した！', 'Cih… aku lengah!'], fly: ['な、何よ。楽しくなんか、ないわよ！', 'A-apa sih. Siapa bilang aku senang!'], hit1: ['そこっ！', ''], hit2: ['遅いわよ！', ''], cast: ['消えなさいっ！', ''] } },
  morvessa: { style: 65, speed: 0.94, lift: 1.5, sound: DEEP.replace('bass=g=5:f=110,', ''), lines: {
    select: ['おーっほっほ！跪きなさい！', 'Ohohoho! Berlututlah!'], win: ['あら、もう枯れたの？', 'Ara, sudah layu?'], dodge: ['うふふ、お馬鹿さん。', 'Ufufu, bodohnya.'], rest: ['静かね…墓場みたいに。', 'Sunyi… seperti kuburan.'], mine: ['んふふ…いい輝き。', 'Nfufu… kilaunya bagus.'],
    level: ['ああ…闇が、満ちていく！', 'Aah… kegelapan memenuhi diriku!'], low: ['この私に…傷を！？', 'Melukai… aku!?'], fly: ['ごらんなさい、下界がちっぽけだこと！', 'Lihat, dunia di bawah kecil sekali!'], hit1: ['ほら！', ''], hit2: ['おだまり！', ''], cast: ['呪われなさい！', ''] } },
  paladin: { style: 51, speed: 1, lift: 1.4, sound: HALL, lines: {
    select: ['我が盾は、お前と共に。', 'Perisaiku bersamamu.'], win: ['光は、我らにあり！', 'Cahaya ada di pihak kita!'], dodge: ['甘いッ！', 'Naif!'], rest: ['ひとときの、安らぎを…。', 'Kedamaian sejenak…'], mine: ['うむ。鍛えれば、良い鋼になる。', 'Hm. Kalau ditempa, jadi baja bagus.'],
    level: ['この身に、さらなる誓いを！', 'Sumpah baru untuk raga ini!'], low: ['まだ…倒れるわけには！', 'Aku belum… boleh tumbang!'], fly: ['天よ、導きたまえ！', 'Langit, tuntun aku!'], hit1: ['ぬんッ！', ''], hit2: ['砕けろッ！', ''], cast: ['裁きの、光をッ！', ''] } },
  thragmor: { style: 81, speed: 1.08, pitch: -0.05, lift: 1.5, sound: 'bass=g=6:f=120,acrusher=level_in=1:level_out=1:bits=12:mix=0.12', lines: {
    select: ['うおおおッ！暴れるぞぉッ！', 'Uooooh! Waktunya mengamuk!'], win: ['がーっはっは！弱い弱いッ！', 'Gahahaha! Lemah, lemah!'], dodge: ['ぬるいわッ！', 'Payah!'], rest: ['腹が、減ったなぁ！', 'Lapar nih!'], mine: ['ふんッ！割れたァ！', 'Hmph! Pecah!'],
    level: ['みなぎってきたぞぉッ！', 'Tenagaku meluap-luap!'], low: ['効かぬわッ！もっと来いッ！', 'Tidak mempan! Ayo lagi!'], fly: ['おおッ！？足が、つかんぞッ！', 'Ooh!? Kakiku tidak napak!'], hit1: ['おらァッ！', ''], hit2: ['どりゃああッ！', ''], cast: ['ぶっ潰れろォッ！', ''] } },
  durnhelm: { style: 53, speed: 0.96, lift: 1.4, sound: HALL, lines: {
    select: ['ほっほ…わしの灯りに、ついて来い。', 'Hohho… ikuti cahaya lenteraku.'], win: ['ふぉっふぉっ、まだまだ若いのう。', 'Fofofo, masih muda rupanya.'], dodge: ['おおっと、危ない危ない。', 'Ooh, hati-hati, hati-hati.'], rest: ['どっこいしょ…腰にくるわい。', 'Hup… pinggangku.'], mine: ['おお…山の、恵みじゃ。', 'Ooh… berkah dari gunung.'],
    level: ['この歳で、まだ伸びるとはな！', 'Setua ini masih bisa berkembang!'], low: ['ぐぬぬ…老いぼれを、いじめるな！', 'Grr… jangan ganggu orang tua!'], fly: ['ひぃっ！高いのは、苦手じゃあ！', 'Hii! Aku takut ketinggian!'], hit1: ['ほいっ！', ''], hit2: ['喝ッ！', ''], cast: ['灯よ、照らせ！', ''] } },
  wyrm: { style: 82, loud: 81, speed: 0.95, pitch: -0.09, lift: 1.2, sound: DEEP, lines: {
    select: ['…竜が、目覚めた。', '…Sang naga telah bangun.'], win: ['灰に、還れ。', 'Kembalilah jadi abu.'], dodge: ['くだらん。', 'Konyol.'], rest: ['…騒ぐな。', '…Jangan berisik.'], mine: ['…悪くない。', '…Lumayan.'],
    level: ['炎が…燃えたぎるッ！', 'Apiku… berkobar!'], low: ['貴様ァッ！', 'Kauuu!'], fly: ['空は、我が領域だ。', 'Langit adalah wilayahku.'], hit1: ['失せろッ！', ''], hit2: ['ぬああッ！', ''], cast: ['焼き尽くせッ！', ''] } },
  nyxarion: { style: 88, speed: 0.92, pitch: -0.05, lift: 1.4, sound: DEEP, lines: {
    select: ['くくく…魂を、差し出せ。', 'Kukuku… serahkan jiwamu.'], win: ['また一つ…刈り取った。', 'Satu lagi… kupanen.'], dodge: ['無駄だ。', 'Percuma.'], rest: ['闇は…心地よい。', 'Kegelapan… nyaman.'], mine: ['ほう…冥府の、匂いがする。', 'Hoo… berbau dunia bawah.'],
    level: ['力だ…もっと、力をッ！', 'Kekuatan… lebih banyak lagi!'], low: ['我を…傷つけただと！？', 'Kau… melukaiku!?'], fly: ['見下ろすのは、好きだ。', 'Aku suka memandang dari atas.'], hit1: ['刈るッ！', ''], hit2: ['散れッ！', ''], cast: ['冥府へ、落ちろッ！', ''] } },
};
const LOUD = new Set(['hit1', 'hit2', 'cast', 'low', 'dodge', 'level']), only = process.argv.slice(2);
const post = async (path: string, body?: string) => {
  const response = await fetch(ENGINE + path, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response;
};
mkdirSync(OUT, { recursive: true });
for (const [id, c] of Object.entries(CAST)) {
  if (only.length && !only.includes(id)) continue;
  for (const [moment, [say]] of Object.entries(c.lines)) {
    const shout = moment.startsWith('hit') || moment === 'cast', style = (LOUD.has(moment) ? c.loud : moment === 'rest' ? c.soft : undefined) ?? c.style;
    const query = await (await post(`/audio_query?speaker=${style}&text=${encodeURIComponent(say)}`)).json() as { accent_phrases: { moras: { vowel_length: number }[] }[] } & Record<string, unknown>;
    Object.assign(query, { speedScale: (c.speed ?? 1) * (shout ? 1.12 : 1), pitchScale: (c.pitch ?? 0) + (shout ? 0.03 : 0), intonationScale: (c.lift ?? 1.3) * (shout ? 1.15 : 1), prePhonemeLength: 0.02, postPhonemeLength: 0.1, outputSamplingRate: 44100 });
    // People do not keep time: the ends of phrases drag a little.
    for (const phrase of query.accent_phrases) phrase.moras[phrase.moras.length - 1].vowel_length *= shout ? 1.5 : 1.22;
    const file = `${OUT}${id}_${moment}`, wave = Buffer.from(await (await post(`/synthesis?speaker=${style}`, JSON.stringify(query))).arrayBuffer());
    writeFileSync(`${file}.wav`, wave);
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${file}.wav`, '-af', [c.sound, 'apad=pad_dur=0.12', 'acompressor=threshold=-20dB:ratio=3:attack=6:release=120', `loudnorm=I=${shout ? -17 : -16}:TP=-1.5`].filter(Boolean).join(','), '-ar', '44100', '-ac', '1', '-b:a', '72k', `${file}.mp3`]);
    await run('rm', [`${file}.wav`]);
  }
  console.log(id);
}
const text = Object.entries(CAST).map(([id, { lines }]) => `  ${id}: { ${Object.entries(lines).filter(([, [, caption]]) => caption).map(([k, [, caption]]) => `${k}: ${JSON.stringify(caption)}`).join(', ')} },`).join('\n');
writeFileSync(`${OUT}lines.ts`, `import type { HeroId } from '../../../shared/roster.ts';

export type HeroLine = 'select' | 'win' | 'dodge' | 'rest' | 'mine' | 'level' | 'low' | 'fly';
/** Captions of the spoken lines, one recording each. Written by tools/voice/heroes.ts. */
export const HERO_LINES: Partial<Record<HeroId, Partial<Record<HeroLine, string>>>> = {
${text}
};
`);
