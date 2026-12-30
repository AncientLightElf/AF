/** Pictures of the weapons for the rack: node tools/portraits/arms.cjs http://localhost:5173 */
const { chromium } = require('playwright'), sharp = require('sharp'), path = require('node:path');
const url = process.argv[2], out = path.join(__dirname, '../../public/assets/portraits/arms');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
  page.on('pageerror', (e) => console.log(e.message));
  await page.goto(`${url}/tools/portraits/arms.html`);
  await page.waitForFunction(() => window.shots, null, { timeout: 45000 });
  for (const [id, data] of Object.entries(await page.evaluate(() => window.shots))) await sharp(Buffer.from(data.split(',')[1], 'base64')).resize(96, 96).webp({ quality: 82 }).toFile(`${out}/${id}.webp`);
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
