#!/usr/bin/env node
/* Takes the still pictures of the robot arm and of the hole, for visitors without scripts, without a graphics card or
 * with reduced motion. They are transparent like the scene, one for each theme.
 *   BROWSER_EXECUTABLE=/path/to/full/chrome SITE_URL=http://127.0.0.1:4000 node scripts/insertion/render_posters.cjs */
const fs = require('node:fs'), path = require('node:path');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, ''), folder = path.resolve(__dirname, '../../assets/img/insertion');
const SCREENS = [['', { viewport: { width: 1440, height: 1500 }, deviceScaleFactor: 1.5 }], ['-phone', { viewport: { width: 398, height: 3000 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];

(async () => {
  const browser = await playwright.chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE }); fs.mkdirSync(folder, { recursive: true });
  await Promise.all(SCREENS.flatMap(([suffix, screen]) => ['light', 'dark'].map(async colorScheme => {
    const page = await (await browser.newContext({ ...screen, colorScheme })).newPage();
    // The same chances every time, so the pictures only change when the scene does
    await page.addInitScript(() => { let seed; (window.again = () => { seed = 20; })(); Math.random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; });
    await page.goto(`${origin}/publications/`); await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('.insertion').scrollIntoView(); });
    await page.waitForFunction(() => document.querySelector('.insertion').live?.far, null, { timeout: 20000 }); await page.waitForTimeout(300);
    const { arm, hole, said } = await page.evaluate(() => {
      const stage = document.querySelector('.insertion'), { live } = stage, { task } = live, [first, second] = stage.querySelectorAll('canvas'); live.toggle(); again(); task.reset(0); live.paint(0); const arm = first.toDataURL('image/webp', .84);
      // The moment that says most: the peg stands on the block, next to the hole.
      again(); task.reset(1); task.error = [.0021, -.0016, 0]; for (let i = 0; i < 2000 && !(task.phase === 'try' && task.force > 2 && task.offset > .0012 && task.offset < .0026); i++) { task.update(1 / 60); live.paint(1 / 60); }
      const picture = Object.assign(document.createElement('canvas'), { width: second.width, height: second.height }), pen = picture.getContext('2d'), k = second.width / second.clientWidth; pen.drawImage(second, 0, 0); pen.scale(k, k); pen.lineCap = 'round';
      const n = (e, name) => +e.getAttribute(name), blue = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), stroke = (e, width, dash) => { pen.strokeStyle = blue; pen.lineWidth = width; pen.setLineDash(dash); pen.beginPath(); pen.moveTo(n(e, 'x1'), n(e, 'y1')); pen.lineTo(n(e, 'x2'), n(e, 'y2')); pen.stroke(); };
      pen.lineCap = 'butt'; stroke(stage.querySelector('.insertion-guess'), 1.5, [5, 5]); pen.lineCap = 'round';
      for (const g of stage.querySelectorAll('.insertion-forces g')) if (+g.style.opacity > .5) { stroke(g.firstChild, 2.5, []); pen.beginPath(); pen.arc(n(g.lastChild, 'cx'), n(g.lastChild, 'cy'), 5, 0, 7); pen.fillStyle = blue; pen.fill(); pen.setLineDash([]); pen.strokeStyle = '#fff'; pen.lineWidth = 1.5; pen.stroke(); }
      return { arm, hole: picture.toDataURL('image/webp', .84), said: `off by ${(task.offset * 1000).toFixed(1)} mm, ${task.force.toFixed(1)} N, ${(task.depth * 1000).toFixed(1)} mm deep` };
    });
    for (const [name, url] of [['arm', arm], ['hole', hole]]) { const file = path.join(folder, `${name}${suffix}-${colorScheme}.webp`), data = Buffer.from(url.split(',')[1], 'base64'); fs.writeFileSync(file, data); console.log(`${path.basename(file)} ${data.length} bytes${name === 'hole' ? `, ${said}` : ''}`); }
  })));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
