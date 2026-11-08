import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await fs.readFile(path.join(kit, 'manifest.json'), 'utf8'));
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  async function render(asset, width, output) {
    const height = Math.round(width * asset.height / asset.width);
    await page.setViewportSize({ width, height });
    await page.goto(pathToFileURL(path.join(kit, asset.svg)).href);
    await page.evaluate(({ width, height }) => {
      Object.assign(document.documentElement.style, { width: width + 'px', height: height + 'px', display: 'block' });
      document.documentElement.setAttribute('width', width);
      document.documentElement.setAttribute('height', height);
    }, { width, height });
    await page.screenshot({ path: path.join(kit, output), omitBackground: true });
  }
  for (const asset of manifest.assets) {
    const sizes = ['mark', 'app'].includes(asset.category) ? [512, 1024] : [1200, 2400];
    for (const size of sizes) await render(asset, size, `png/${asset.name}-${size}.png`);
  }
  const icon = manifest.assets.find(a => a.name === 'hinbox-app-gradient');
  for (const size of [16, 20, 24, 32, 40, 48, 64, 96, 128, 180, 192, 256, 384, 512, 1024]) {
    await render(icon, size, `icons/hinbox-${size}.png`);
  }
  for (const [name, size, output] of [
    ['hinbox-app-square', 180, 'web/apple-touch-icon.png'],
    ['hinbox-app-square', 192, 'web/icon-192.png'],
    ['hinbox-app-square', 512, 'web/icon-512.png'],
    ['hinbox-app-maskable', 512, 'web/icon-maskable-512.png'],
  ]) await render(manifest.assets.find(a => a.name === name), size, output);
  for (const [filename, index] of [['overview.png', 0], ['variants.png', 1], ['usage.png', 2]]) {
    await page.setViewportSize({ width: 1120, height: 792 });
    await page.goto(pathToFileURL(path.join(kit, 'guide/index.html')).href);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => img.decode()));
    });
    await page.locator('.sheet').nth(index).screenshot({ path: path.join(kit, 'guide', filename) });
  }
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: path.join(kit, 'guide/Hinbox-Brand-Guide.pdf'), preferCSSPageSize: true, printBackground: true });
  console.log('Exported PNG logos, platform icons, three guide previews and the PDF guide.');
} finally {
  await browser.close();
}
