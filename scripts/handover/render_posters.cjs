#!/usr/bin/env node
/* Takes the still pictures of the handover for visitors who see a picture first, or only a picture. They are transparent
 * like the scene, one for each theme. The live scene replaces them without a jump, so run this after changing the camera,
 * the light, the hands or the first frame. The cup alone is what stands at the end of the Research page. It is cut out of
 * the same view, and this prints where: `.handover-seat` in assets/css/handover.css has to say the same.
 *   BROWSER_EXECUTABLE=/path/to/full/chrome SITE_URL=http://127.0.0.1:4000 node scripts/handover/render_posters.cjs */
const fs = require('node:fs'), path = require('node:path'), { write } = require('../webp.cjs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, ''), folder = path.resolve(__dirname, '../../assets/img/handover');
const SCREENS = [['wide', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }], ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['cup', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }]];
const only = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE }); fs.mkdirSync(folder, { recursive: true });
  await Promise.all(SCREENS.filter(([name]) => !only.length || only.includes(name)).flatMap(([name, screen]) => ['light', 'dark'].map(async colorScheme => {
    // Reduced motion keeps the scene on its first frame.
    const page = await (await browser.newContext({ ...screen, colorScheme, reducedMotion: 'reduce' })).newPage();
    await page.goto(`${origin}/research/#vision`); await page.locator('[data-handover].is-live').waitFor({ timeout: 20000 }); await page.waitForTimeout(700);
    const { picture, seat } = await page.evaluate(async alone => {
      const { scene } = document.querySelector('[data-handover]').handover, { draw } = scene, { canvas } = scene.gl, { width, height } = canvas; let last = null; scene.draw = what => { last = what; draw(what); };
      dispatchEvent(new Event('resize')); document.querySelector('[data-handover]').dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5, bubbles: true })); while (!last) await new Promise(requestAnimationFrame);
      scene.draw = draw; const sheet = (w, h, x = 0, y = 0) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'); g.drawImage(canvas, x, y); return { c, g }; };
      // The cup by itself, and the box it fills
      draw({ ...last, robot: { ...last.robot, away: true, open: 1 }, hand: { ...last.hand, show: 0 } }); const { g } = sheet(width, height), seen = g.getImageData(0, 0, width, height).data; let [left, top, right, bottom] = [width, height, 0, 0];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (seen[(y * width + x) * 4 + 3] > 8) { left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
      const w = right - left, h = bottom - top, part = v => `${(v * 100).toFixed(2)}%`, seat = `top:${part(top / height)}; height:${part(h / height)}; aspect-ratio:${w} / ${h}; translate:${part(((left - width / 2) / w))} 0`, cut = sheet(w, h, -left, -top).c.toDataURL();
      draw(last); return { picture: alone ? cut : canvas.toDataURL(), seat };
    }, name === 'cup');
    const file = path.join(folder, `${name}-${colorScheme}.webp`); console.log(`${path.basename(file)} ${write(file, picture)} bytes, the cup at ${seat}`);
  })));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
