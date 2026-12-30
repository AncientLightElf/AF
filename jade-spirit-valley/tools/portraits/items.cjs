/** Draws the sheet of item and building pictures: node tools/portraits/items.cjs http://localhost:5173 */
const { chromium } = require('playwright'), sharp = require('sharp'), path = require('node:path');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(e.message));
  await page.goto(`${process.argv[2]}/tools/portraits/things.html?sheet&size=144`);
  await page.waitForFunction(() => document.title === 'done', null, { timeout: 50000 });
  const data = await page.evaluate(() => document.querySelector('canvas').toDataURL()), image = sharp(Buffer.from(data.split(',')[1], 'base64')), { width } = await image.metadata();
  await image.resize(width * 2 / 3).webp({ quality: 84 }).toFile(path.join(__dirname, '../../public/assets/portraits/items.webp'));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
