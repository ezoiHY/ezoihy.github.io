#!/usr/bin/env node
/* Takes the still pictures of the robot arm and of the hole, for visitors without scripts, without a graphics card or
 * with reduced motion. They are transparent like the scene, one for each theme. The arm is taken in its first moment and
 * without the part of the stage that has the words, because the live scene takes over from it: directions.css places it.
 *   BROWSER_EXECUTABLE=/path/to/full/chrome SITE_URL=http://127.0.0.1:4000 node scripts/insertion/render_posters.cjs */
const fs = require('node:fs'), path = require('node:path'), { write } = require('../webp.cjs');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, ''), folder = path.resolve(__dirname, '../../assets/img/insertion');
const SCREENS = [['', 378, { viewport: { width: 1440, height: 1500 }, deviceScaleFactor: 1.5 }], ['-phone', 0, { viewport: { width: 398, height: 3000 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];

(async () => {
  const browser = await playwright.chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE }); fs.mkdirSync(folder, { recursive: true });
  await Promise.all(SCREENS.flatMap(([suffix, from, screen]) => ['light', 'dark'].map(async colorScheme => {
    const page = await (await browser.newContext({ ...screen, colorScheme })).newPage();
    // Nothing moves by itself, and chances are the same every time, so the pictures only change when the scene does.
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; let seed; (window.again = () => { seed = 20; })(); Math.random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; });
    await page.goto(`${origin}/research/#closer-look`); await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('[data-insertion]').scrollIntoView(); });
    await page.waitForFunction(() => document.querySelector('[data-insertion]').live?.far, null, { timeout: 20000, polling: 100 }); await page.waitForTimeout(300);
    const { arm, hole, said, size } = await page.evaluate(from => {
      const stage = document.querySelector('[data-insertion]'), more = document.querySelector('.insertion-more'), { live } = stage, { task } = live, first = stage.querySelector('canvas'), second = more.querySelector('canvas');
      const part = 1 - from / first.clientWidth, crop = Object.assign(document.createElement('canvas'), { width: Math.round(first.width * part), height: first.height }); live.loop.redraw(); crop.getContext('2d').drawImage(first, first.width - crop.width, 0, crop.width, crop.height, 0, 0, crop.width, crop.height); const arm = crop.toDataURL();
      // The moment that says most: the peg stands on the block, next to the hole.
      again(); task.reset(1); task.error = [.0021, -.0016, 0]; for (let i = 0; i < 2000 && !(task.phase === 'try' && task.force > 2 && task.offset > .0012 && task.offset < .0026); i++) { task.update(1 / 60); live.paint(1 / 60); }
      const picture = Object.assign(document.createElement('canvas'), { width: second.width, height: second.height }), pen = picture.getContext('2d'), k = second.width / second.clientWidth; pen.drawImage(second, 0, 0); pen.scale(k, k); pen.lineCap = 'round';
      const n = (e, name) => +e.getAttribute(name), blue = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), stroke = (e, width, dash) => { pen.strokeStyle = blue; pen.lineWidth = width; pen.setLineDash(dash); pen.beginPath(); pen.moveTo(n(e, 'x1'), n(e, 'y1')); pen.lineTo(n(e, 'x2'), n(e, 'y2')); pen.stroke(); };
      pen.lineCap = 'butt'; stroke(more.querySelector('.insertion-guess'), 1.5, [5, 5]); pen.lineCap = 'round';
      for (const g of more.querySelectorAll('.insertion-forces g')) if (+g.style.opacity > .5) { stroke(g.firstChild, 2.5, []); pen.beginPath(); pen.arc(n(g.lastChild, 'cx'), n(g.lastChild, 'cy'), 5, 0, 7); pen.fillStyle = blue; pen.fill(); pen.setLineDash([]); pen.strokeStyle = '#fff'; pen.lineWidth = 1.5; pen.stroke(); }
      return { arm, hole: picture.toDataURL(), said: `off by ${(task.offset * 1000).toFixed(1)} mm, ${task.force.toFixed(1)} N, ${(task.depth * 1000).toFixed(1)} mm deep`, size: { arm: `${crop.width} x ${crop.height}`, hole: `${picture.width} x ${picture.height}` } };
    }, from);
    for (const [name, url] of [['arm', arm], ['hole', hole]]) { const file = path.join(folder, `${name}${suffix}-${colorScheme}.webp`); console.log(`${path.basename(file)} ${size[name]}, ${write(file, url)} bytes${name === 'hole' ? `, ${said}` : ''}`); }
  })));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
