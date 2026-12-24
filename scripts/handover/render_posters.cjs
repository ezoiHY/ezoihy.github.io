#!/usr/bin/env node
/* Photographs the handover on the homepage for visitors who see a picture first, or only a picture. The live scene
 * replaces it without a jump, so run this after changing the camera, the light, the hands or the first frame.
 * SITE_URL=http://127.0.0.1:4000 node scripts/handover/render_posters.cjs
 * Needs Playwright and a Chromium that can use the graphics card: PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const folder = path.resolve(__dirname, '../../assets/img/handover');

const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const HOME = [
  { screen: desktop, size: 1120, files: [['wide.webp', 2240, .9], ['wide-1120.webp', 1120, .9]] },
  { screen: phone, size: 350, files: [['phone.webp', 700, .9]] },
];

/* Saves what an element shows in each of the sizes. */
async function save(page, element, folder, files) {
  const picture = (await element.screenshot({ type: 'png' })).toString('base64');
  for (const [name, width, quality] of files) {
    const { data, height } = await page.evaluate(async ({ picture, width, quality }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
      const height = Math.round(image.height * width / image.width), canvas = Object.assign(document.createElement('canvas'), { width, height }), g = canvas.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, width, height);
      return { data: canvas.toDataURL('image/webp', quality).split(',')[1], height };
    }, { picture, width, quality });
    const bytes = Buffer.from(data, 'base64'); fs.writeFileSync(path.join(folder, name), bytes);
    console.log(`${name}: ${width} × ${height}, ${bytes.length.toLocaleString('en')} bytes`);
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE, args: ['--headless=new', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
  // Reduced motion keeps a scene on its first frame.
  const open = async (screen, address, stage) => {
    const page = await (await browser.newContext({ ...screen, colorScheme: 'dark', reducedMotion: 'reduce' })).newPage();
    await page.goto(`${origin}${address}`); await page.locator(stage).scrollIntoViewIfNeeded(); await page.locator(`${stage}.is-live`).waitFor({ timeout: 20000 });
    return page;
  };
  fs.mkdirSync(folder, { recursive: true });
  for (const { screen, size, files } of HOME) {
    const page = await open(screen, '/', '[data-handover]');
    // The view alone, on whole pixels.
    await page.addStyleTag({ content: `body > :not(.handover-view){display:none!important}.handover-view{width:${size}px}.handover-view > :not(canvas){display:none}.handover-view > canvas{opacity:1!important;transition:none!important}` });
    await page.evaluate(() => document.body.prepend(document.querySelector('.handover-view')));
    await page.waitForTimeout(900); await save(page, page.locator('.handover-view'), folder, files);
  }
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
