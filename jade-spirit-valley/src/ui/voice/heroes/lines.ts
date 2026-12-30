import type { HeroId } from '../../../shared/roster.ts';

export type HeroLine = 'select' | 'win' | 'dodge' | 'rest' | 'mine' | 'level' | 'low' | 'fly';
/** Captions of the spoken lines, one recording each. Written by tools/voice/heroes.ts. */
export const HERO_LINES: Partial<Record<HeroId, Partial<Record<HeroLine, string>>>> = {
  swordsman: { select: "…Ayo.", win: "Hmph. Mudah saja.", dodge: "Lambat!", rest: "Fuh… tenang sekali.", mine: "Hoo, batu bagus.", level: "Belum… masih ada puncak di atas.", low: "Kh… cuma luka gores!", fly: "Pedangku, tunggangi angin!" },
  maiden: { select: "Hai haaai! Giliranku, kan!", win: "Yattaa! Tepat di tengah!", dodge: "Hyaa! Nyaris saja!", rest: "Huaa… ngantuk.", mine: "Waa! Kinclong!", level: "Ehem! Aku tambah kuat!", low: "Sakiiit! Aku marah nih!", fly: "Uwaa, tinggi bangeeet!" },
  fenwillow: { select: "Yosh! Mari kita mulai!", win: "Hehe, gimana? Hebat kan!", dodge: "O-oops!", rest: "Haaa, cuacanya enak ya.", mine: "Oh, ketemu!", level: "Datang, datang, datang!", low: "Ugh… aku masih bisa!", fly: "Yahooo!" },
  shirayume: { select: "Ara… kau memanggilku?", win: "Fufu… sudah selesai?", dodge: "Hohoho, sayang sekali.", rest: "Fuh… bulannya indah.", mine: "Oya, batu yang cantik.", level: "Aku mulai ingat… kekuatan lamaku.", low: "Berani-beraninya… ekorku!", fly: "Nah, angin. Bawa aku." },
  exorcist: { select: "Fufu. Mau berdansa satu lagu?", win: "Ya, selesai. Terima kasih.", dodge: "Ara, awas kakimu.", rest: "Sebentar saja… biar aku istirahat.", mine: "Wah… pas buat hiasan rambut.", level: "Bunga makin kuat tiap kali mekar.", low: "Kh… berani juga ya kamu.", fly: "Seperti kelopak bunga… fufu." },
  assassin: { select: "Ssst… di belakangmu.", win: "Hmph, membosankan.", dodge: "Meleset.", rest: "Kamu jaga. …Lima menit saja.", mine: "Ini jadi punyaku.", level: "Hmm… lumayan juga.", low: "Cih… aku lengah!", fly: "A-apa sih. Siapa bilang aku senang!" },
  morvessa: { select: "Ohohoho! Berlututlah!", win: "Ara, sudah layu?", dodge: "Ufufu, bodohnya.", rest: "Sunyi… seperti kuburan.", mine: "Nfufu… kilaunya bagus.", level: "Aah… kegelapan memenuhi diriku!", low: "Melukai… aku!?", fly: "Lihat, dunia di bawah kecil sekali!" },
  paladin: { select: "Perisaiku bersamamu.", win: "Cahaya ada di pihak kita!", dodge: "Naif!", rest: "Kedamaian sejenak…", mine: "Hm. Kalau ditempa, jadi baja bagus.", level: "Sumpah baru untuk raga ini!", low: "Aku belum… boleh tumbang!", fly: "Langit, tuntun aku!" },
  thragmor: { select: "Uooooh! Waktunya mengamuk!", win: "Gahahaha! Lemah, lemah!", dodge: "Payah!", rest: "Lapar nih!", mine: "Hmph! Pecah!", level: "Tenagaku meluap-luap!", low: "Tidak mempan! Ayo lagi!", fly: "Ooh!? Kakiku tidak napak!" },
  durnhelm: { select: "Hohho… ikuti cahaya lenteraku.", win: "Fofofo, masih muda rupanya.", dodge: "Ooh, hati-hati, hati-hati.", rest: "Hup… pinggangku.", mine: "Ooh… berkah dari gunung.", level: "Setua ini masih bisa berkembang!", low: "Grr… jangan ganggu orang tua!", fly: "Hii! Aku takut ketinggian!" },
  wyrm: { select: "…Sang naga telah bangun.", win: "Kembalilah jadi abu.", dodge: "Konyol.", rest: "…Jangan berisik.", mine: "…Lumayan.", level: "Apiku… berkobar!", low: "Kauuu!", fly: "Langit adalah wilayahku." },
  nyxarion: { select: "Kukuku… serahkan jiwamu.", win: "Satu lagi… kupanen.", dodge: "Percuma.", rest: "Kegelapan… nyaman.", mine: "Hoo… berbau dunia bawah.", level: "Kekuatan… lebih banyak lagi!", low: "Kau… melukaiku!?", fly: "Aku suka memandang dari atas." },
};
