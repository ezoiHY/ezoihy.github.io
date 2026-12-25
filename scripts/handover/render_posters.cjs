#!/usr/bin/env node
/* Takes the still pictures of the handover on the Research page for visitors who see a picture first, or only a picture.
 * They are transparent like the scene, one for each theme. The live scene replaces them without a jump, so run this
 * after changing the camera, the light, the hands or the first frame.
 *   BROWSER_EXECUTABLE=/path/to/full/chrome SITE_URL=http://127.0.0.1:4000 node scripts/handover/render_posters.cjs */
const fs = require('node:fs'), path = require('node:path'), { write } = require('../webp.cjs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, ''), folder = path.resolve(__dirname, '../../assets/img/handover');
const SCREENS = [['wide', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }], ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE }); fs.mkdirSync(folder, { recursive: true });
  await Promise.all(SCREENS.flatMap(([name, screen]) => ['light', 'dark'].map(async colorScheme => {
    // Reduced motion keeps the scene on its first frame.
    const page = await (await browser.newContext({ ...screen, colorScheme, reducedMotion: 'reduce' })).newPage();
    await page.goto(`${origin}/research/`); await page.locator('[data-handover]').scrollIntoViewIfNeeded(); await page.locator('[data-handover].is-live').waitFor({ timeout: 20000 }); await page.waitForTimeout(700);
    const picture = await page.evaluate(async () => {
      const { scene } = document.querySelector('[data-handover]').handover, { draw } = scene; let last = null; scene.draw = what => { last = what; draw(what); };
      dispatchEvent(new Event('resize')); document.querySelector('[data-handover]').dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5, bubbles: true })); while (!last) await new Promise(requestAnimationFrame);
      scene.draw = draw; draw(last); return scene.gl.canvas.toDataURL();
    });
    const file = path.join(folder, `${name}-${colorScheme}.webp`); console.log(`${path.basename(file)} ${write(file, picture)} bytes`);
  })));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
