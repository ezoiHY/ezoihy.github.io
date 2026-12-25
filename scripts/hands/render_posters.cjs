#!/usr/bin/env node
/* Takes the still pictures of the hands on the Research page, for visitors without scripts, without a graphics card or
 * with reduced motion. They are transparent like the scene, one for each theme. The live scene takes over from them in
 * plain sight, so they show its first moment and stand exactly where it will be: directions.css places them. On a wide
 * screen they leave out the part with the words.
 *   BROWSER_EXECUTABLE=/path/to/full/chrome SITE_URL=http://127.0.0.1:4000 node scripts/hands/render_posters.cjs */
const fs = require('node:fs'), path = require('node:path'), { write } = require('../webp.cjs');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, ''), folder = path.resolve(__dirname, '../../assets/img/hands');
const SCREENS = [['', 378, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }], ['-phone', 0, { viewport: { width: 398, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];
const PLACES = { follow: 'interest-dexterous-manipulation', sense: 'interest-human-sensing' };

(async () => {
  const browser = await playwright.chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE }); fs.mkdirSync(folder, { recursive: true });
  await Promise.all(SCREENS.flatMap(([suffix, from, screen]) => ['light', 'dark'].map(async colorScheme => {
    const context = await browser.newContext({ ...screen, colorScheme }); await context.addInitScript(() => { window.requestAnimationFrame = () => 0; });   // nothing moves
    for (const [kind, place] of Object.entries(PLACES)) {
      const page = await context.newPage(); await page.goto(`${origin}/publications/#${place}`); await page.locator(`[data-hands=${kind}].is-live`).waitFor({ timeout: 20000 });
      const { picture, size } = await page.evaluate(({ kind, from }) => {
        const stage = document.querySelector(`[data-hands=${kind}]`), layers = [...stage.querySelectorAll('canvas')], part = 1 - from / layers[0].clientWidth, all = Object.assign(document.createElement('canvas'), { width: Math.round(layers[0].width * part), height: layers[0].height }), pen = all.getContext('2d');
        stage.live.loop.redraw(); for (const layer of layers) pen.drawImage(layer, layer.width * (1 - part), 0, layer.width * part, layer.height, 0, 0, all.width, all.height);
        return { picture: all.toDataURL(), size: `${all.width} x ${all.height}` };
      }, { kind, from });
      const file = path.join(folder, `${kind}${suffix}-${colorScheme}.webp`); console.log(`${path.basename(file)} ${size}, ${write(file, picture, 60)} bytes`); await page.close();
    }
  })));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
