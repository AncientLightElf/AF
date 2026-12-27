/** Builds the robed cultivator. */
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import { createDocument, loadTexture, writeGLB } from './gltf.ts';
import { createHuman, DATA, type Influence, type Part } from './human.ts';

const { J, slot, proxy, body, assemble } = createHuman([
  ['macrodetails/universal-male-young-averagemuscle-averageweight', 1],
  ['macrodetails/asian-male-young', 1],
  ['macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions', 0.7],
  ['macrodetails/height/male-young-averagemuscle-averageweight-maxheight', 0.2],
]);

/** Lets the robe skirt hang from the hips instead of clinging to each leg. */
function drapeSkirt(part: Part) {
  const hip = J('upperleg01.L').y, knee = J('lowerleg01.L').y;
  const hands = [slot('wrist.L'), slot('wrist.R'), slot('lowerarm01.L'), slot('lowerarm01.R'), slot('upperarm01.L'), slot('upperarm01.R')];
  part.positions.forEach((p, i) => {
    if (p.y > hip + 0.02 || hands.some((h) => (part.skin[i].get(h) ?? 0) > 0.05)) return;
    // Flare the hem so boots stay inside during a stride.
    const flare = 1 + 0.2 * smoothstep(knee + 0.1, 0.08, p.y);
    p.x *= flare; p.z = (p.z - 0.01) * (flare + 0.06 * (flare - 1)) + 0.01;
    const down = smoothstep(hip + 0.02, hip - 0.32, p.y);
    const left = smoothstep(-0.16, 0.16, p.x), shin = smoothstep(knee + 0.12, 0.05, p.y) * 0.88;
    const w: Influence = new Map([[slot('root'), 1 - down * 0.86]]);
    for (const [s, share] of [['L', left], ['R', 1 - left]] as const) {
      w.set(slot(`upperleg01.${s}`), down * 0.86 * share * (1 - shin));
      w.set(slot(`lowerleg01.${s}`), down * 0.86 * share * shin);
    }
    part.skin[i] = w;
  });
}

async function dyedRobe(): Promise<sharp.Sharp> {
  // The neutral cloth map is brightest on collar, cuffs and sash: map that to jade-white silk and deep teal.
  const { data, info } = await sharp(DATA + 'textures/outfit_mindfront_kimono_dye.jpg').removeAlpha().toColourspace('srgb').resize(1024, 1024).raw().toBuffer({ resolveWithObject: true });
  const panel = [206, 214, 204], trim = [38, 82, 80];
  for (let i = 0; i < data.length; i += info.channels) {
    const l = data[i] / 255, t = 1 - smoothstep(0.96, 0.985, l);
    for (let c = 0; c < 3; c++) data[i + c] = clamp(lerp(trim[c], panel[c], t), 0, 255);
  }
  return sharp(data, { raw: info });
}

const doc = createDocument();
const kimono = proxy('outfit_mindfront_kimono');
drapeSkirt(kimono);
const shoes = proxy('shoes_shoes03');
const hidden = new Set([...kimono.deleted, ...shoes.deleted]);

const tex = (name: string, size = 1024, edit?: (s: sharp.Sharp) => sharp.Sharp) => loadTexture(doc, name, `${DATA}textures/${name}`, size, edit);
const robe = doc.createMaterial('robe').setRoughnessFactor(0.78).setMetallicFactor(0).setDoubleSided(true)
  .setNormalTexture(await tex('outfit_mindfront_kimono_normal.jpg')).setNormalScale(1.4);
robe.setBaseColorTexture(doc.createTexture('robe_color').setMimeType('image/webp')
  .setImage(new Uint8Array(await (await dyedRobe()).webp({ quality: 88 }).toBuffer())));
const skin = doc.createMaterial('skin').setRoughnessFactor(0.55).setMetallicFactor(0).setBaseColorTexture(await tex('skin_young_asian_male.jpg'));
const leather = doc.createMaterial('shoes').setRoughnessFactor(0.7).setMetallicFactor(0).setBaseColorTexture(await tex('outfit_shoes03.jpg', 256));
const HAIR = process.env.JSV_HAIR ?? 'ponytail01';
const hair = doc.createMaterial('hair').setRoughnessFactor(0.5).setMetallicFactor(0).setDoubleSided(true).setAlphaMode('MASK').setAlphaCutoff(0.45)
  .setBaseColorFactor([0.13, 0.12, 0.14, 1]).setBaseColorTexture(await tex(`hair_${HAIR}.png`));
const catalog = JSON.parse(readFileSync(DATA + 'catalog.json', 'utf8'));
const diffuse = (group: string, id: string) => catalog[group].find((x: { id: string }) => x.id === id).material.diffuse as string;
const eyes = doc.createMaterial('eyes').setRoughnessFactor(0.15).setMetallicFactor(0).setBaseColorTexture(await tex(diffuse('eyes', 'darkbrown'), 256));
const brows = doc.createMaterial('brows').setRoughnessFactor(0.8).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.35).setDoubleSided(true)
  .setBaseColorTexture(await tex(diffuse('eyebrows', 'eyebrow001'), 256)).setBaseColorFactor([0.2, 0.18, 0.18, 1]);

assemble('cultivator', doc, [
  ['robe', kimono, robe], ['body', body(hidden), skin], ['hair', proxy(`hair_${HAIR}`), hair], ['shoes', shoes, leather],
  ['eyes', proxy('eyes_low-poly'), eyes], ['brows', proxy('eyebrows_eyebrow001'), brows],
]);
await writeGLB(doc, 'cultivator.glb', false);
