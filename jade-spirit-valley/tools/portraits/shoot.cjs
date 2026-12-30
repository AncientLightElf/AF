/** Photographs the heroes on the main screen of a running dev server: node tools/portraits/shoot.cjs http://localhost:5173 [ids…] */
const { chromium } = require('playwright'), sharp = require('sharp'), path = require('node:path');
const [, , url, ...only] = process.argv, out = path.join(__dirname, '../../public/assets/portraits');
const ids = only.length ? only : ['fox', 'swordsman', 'maiden', 'fenwillow', 'shirayume', 'exorcist', 'assassin', 'morvessa', 'paladin', 'thragmor', 'durnhelm', 'wyrm', 'nyxarion', 'azure', 'midnight', 'mirror', 'shadow', 'saint'];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  page.on('pageerror', (e) => console.log(e.message));
  await page.addInitScript((id) => localStorage.setItem('jade-spirit-valley', JSON.stringify({ hero: id })), ids[0]);
  await page.goto(`${url}/?quality=medium&manual`);
  await page.waitForFunction(() => window.valley && document.body.classList.contains('ready'), null, { timeout: 50000 });
  const shot = (reach, paint, glow = true) => page.evaluate(([reach, paint, glow]) => {
    const { valley: v } = window, map = v.backdrop.material.uniforms.tMap, own = (v.menu ??= map.value);
    if (paint === null) map.value = own;
    else { const c = Object.assign(document.createElement('canvas'), { width: 4, height: 4 }), g = c.getContext('2d'); g.fillStyle = paint; g.fillRect(0, 0, 4, 4); map.value = new own.constructor(c); map.value.colorSpace = own.colorSpace; map.value.needsUpdate = true; }
    if (reach !== null) v.rig.reach = reach;
    const { bloom } = v.pipeline;
    if (!glow) v.pipeline.bloom = undefined;
    v.frame(1e-4);
    v.pipeline.bloom = bloom;
    const url = document.getElementById('view').toDataURL('image/png');
    map.value = own;
    return url;
  }, [reach, paint, glow]).then((u) => sharp(Buffer.from(u.split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true }));
  for (const id of ids) {
    await page.evaluate((id) => { if (window.valley.player.body.hero.id !== id) { document.body.classList.remove('ready'); window.valley.pick(id); } }, id);
    await page.waitForFunction((id) => window.valley.player.body?.hero.id === id && document.body.classList.contains('ready'), id, { timeout: 50000 });
    // The figure is whatever does not change between a black and a white background.
    // Glow would spill white over dark clothes, so only the colours are taken with it.
    const lit = await shot(null, '#000'), dark = await shot(null, '#000', false), light = await shot(null, '#fff', false), { width, height } = dark.info, rgba = Buffer.alloc(width * height * 4);
    const base = [0, 1, 2].map((k) => light.data[k] - dark.data[k]);
    for (let i = 0; i < width * height; i++) {
      const alpha = Math.min(1, Math.max(0, 1 - [0, 1, 2].reduce((sum, k) => sum + (light.data[i * 3 + k] - dark.data[i * 3 + k]) / base[k], 0) / 3));
      for (let k = 0; k < 3; k++) rgba[i * 4 + k] = alpha > 0.01 ? Math.min(255, Math.max(0, (lit.data[i * 3 + k] - lit.data[k] * (1 - alpha)) / alpha)) : 0;
      rgba[i * 4 + 3] = alpha < 0.03 ? 0 : alpha * 255;
    }
    await sharp(rgba, { raw: { width, height, channels: 4 } }).webp({ quality: 68, alphaQuality: 60, effort: 5 }).toFile(`${out}/${id}-pose.webp`);
    const middle = await page.evaluate(() => { const { player, camera } = window.valley, head = player.body.bone('head').getWorldPosition(player.position.clone()); window.valley.rig.reach = 0.06; window.valley.frame(1e-4); return (head.project(camera).x + 1) / 2; });
    const face = await shot(0.06, null), h = Math.round(height * 0.62), w = Math.round(h * 50 / 58);
    await sharp(face.data, { raw: { width: face.info.width, height: face.info.height, channels: 3 } }).extract({ left: Math.round(Math.min(width - w, Math.max(0, width * middle - w / 2))), top: Math.round(height * 0.17), width: w, height: h }).resize(150, 174).webp({ quality: 82 }).toFile(`${out}/${id}-face.webp`);
    console.log(id);
  }
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
