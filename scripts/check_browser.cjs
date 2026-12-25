#!/usr/bin/env node
/* Browser checks for a locally served build. Requires Playwright + Chromium.
 * SITE_URL=http://127.0.0.1:4000 node scripts/check_browser.cjs
 * Optional: PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE, AUDIT_OUTPUT,
 * AUDIT_BROWSER=chromium|webkit|firefox (default chromium),
 * AUDIT_CHECKS=search,nojs,routes (omit for the complete interaction matrix).
 * Every run captures desktop/mobile light/dark screenshots and cold-load metrics.
 * Metrics are laboratory observations, not production Core Web Vitals.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browserName = process.env.AUDIT_BROWSER || 'chromium';
assert.ok(['chromium', 'webkit', 'firefox'].includes(browserName), 'Unknown AUDIT_BROWSER');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const output = path.resolve(process.env.AUDIT_OUTPUT || 'test-results/browser');
const selected = process.env.AUDIT_CHECKS ? new Set(process.env.AUDIT_CHECKS.split(',')) : null;
const enabled = name => !selected || selected.has(name);
const report = { origin, browser: browserName, capturedAt: new Date().toISOString(), metrics: [], checks: [], issues: [] };
const modes = [
  ['desktop-light', { width: 1440, height: 1000 }, 'light'],
  ['desktop-dark', { width: 1440, height: 1000 }, 'dark'],
  ['mobile-light', { width: 390, height: 844 }, 'light'],
  ['mobile-dark', { width: 390, height: 844 }, 'dark'],
];
fs.mkdirSync(output, { recursive: true });
let currentPage;
function save() {
  fs.writeFileSync(path.join(output, 'audit.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(output, 'metrics.jsonl'), report.metrics.map(x => JSON.stringify(x)).join('\n') + '\n');
}
async function check(name, fn) {
  try {
    report.checks.push({ name, pass: true, value: await fn() });
    console.log(`PASS ${name}`);
  } catch (error) {
    report.checks.push({ name, pass: false, error: error.message });
    report.issues.push({ name, error: error.message });
    console.error(`FAIL ${name}: ${error.message}${[...(error.stack || '').matchAll(/check_browser\.cjs:(\d+)/g)].map(m => m[1]).slice(0, 3).join(' < ').replace(/^(?=.)/, ' at line ')}`);
  }
  // Keep one failed dialog assertion from contaminating unrelated checks.
  if (currentPage && !currentPage.isClosed()) {
    await currentPage.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())).catch(() => {});
  }
  save();
}
async function escapeSearch(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#search-dialog').open);
}
async function search(page) {
  await page.locator('.search-trigger').click();
  // The empty state lists the main navigation first, then the commands.
  assert.equal(await page.locator('.search-result:not([data-kind="action"])').count(), await page.locator('.desktop-nav a').count());
  assert.ok(await page.locator('.search-result[data-kind="action"]').count() >= 5);
  // A command named by the query leads the results.
  await page.locator('#site-search').fill('switch to');
  assert.match(await page.locator('.search-result').first().innerText(), /Switch to (dark|light) theme/);
  await page.locator('#site-search').fill('');
  await page.locator('[data-search-type="Post"]').click();
  await page.locator('#site-search').fill('zzzz-no-such-post');
  await page.locator('.search-empty button').click();
  assert.equal(await page.locator('[data-search-type="all"]').getAttribute('aria-pressed'), 'true');
  await page.locator('[data-search-type="Research"]').click();
  await page.locator('#site-search').fill('dexterous');
  assert.ok(await page.locator('.search-result[href$="#interest-dexterous-and-fine-manipulation"]').isVisible());
  await page.locator('[data-search-type="Project"]').click();
  await page.locator('#site-search').fill('hand');
  assert.ok(await page.locator('.search-result').count());
  await page.locator('#site-search').press('ArrowDown');
  assert.ok(await page.locator('.search-result').first().evaluate(el => el === document.activeElement));
  await page.locator('#site-search').fill('zzzz-no-such-project');
  assert.match(await page.locator('#search-results').innerText(), /No results/);
  await escapeSearch(page);
  await page.keyboard.press('Control+k');
  await page.waitForFunction(() => document.querySelector('#search-dialog').open);
  await escapeSearch(page);
}
async function homePortrait(page) {
  const hero = page.locator('.profile-section');
  const portrait = hero.locator('.profile-portrait img');
  assert.equal(await portrait.count(), 1);
  await portrait.evaluate(img => img.decode());
  const identity = await portrait.evaluate(img => ({
    file: new URL(img.currentSrc).pathname.split('/').pop(),
    alt: img.alt,
    link: img.closest('a')?.pathname,
  }));
  assert.match(identity.file, /^portrait(?:-\d+)?\.webp$/);
  assert.match(identity.alt, /Yu Han/i);
  assert.equal(identity.link, '/about/');
  const portraitCount = await hero.locator('img').evaluateAll(images =>
    images.filter(img => /\/portrait(?:-\d+)?\.webp$/.test(new URL(img.currentSrc || img.src).pathname)).length);
  assert.equal(portraitCount, 1, 'The hero contains a single portrait');

  const photograph = await portrait.boundingBox();
  const name = await hero.locator('h1').evaluate(heading => {
    const range = document.createRange();
    range.selectNodeContents(heading);
    const {right, top, bottom} = range.getBoundingClientRect();
    return {right, top, bottom};
  });
  assert.ok(photograph && photograph.width > 0 && photograph.height > 0);
  assert.ok(photograph.x >= name.right - 1, 'Portrait must sit to the right of the name');
  assert.ok(photograph.y < name.bottom && photograph.y + photograph.height > name.top,
    'Portrait and name must share a row');

  await portrait.click();
  await page.waitForURL(origin + '/about/');
  await page.goBack();
  await page.waitForURL(origin + '/');
}
// The Now line may pass behind the graduation label, but no column of it may show through the text.
async function timelineNote(page) {
  const note = page.locator('.trajectory-note');
  // Labels fade in once the chart itself is in view.
  await page.locator('.trajectory').evaluate(chart => chart.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.trajectory-note')).opacity === '1');
  const capture = (await note.screenshot()).toString('base64');
  const crossed = await page.evaluate(async source => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + source;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const accent = (x, y) => { const i = (y * image.width + x) * 4; return data[i + 2] - data[i] > 60; };
    return Array.from({ length: image.width }, (_, x) => x).filter(x => {
      let rows = 0;
      for (let y = 0; y < image.height; y += 1) rows += accent(x, y);
      return rows > image.height * .8;
    });
  }, capture);
  assert.deepEqual(crossed, [], 'The Now line crosses the graduation label');
}
/* The homepage is a first screen of sky with a name on it, one question, and a few ways on. The rest has pages of its own. */
async function homePage(page) {
  const { hero, window, ends } = await page.evaluate(() => { const part = document.querySelector('.profile-section'), { bottom } = part.getBoundingClientRect(); return { hero: bottom + scrollY, window: innerHeight, ends: Math.max(...[...part.querySelectorAll('.profile-links a, .profile-portrait')].map(e => e.getBoundingClientRect().bottom)) + scrollY }; });
  assert.ok(Math.abs(hero - window) < 2, `The first screen ends at ${hero} of ${window}`); assert.ok(ends < window - 24, `The way on ends at ${ends} of ${window}`);
  assert.equal(await page.locator('.home-page :is([data-project-url],[data-quick-trigger],video,canvas)').count(), 0);
  assert.equal(await page.locator('.home-question a').getAttribute('href'), '/research/#vision'); const question = await page.locator('.home-question h2').textContent(); assert.match(question, /\?$/);
  assert.equal(await page.locator('.profile-links a[href^="mailto:"]').getAttribute('href'),
    await page.locator('.home-contact a[href^="mailto:"]').getAttribute('href'));
  assert.ok(await page.locator('.profile-links a[download]').isVisible());
  await page.locator('.profile-primary-link').click();
  await page.waitForURL(origin + '/research/');
  // The directions and the whole demonstration of the first one are on the first screen. The cup stands at the end of the page, and its room is closed.
  const seen = await page.evaluate(() => ['.direction-tabs', '.direction-lead', '.insertion-view'].map(part => { const { top, bottom } = document.querySelector(part).getBoundingClientRect(); return { part, top, bottom }; }));
  for (const { part, top, bottom } of seen) assert.ok(top > 0 && bottom < page.viewportSize().height + 1, `${part} goes from ${top} to ${bottom}`);
  assert.equal(await page.locator('.cup-room').evaluate(room => room.open), false); assert.ok(await page.evaluate(() => { const cup = document.querySelector('.cup').getBoundingClientRect(), foot = document.querySelector('.site-footer').getBoundingClientRect(); return cup.top < foot.top && cup.bottom > foot.top && cup.bottom < foot.top + 20; }), 'The cup stands on the edge of the footer');
  await page.goBack(); await page.waitForURL(origin + '/');
  // The question leads straight into the room, and the way back out of it.
  await page.locator('.home-question a').click(); await page.waitForURL(origin + '/research/#vision'); await page.locator('.cup-room[open]').waitFor(); assert.equal(await page.locator('.cup-room h2').textContent(), question); assert.ok(await page.locator('.handover-view').isVisible());
  await page.goBack(); await page.waitForURL(origin + '/');
}

/* The handover, the robot arm and the hands need a graphics card. A browser without one shows their pictures and words
 * instead, so these check whichever of the two the browser gives, and then the pictures on their own. To check
 * the scenes themselves: BROWSER_EXECUTABLE=/path/to/full/chrome AUDIT_CHECKS=handover,cup,insertion,directions,switching. */
const desktop = { viewport: { width: 1440, height: 1000 } }, phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browserName !== 'firefox' };
const withoutGraphics = () => { delete window.WebGL2RenderingContext; };
function sceneVisits(browser, label, route, selector, result) {
  return async (name, options, init, run) => {
    const context = await browser.newContext({ ...options, colorScheme: 'dark' }), page = await context.newPage(), errors = [];
    page.setDefaultTimeout(20000);
    page.on('pageerror', error => errors.push(error.message));
    if (init) await page.addInitScript(init);
    try {
      await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
      const stage = page.locator(selector);
      await stage.scrollIntoViewIfNeeded();
      await page.locator(selector + ':is(.is-live,.is-still,.is-waiting)').waitFor();
      const live = await stage.evaluate(e => e.classList.contains('is-live'));
      result[name] = live ? 'live' : 'picture';
      await run(page, stage, live);
      await page.screenshot({ path: path.join(output, `${label}-${name}.png`) });
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  };
}
async function handover(browser) {
  const result = {}, visit = sceneVisits(browser, 'handover', '/research/#vision', '[data-handover]', result);
  const picture = async (page, stage) => {
    // The one in the colours of the page
    const poster = stage.locator('.handover-still[data-still="dark"] img');
    await poster.evaluate(image => image.decode());
    assert.ok(await poster.isVisible());
    assert.equal(await stage.locator('.handover-line').textContent(), 'It lets go when you take the weight.');
    assert.equal(await stage.locator('button:visible, .handover-trace:visible, .handover-note:visible').count(), 0, 'A picture has nothing to press');
  };
  /* Everything the scene went through while something was done to it. */
  const during = async (page, act, end) => {
    await page.evaluate(() => {
      const stage = document.querySelector('[data-handover]'); window.__watch?.disconnect(); window.__states = [];
      (window.__watch = new MutationObserver(() => window.__states.push(stage.dataset.state))).observe(stage, { attributes: true, attributeFilter: ['data-state'] });
    });
    await act();
    // Reached, not still there: on a busy machine the scene may have gone on by the time anybody looks.
    await page.waitForFunction(state => window.__states.includes(state), end);
    return page.evaluate(() => window.__states);
  };
  /* Three times a second to and fro, the way a visitor would shake a cup. */
  const shake = async (page, stage) => {
    const box = await stage.locator('.handover-grab').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2, start = Date.now();
    await page.mouse.move(x, y); await page.mouse.down();
    while (Date.now() - start < 1600) { await page.mouse.move(x + Math.sin((Date.now() - start) * .0188) * box.width * .5, y - 6); await page.waitForTimeout(8); }
    await page.mouse.up();
  };
  const scene = async (page, stage) => {
    const [take, tug] = await stage.locator('button').all(), grab = stage.locator('.handover-grab');
    const drag = async (x, y) => {
      const box = await grab.boundingBox(), from = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(...from); await page.mouse.down();
      for (let i = 1; i <= 20; i++) { await page.mouse.move(from[0] + x * box.height * i / 20, from[1] + y * box.height * i / 20); await page.waitForTimeout(30); }
    };
    assert.ok((await during(page, () => take.click(), 'free')).includes('lift'));
    assert.equal(await take.textContent(), 'Hand it back');
    await during(page, () => take.click(), 'hold');
    assert.equal(await take.textContent(), 'Take the cup');
    const pulled = await during(page, () => tug.click(), 'hold');
    assert.ok(pulled.includes('tug') && !pulled.includes('free'), `A pull sideways went through ${pulled}`);
    await during(page, () => drag(0, -.55), 'free'); await page.mouse.up();
    await shake(page, stage); assert.ok(!(await page.evaluate(() => window.__states)).includes('spill'), 'With reduced motion the water stays in the cup');
    await during(page, () => take.click(), 'hold');
    const aside = await during(page, () => drag(-.5, 0), 'tug'); await page.mouse.up();
    assert.ok(!aside.includes('free'), 'A drag sideways took the cup');
  };
  const either = (page, stage, live) => (live ? scene : picture)(page, stage);
  // Without motion nothing starts by itself, so the checks have the scene to themselves.
  await visit('desktop', { ...desktop, reducedMotion: 'reduce' }, null, either);
  await visit('phone', { ...phone, reducedMotion: 'reduce' }, null, async (page, stage, live) => {
    // For a moment a window can have no size at all, for example while it is being captured.
    await page.setViewportSize({ width: 1, height: 1 }); await page.waitForTimeout(100); await page.setViewportSize(phone.viewport);
    await stage.scrollIntoViewIfNeeded();
    await either(page, stage, live);
  });
  await visit('opening', desktop, null, async (page, stage, live) => {
    if (!live) return;
    const state = wanted => page.waitForFunction(wanted => document.querySelector('[data-handover]').dataset.state === wanted, wanted), lost = () => stage.evaluate(e => e.handover.story.water.lost * 1e6);
    await state('free'); await state('hold'); assert.equal(await lost(), 0, 'The opening spills nothing');
    // Closed, the room gives its memory back. Whoever takes the cup again finds the robot holding it, wherever it was before.
    const wide = () => stage.locator('.handover-view > canvas').evaluate(c => c.width); assert.ok(await wide() > 200); assert.equal(await stage.locator('.handover-still[data-still="dark"]').isVisible(), false);
    await during(page, () => stage.locator('button').first().click(), 'free'); await page.locator('.cup-close').click(); await page.locator('.cup-room:not([open])').waitFor({ state: 'attached' }); await page.waitForFunction(() => document.querySelector('.handover-view > canvas').width < 20);
    await page.locator('.cup').click(); await page.waitForFunction(() => { const room = document.querySelector('.cup-room'); return room.open && !room.matches('.is-moving'); }); assert.ok(await wide() > 200); await state('hold'); assert.equal(await stage.locator('button').first().textContent(), 'Take the cup');
    // Shaken, a full cup spills. Handed back, it fills up again.
    const take = stage.locator('button').first(); await during(page, () => take.click(), 'free'); await page.waitForTimeout(1500);
    await during(page, () => shake(page, stage), 'spill'); assert.ok(await lost() > 15, `Only ${await lost()} ml ran over`);
    await page.screenshot({ path: path.join(output, 'handover-spill.png') });
    const after = await during(page, () => take.click(), 'refill'); assert.ok(after.includes('back'), `The way back went through ${after}`);
    await state('hold'); assert.equal(await lost(), 0, 'The cup is full again');
  });
  await visit('without-graphics', desktop, withoutGraphics, async (page, stage, live) => { assert.equal(live, false); await picture(page, stage); });
  return result;
}

/* The cup at the end of the Research page and the room it opens: every way in, every way out, and changing one's mind on the way. */
async function cupRoom(browser) {
  const result = {}, visit = async (name, options, run) => {
    const context = await browser.newContext({ colorScheme: 'light', ...options }), page = await context.newPage(), errors = []; page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message));
    const now = () => page.evaluate(() => { const room = document.querySelector('.cup-room'), cup = document.querySelector('.cup'), { activeElement: focus } = document; return { open: room.open, hash: location.hash, away: getComputedStyle(cup.firstElementChild).visibility === 'hidden', covered: 'covered' in document.documentElement.dataset, focus: focus === cup ? 'cup' : room.contains(focus) ? 'room' : focus.localName, ring: focus.matches(':focus-visible'), y: Math.round(scrollY) }; });
    const open = async () => { await page.waitForFunction(() => { const room = document.querySelector('.cup-room'); return room.open && !room.matches('.is-moving') && location.hash === '#vision' && !room.getAnimations({ subtree: true }).some(part => part.playState === 'running'); }); const { away, covered, focus } = await now(); assert.deepEqual([away, covered, focus], [true, true, 'room'], 'The cup is in the room, and so is the focus'); };
    const shut = async () => { await page.waitForFunction(() => !document.querySelector('.cup-room').open && !location.hash); const { away, covered } = await now(); assert.deepEqual([away, covered], [false, false], 'The cup is back, and the page can be used again'); };
    const take = () => page.locator('.cup')[options.hasTouch ? 'tap' : 'click'](), down = () => page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    try { await page.goto(origin + '/research/', { waitUntil: 'load' }); await down(); await run({ page, now, open, shut, take, down }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); assert.deepEqual(errors, []); result[name] = 'every way in and out'; } finally { await context.close(); }
  };
  const ways = async ({ page, now, open, shut, take, down }) => {
    const { y } = await now(), beside = page.viewportSize().width < 600 ? [6, 420] : [10, 300];
    await take(); await open(); assert.equal((await now()).ring, false, 'Whoever points at things needs no ring around the cross'); await page.screenshot({ path: path.join(output, `cup-room-${page.viewportSize().width}.png`) });
    await page.keyboard.press('Escape'); await shut(); assert.deepEqual([(await now()).focus, (await now()).y], ['cup', y], 'The page is where it was');
    await page.goForward(); await open(); await page.goBack(); await shut();
    await take(); await open(); await page.locator('.cup-close').click(); await shut();
    await take(); await open(); await page.locator('.cup-words p').click(); await page.waitForTimeout(80); assert.ok((await now()).open, 'The words are part of the room'); await page.mouse.click(...beside); await shut();
    // Turned round before it has arrived, both ways.
    await take(); await page.waitForTimeout(120); await page.keyboard.press('Escape'); await shut();
    await take(); await open(); await page.keyboard.press('Escape'); await page.waitForTimeout(90); await page.goForward(); await open(); await page.goBack(); await shut();
    // By keyboard, and with the search, which closes the room and finds it again.
    await page.locator('.cup').focus(); await page.keyboard.press('Enter'); await open(); assert.ok((await now()).ring); await page.keyboard.press('Tab'); assert.equal((await now()).focus, 'room', 'The focus stays inside');
    await page.keyboard.press('Control+k'); await page.waitForFunction(() => document.querySelector('#search-dialog').open); await shut(); await page.locator('#site-search').fill('let go'); assert.equal(await page.locator('.search-result strong').first().textContent(), await page.locator('.cup-room h2').textContent());
    await page.keyboard.press('Enter'); await open(); await page.keyboard.press('Escape'); await shut();
    // The address opens it before the page has finished loading. Closed, it leaves the top of the page and a clean address.
    await page.goto('about:blank'); await page.goto(origin + '/research/#vision', { waitUntil: 'domcontentloaded' }); assert.ok((await now()).open); await page.waitForLoadState('load'); await open(); await page.reload({ waitUntil: 'load' }); await open(); await page.locator('.cup-close').click(); await shut(); assert.equal((await now()).y, 0);
  };
  await visit('desktop', { viewport: { width: 1440, height: 900 } }, ways); await visit('phone', phone, ways); await visit('without motion', { viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }, ways);
  // One thing at a time: while the room is open nothing below it moves or keeps its pictures, and the other way round.
  await visit('memory', desktop, async ({ page, open, shut, take }) => {
    await page.locator('[data-insertion]:is(.is-live,.is-still)').waitFor(); if (!await page.locator('[data-insertion].is-live').count()) return;
    const width = part => page.evaluate(part => document.querySelector(part).width, part), small = part => page.waitForFunction(part => document.querySelector(part).width < 20, part), arm = '.insertion-view canvas', hands = '.handover-view > canvas';
    assert.ok(await width(arm) > 200); await take(); await open(); await page.locator('[data-handover].is-live').waitFor(); await small(arm); assert.ok(await width(hands) > 200);
    await page.locator('.cup-close').click(); await shut(); await page.waitForFunction(part => document.querySelector(part).width > 200, arm); await small(hands);
  });
  return result;
}

/* A robot arm that learned to put a peg in a hole. Whatever is tried here is tried with a real pointer, finger or keyboard. */
async function insertion(browser) {
  const result = {}, visit = sceneVisits(browser, 'insertion', '/research/', '[data-insertion]', result), below = page => page.locator('.insertion-more');
  /* The close-up and the curve are folded away until somebody asks for them. */
  const unfold = async page => {
    const button = page.locator('.direction-closer'); if (await button.getAttribute('aria-expanded') === 'false') { assert.equal(await below(page).locator('.insertion-cut:visible, table:visible').count(), 0); await button.click(); }
    await page.waitForFunction(() => { const more = document.querySelector('.insertion-more'); return getComputedStyle(more).opacity === '1' && more.offsetHeight > 400; });
  };
  const picture = async (page, stage) => {
    const more = below(page); await unfold(page);
    // One picture of the arm and one of the hole, in the colours of the page
    for (const [part, view] of [[stage, '.insertion-view'], [more, '.insertion-cut']]) {
      const shown = part.locator(`${view} .direction-still[data-still="dark"] img`); await shown.scrollIntoViewIfNeeded(); await shown.evaluate(image => image.decode()); assert.ok(await shown.isVisible());
      assert.equal(await part.locator(`${view} .direction-still img:visible`).count(), 1);
    }
    const waiting = await stage.evaluate(e => e.classList.contains('is-waiting')); assert.equal(await stage.locator('.direction-controls button:visible, .direction-play:visible').count(), waiting ? 3 : 0, 'A picture has nothing to press, unless it can start');
    assert.equal(await more.locator('.insertion-marker:visible').count(), 0);
    assert.ok(await more.locator('.insertion-plot svg').isVisible()); assert.ok(await more.locator('table tbody tr').count() > 12);
  };
  const read = (stage, what) => stage.evaluate((stage, what) => new Function('live', `return ${what}`)(stage.live), what);
  const until = (page, what, value) => page.waitForFunction(({ what, value }) => new Function('live', 'value', `return ${what}`)(document.querySelector('[data-insertion]').live, value), { what, value });
  /* Where something in the scene is on the page */
  const spot = (stage, what) => stage.evaluate((stage, what) => { const { live } = stage, box = stage.querySelector('.insertion-view').getBoundingClientRect(), [x, y] = live.near.project(new Function('live', `return ${what}`)(live)); return { x: box.left + x * box.width, y: box.top + y * box.height }; }, what);
  const block = 'live.task.board.map((v, i) => v + [-.03, .045, 0][i])', wrist = '[12, 13, 14].map(i => live.arm.world[live.arm.body("link7")][i])';
  const framed = async (page, stage) => {
    const { points, words, wide } = await stage.evaluate(stage => {
      const { arm, near, task } = stage.live, box = stage.querySelector('.insertion-view').getBoundingClientRect(), copy = stage.querySelector('.direction-copy').getBoundingClientRect(), all = arm.world.map(m => [m[12], m[13], m[14]]);
      for (const x of [-.12, .12]) for (const y of [-.055, .055]) all.push([task.board[0] + x, task.board[1] + y, 0], [task.board[0] + x, task.board[1] + y, .04]);
      return { points: all.map(p => near.project(p)), words: (copy.right - box.left) / box.width, wide: innerWidth > 760 };
    });
    points.forEach(([x, y]) => assert.ok(x > .03 && x < .97 && y > .03 && y < .99, `A part of the arm or the block is at ${x.toFixed(2)}, ${y.toFixed(2)}`));
    if (wide) assert.ok(Math.min(...points.map(p => p[0])) > words - .02, 'The arm stands in front of the words');
  };

  await visit('desktop', desktop, null, async (page, stage, live) => {
    if (!live) { await picture(page, stage); return; }
    const more = below(page); await framed(page, stage); await until(page, 'live.tally.won > 0');
    // The tightest hole, chosen with the keyboard
    const gap = stage.locator('[name=gap]'); await gap.first().focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); assert.ok(await gap.nth(2).isChecked()); await until(page, 'live.task.hole === 2');
    // Drag the block. The arm goes after it and still gets the peg in.
    let at = await spot(stage, block); const start = await read(stage, 'live.task.board'), won = await read(stage, 'live.tally.won');
    await page.mouse.move(at.x, at.y); assert.equal(await stage.locator('.insertion-view').getAttribute('data-over'), 'board'); await page.mouse.down(); await page.mouse.move(at.x + 70, at.y - 24, { steps: 12 }); await page.mouse.up();
    await until(page, 'Math.hypot(live.task.board[0] - value[0], live.task.board[1] - value[1]) > .04', start); await until(page, 'live.tally.won > value', won);
    // Hold the arm by its wrist and pull. It gives way, and nothing of the pull is left afterwards.
    at = await spot(stage, wrist); await page.mouse.move(at.x, at.y); assert.equal(await stage.locator('.insertion-view').getAttribute('data-over'), 'arm'); await page.mouse.down(); await page.mouse.move(at.x - 80, at.y - 10, { steps: 10 });
    await until(page, 'Math.hypot(...live.task.push) > 12'); assert.ok(await stage.locator('.insertion-push.is-on').count()); await page.screenshot({ path: path.join(output, 'insertion-pull.png') }); await page.mouse.up(); await until(page, 'Math.hypot(...live.task.s.ext) < .1');
    // A click on a hole asks for that one.
    await until(page, 'Math.hypot(live.task.s.hv[0], live.task.s.hv[1]) < .001'); at = await spot(stage, 'live.task.board.map((v, i) => v + [.07, 0, 0][i])'); await page.mouse.click(at.x, at.y); assert.ok(await gap.first().isChecked()); await until(page, 'live.task.hole === 0');
    // The hole has a renderer of its own, which nobody pays for before they take the closer look.
    assert.equal(await read(stage, 'live.far'), null); await unfold(page); await until(page, 'live.far'); await page.locator('.insertion-cut.is-ready').waitFor();
    // Less practice, first with the pointer, then with the keyboard. Before any practice nothing works.
    await more.locator('.insertion-plot').scrollIntoViewIfNeeded(); const plot = await more.locator('.insertion-plot').boundingBox(), marker = more.getByRole('slider'); await page.mouse.move(plot.x + plot.width - 1, plot.y + 60); await page.mouse.down(); await page.mouse.move(plot.x + plot.width * .3, plot.y + 60, { steps: 12 }); await page.mouse.up();
    const some = +await marker.getAttribute('aria-valuenow'), most = +await marker.getAttribute('aria-valuemax'); assert.ok(some > most * .1 && some < most * .5, `${some} of ${most} hours`); await marker.press('ArrowRight'); assert.ok(+await marker.getAttribute('aria-valuenow') > some);
    await marker.press('Home'); assert.equal(await marker.getAttribute('aria-valuenow'), '0'); assert.match(await marker.getAttribute('aria-valuetext'), / 0% /); assert.equal(await more.locator('[data-won="touch"]').textContent(), '0%');
    await marker.press('End'); await more.locator('[name=sense][value=camera]').check({ force: true }); assert.equal(await read(stage, 'live.task.touch'), false); assert.equal(await more.getAttribute('data-sense'), 'camera');
    // The two buttons do the same as dragging, and the third stops everything.
    const before = await read(stage, 'live.task.want'); await stage.getByRole('button', { name: 'Move the block' }).click(); assert.notDeepEqual(await read(stage, 'live.task.want'), before);
    await stage.getByRole('button', { name: 'Push the arm' }).click(); await until(page, 'Math.hypot(...live.task.push) > 5');
    await stage.getByRole('button', { name: 'Pause the arm' }).click(); const frozen = await read(stage, 'live.task.s.p'); await page.waitForTimeout(300); assert.deepEqual(await read(stage, 'live.task.s.p'), frozen); await stage.getByRole('button', { name: 'Run the arm' }).click(); await until(page, 'live.task.s.p[0] !== value', frozen[0]);
  });
  await visit('phone', phone, null, async (page, stage, live) => {
    if (!live) { await picture(page, stage); return; }
    const more = below(page), track = page.locator('.direction-track'); await framed(page, stage); assert.equal(await stage.locator('.insertion-view').evaluate(e => getComputedStyle(e).touchAction), 'manipulation', 'The page and the stage move where the arm is'); if (browserName !== 'chromium') return;
    const session = await page.context().newCDPSession(page), touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    const at = await spot(stage, block), start = await read(stage, 'live.task.board'); await touch('touchStart', at); for (let i = 1; i <= 8; i++) await touch('touchMove', { x: at.x + i * 7, y: at.y }); await until(page, 'Math.hypot(live.task.board[0] - value[0], live.task.board[1] - value[1]) > .03', start); await touch('touchEnd'); assert.equal(await track.evaluate(e => e.scrollLeft), 0, 'A finger on the block moves the block, not the stage');
    await unfold(page); const plot = more.locator('.insertion-plot'); await plot.scrollIntoViewIfNeeded(); const box = await plot.boundingBox(); await touch('touchStart', { x: box.x + box.width - 2, y: box.y + 60 }); for (let i = 1; i <= 10; i++) await touch('touchMove', { x: box.x + box.width * (1 - i * .07), y: box.y + 60 }); await touch('touchEnd'); assert.ok(+await more.getByRole('slider').getAttribute('aria-valuenow') < .5 * +await more.getByRole('slider').getAttribute('aria-valuemax'));
  });
  /* People who asked for less motion or less data get the pictures, and the scene once they press play. */
  const asked = name => async (page, stage) => {
    if (await stage.evaluate(e => e.classList.contains('is-still'))) return;
    const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').some(entry => /insertion\/live|arm\.bin|policies\.bin/.test(entry.name)));
    await page.waitForTimeout(700); assert.equal(await fetched(), false, 'The scene was fetched although nobody asked'); await picture(page, stage);
    // Any of the buttons starts it, and then does what it says.
    await stage.getByRole('button', { name }).click(); await page.locator('[data-insertion]:is(.is-live,.is-still)').waitFor(); assert.ok(await fetched());
    if (name === 'Move the block' && await stage.evaluate(e => e.classList.contains('is-live'))) await until(page, 'Math.hypot(live.task.board[0] - .5, live.task.board[1] - .02) > .04');
  };
  await visit('calm', { ...desktop, reducedMotion: 'reduce' }, null, asked('Move the block'));
  await visit('save-data', desktop, () => { Object.defineProperty(navigator, 'connection', { value: { saveData: true } }); }, asked('Run the arm'));
  await visit('without-graphics', desktop, withoutGraphics, async (page, stage, live) => { assert.equal(live, false); await picture(page, stage); });
  return result;
}

/* The other directions: a hand that a camera and a wristband read and a robot's hand repeats, and a film. */
async function directions(browser) {
  const result = {}, visit = sceneVisits(browser, 'hands', '/research/#interest-human-manipulation-data', '[data-hands]', result);
  const picture = async (page, stage) => {
    const shown = stage.locator('.direction-still[data-still="dark"] img'); await shown.scrollIntoViewIfNeeded(); await shown.evaluate(image => image.decode()); assert.ok(await shown.isVisible()); assert.equal(await stage.locator('.direction-still img:visible').count(), 1);
    const waiting = await stage.evaluate(e => e.classList.contains('is-waiting')); assert.equal(await stage.locator('.direction-play:visible').count(), waiting ? 1 : 0, 'A picture has nothing to press, unless it can start');
  };
  const until = (page, what, value) => page.waitForFunction(({ what, value }) => { const { live } = document.querySelector('[data-hands]'); return new Function('hands', 'live', 'value', `return ${what}`)(live.hands, live, value); }, { what, value });
  /* Where a part of one of the person's fingers is on the page, thumb first */
  const spot = (stage, finger) => stage.evaluate((stage, finger) => { const { hands, scene } = stage.live, box = stage.querySelector('.direction-view').getBoundingClientRect(), [a, b] = hands.fingers()[finger], [x, y] = scene.project(a.map((v, i) => v + (b[i] - v) * .6)); return { x: box.left + x * box.width, y: box.top + y * box.height }; }, finger);
  /* Both hands are in the picture, one on each side, and neither stands in front of the words. */
  const framed = async stage => {
    const { person, robot, words, wide } = await stage.evaluate(stage => { const { scene } = stage.live, box = stage.querySelector('.direction-view').getBoundingClientRect(), copy = stage.querySelector('.direction-copy').getBoundingClientRect(); return { person: scene.landmarks().map(p => scene.project(p)), robot: scene.fingertips().map(p => scene.project(p)), words: (copy.right - box.left) / box.width, wide: innerWidth > 760 }; });
    assert.deepEqual([person.length, robot.length], [21, 5]); for (const [x, y] of [...person, ...robot]) assert.ok(x > .01 && x < .99 && y > .01 && y < 1.02, `A finger is at ${x.toFixed(2)}, ${y.toFixed(2)}`); const left = person.map(p => p[0]);
    assert.ok(Math.max(...left) < Math.min(...robot.map(p => p[0])) - .1, 'There is room for the lines between the hands'); if (wide) assert.ok(Math.min(...left) > words - .01, 'A hand stands in front of the words');
  };
  const both = 'hands.band && hands.eye && hands.shown.band > .98 && hands.shown.camera > .98', none = '!hands.band && !hands.eye && hands.shown.band < .02 && hands.shown.camera < .02';

  await visit('desktop', desktop, null, async (page, stage, live) => {
    if (!live) { await picture(page, stage); return; }
    // The camera and the wristband read the hand together from the start, and it goes on by itself.
    const [camera, band] = await stage.locator('[name=sensor]').all(); assert.ok(await camera.isChecked() && await band.isChecked()); await until(page, both); await page.waitForFunction(() => document.querySelector('[data-hands]').live.ink.name); await framed(stage); const first = await stage.evaluate(e => e.live.hands.cue); await until(page, 'hands.cue !== value', first);
    assert.ok(await page.getByText('Nothing here is measured.').isVisible(), 'It says that nothing here was measured'); await page.screenshot({ path: path.join(output, 'hands-both.png') });
    // A finger the pointer touches bends, and the robot bends the same one.
    for (const finger of [1, 2]) { const at = await spot(stage, finger); await page.mouse.move(at.x, at.y, { steps: 4 }); await until(page, 'hands.reached[value] > .55 && hands.reached[4] < .3', finger); assert.ok(await stage.locator('.direction-view.is-over').count()); await until(page, `hands.robot.joints[${[4, 7, 11, 15, 20][finger]}] > .6`); await page.mouse.move(8, 8); await until(page, 'hands.touched === 0 && hands.reached[value] < .1', finger); }
    // Each sensor can be switched off, and comes back. Without both the robot lets its fingers rest, whatever the person does.
    await camera.uncheck({ force: true }); await until(page, '!hands.eye && hands.band && hands.shown.camera < .02 && hands.shown.band > .98'); await band.uncheck({ force: true }); await until(page, none); const rest = await page.evaluate(async () => [...(await import('/assets/js/hands/poses.js')).ROBOTS.rest]), resting = 'value.every((v, i) => Math.abs(hands.robot.joints[i] - v) < .03)'; await until(page, resting, rest);
    const shown = await stage.evaluate(e => e.live.hands.cue); await until(page, 'hands.cue !== value', shown); await page.waitForTimeout(1100); await until(page, resting, rest); await camera.check({ force: true }); await until(page, '!hands.band && hands.eye && hands.shown.camera > .98 && hands.shown.band < .02'); await band.check({ force: true }); await until(page, both);
    await stage.getByRole('button', { name: 'Pause the hands' }).click(); const clock = await stage.evaluate(e => e.live.hands.clock); await page.waitForTimeout(300); assert.equal(await stage.evaluate(e => e.live.hands.clock), clock); await stage.getByRole('button', { name: 'Run the hands' }).click(); await until(page, 'hands.clock > value', clock);
    // Out of sight, at the end of the page in a low window, both canvases give their memory back and the picture stands in. On the way back they are there before they can be seen.
    const sizes = () => stage.locator('canvas').evaluateAll(all => all.map(c => c.width)); await page.setViewportSize({ width: 1440, height: 360 }); await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, document.documentElement.scrollHeight); }); await page.locator('[data-hands].is-asleep').waitFor(); assert.ok(Math.max(...await sizes()) < 20); await stage.scrollIntoViewIfNeeded(); await page.locator('[data-hands]:not(.is-asleep)').waitFor(); assert.ok(Math.min(...await sizes()) > 200);
  });
  await visit('phone', phone, null, async (page, stage, live) => {
    if (!live) { await picture(page, stage); return; }
    await until(page, both); await framed(stage); if (browserName !== 'chromium') return; await stage.locator('.direction-view').scrollIntoViewIfNeeded();
    const session = await page.context().newCDPSession(page), at = await spot(stage, 2); await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); await until(page, 'hands.reached[2] > .55'); await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await until(page, 'hands.touched === 0 && hands.reached[2] < .1');
  });
  await visit('calm', { ...desktop, reducedMotion: 'reduce' }, null, async (page, stage) => {
    if (await stage.evaluate(e => e.classList.contains('is-still'))) return; await page.waitForTimeout(600); assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => /hands\/live/.test(entry.name))), false, 'The scene was fetched although nobody asked'); await picture(page, stage);
    await stage.locator('[name=sensor][value=band]').uncheck({ force: true }); await page.locator('[data-hands]:is(.is-live,.is-still)').waitFor(); if (await stage.evaluate(e => e.classList.contains('is-live'))) await until(page, '!hands.sensors.band && !hands.band && hands.eye');
  });
  await visit('without-graphics', desktop, withoutGraphics, async (page, stage, live) => { assert.equal(live, false); await picture(page, stage); });

  /* The film needs no graphics card, only a browser that can play it. */
  const context = await browser.newContext({ ...desktop }), page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(15000);
  try {
    await page.goto(origin + '/research/#interest-agentic-robot-systems', { waitUntil: 'load' }); const stage = page.locator('[data-instruct].is-ready'), film = stage.locator('video'); await stage.scrollIntoViewIfNeeded(); assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => /quadruped-demo\.mp4/.test(entry.name))), false, 'The film was fetched before anybody asked for it');
    const say = stage.getByRole('button', { name: 'Stand up' }); await say.click(); assert.equal(await say.getAttribute('aria-pressed'), 'true'); await stage.locator('.direction-steps li.is-on').first().waitFor();
    const plays = await film.evaluate(v => v.canPlayType('video/mp4; codecs="avc1.42E01E"') !== ''); result.film = plays ? 'plays' : 'cannot play here';
    if (plays) { await page.waitForFunction(() => { const v = document.querySelector('[data-instruct] video'); return !v.paused && v.currentTime > 3.3; }); await page.waitForFunction(() => document.querySelector('[data-instruct] video').paused); const at = await film.evaluate(v => v.currentTime), [from, to] = await say.evaluate(b => [+b.dataset.from, +b.dataset.to]); assert.ok(at >= to - .05 && at < to + .2, `It stopped at ${at}, not ${to}`); assert.ok(from < to); assert.equal(await say.getAttribute('aria-pressed'), 'false'); assert.equal(await stage.locator('.direction-steps li.is-on').count(), 0); }
    else { await page.waitForFunction(() => document.querySelector('[data-instruct] video').controls); }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
  return result;
}

/* The directions share one stage. Names, arrows, keys, a trackpad or a finger move it, and everything around it follows. */
async function switching(browser) {
  const NAMES = ['Dexterous and fine manipulation', 'Human manipulation data', 'Agentic robot systems'], END = NAMES.length - 1, result = {};
  const visit = async (options, hash, run) => {
    const context = await browser.newContext(options), page = await context.newPage(), errors = []; page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message));
    try { await page.goto(origin + '/research/' + hash, { waitUntil: 'load' }); await page.locator('.direction-tabs.is-ready').waitFor(); await run(page); assert.deepEqual(errors, []); } finally { await context.close(); }
  };
  /* Waits until the stage rests on a direction and its name is in sight. Then everything has to agree about which one it is:
   * the note below it, and the closer look, which belongs to the arm and is there once somebody asked for it. */
  const rests = async (page, index, address = true) => {
    await page.waitForFunction(({ index, address }) => {
      const track = document.querySelector('.direction-track'), more = document.querySelector('.insertion-more'), open = !index && document.querySelector('.direction-closer').getAttribute('aria-expanded') === 'true', notes = [...document.querySelectorAll('.direction-notes > *')].map(note => +getComputedStyle(note).opacity); const tab = document.querySelectorAll('.direction-tabs [role=tab]')[index], name = tab.getBoundingClientRect(), row = tab.parentElement.getBoundingClientRect(), pill = document.querySelector('.direction-pill').getBoundingClientRect();
      return !track.classList.contains('is-gliding') && Math.abs(track.children[index].getBoundingClientRect().left - track.getBoundingClientRect().left) < 1 && tab.getAttribute('aria-selected') === 'true' && name.left >= row.left - 1 && name.right <= row.right + 1 && ['left', 'right', 'top', 'bottom'].every(side => Math.abs(pill[side] - name[side]) <= 1) && notes.every((seen, i) => seen === +(i === index)) && (open ? more.offsetHeight > 400 && getComputedStyle(more).opacity === '1' : more.offsetHeight < 1 && getComputedStyle(more).visibility === 'hidden') && (!address || location.hash.slice(1) === track.children[index].id);
    }, { index, address }).catch(async () => { const now = await page.evaluate(() => { const track = document.querySelector('.direction-track'), more = document.querySelector('.insertion-more'); const box = part => { const { left, right } = document.querySelector(part).getBoundingClientRect(); return [left, right].map(Math.round); }; return { chosen: document.querySelector('.direction-tabs [aria-selected="true"]').textContent, hash: location.hash, at: track.scrollLeft, wide: track.clientWidth, track: track.className, row: box('.direction-tabs'), name: box('.direction-tabs [aria-selected="true"]'), pill: box('.direction-pill'), notes: [...document.querySelectorAll('.direction-notes > *')].map(note => getComputedStyle(note).opacity), below: [more.offsetHeight, getComputedStyle(more).visibility, getComputedStyle(more).opacity] }; }); throw new Error(`The stage does not come to rest on ${NAMES[index]}: ${JSON.stringify(now)}`); });
    const seen = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('.direction-tabs [role=tab]')], slides = [...document.querySelector('.direction-track').children], arrows = [...document.querySelectorAll('.direction-arrows button')];
      return { chosen: tabs.filter(tab => tab.getAttribute('aria-selected') === 'true').map(tab => tab.textContent), reached: tabs.filter(tab => tab.tabIndex === 0).map(tab => tab.textContent), open: slides.filter(slide => !slide.inert).map(slide => slide.querySelector('h3').textContent), arrows: arrows.map(arrow => [arrow.getAttribute('aria-disabled'), arrow.getAttribute('aria-label')]), wide: document.documentElement.scrollWidth - innerWidth };
    });
    for (const list of [seen.chosen, seen.reached, seen.open]) assert.deepEqual(list, [NAMES[index]]);
    assert.deepEqual(seen.arrows, [[String(index === 0), index ? `Previous: ${NAMES[index - 1]}` : 'Previous direction'], [String(index === END), index < END ? `Next: ${NAMES[index + 1]}` : 'Next direction']]);
    assert.ok(seen.wide <= 0, 'The page became wider than the screen');
  };
  /* Where the stage is, picture by picture, while something moves it. */
  const travel = (page, act, ms = 1400) => page.evaluate(({ act, ms }) => new Promise(done => { const track = document.querySelector('.direction-track'), places = [], start = performance.now(); new Function(act)(); const look = now => { places.push(track.scrollLeft); if (now - start < ms) requestAnimationFrame(look); else done(places); }; requestAnimationFrame(look); }), { act, ms });
  const next = "document.querySelector('.direction-arrows button:last-child').click();", back = "document.querySelector('.direction-arrows button').click();", tab = (page, i) => page.locator('.direction-tabs [role=tab]').nth(i), voice = page => page.locator('.directions [role=status]');

  await visit(desktop, '', async page => {
    await rests(page, 0, false); assert.equal(new URL(page.url()).hash, '', 'Nobody moved, so the address stays as it was'); const pages = await page.evaluate(() => history.length);
    // An arrow lets it glide there: always forwards, and never too far.
    const way = await travel(page, next), last = way.at(-1); await rests(page, 1); way.forEach((x, i) => assert.ok(x <= last + 1 && x >= (way[i - 1] ?? 0) - 1, `It went from ${way[i - 1]} to ${x} on its way to ${last}`)); assert.ok(new Set(way.map(Math.round)).size > 4, 'It glides'); assert.equal(await voice(page).textContent(), 'Human manipulation data, 2 of 3');
    // Two quick presses count twice. Whoever changes their mind half way is taken back from there.
    await travel(page, back, 900); await travel(page, `${next} setTimeout(() => { ${next} }, 120);`); await rests(page, 2); const turned = await travel(page, `${back} setTimeout(() => { ${next} }, 160);`); await rests(page, 2); assert.ok(Math.max(...turned.map((x, i) => Math.abs(x - (turned[i - 1] ?? x)))) < last * .4, 'It does not jump when it turns round');
    // Names and keys
    await tab(page, END).click(); await rests(page, END); await page.keyboard.press('ArrowRight'); await rests(page, 0); await page.keyboard.press('End'); await rests(page, END); await page.keyboard.press('ArrowLeft'); await rests(page, 1); assert.equal(await page.evaluate(() => document.activeElement.textContent), NAMES[1]); await page.keyboard.press('Home'); await rests(page, 0);
    // A wheel turned sideways moves the stage by one, however far it is turned, and turned downwards it moves the page.
    const box = await page.locator('.direction-track').boundingBox(); await page.mouse.move(box.x + box.width * .4, box.y + 60); for (let i = 0; i < 4; i++) { await page.mouse.wheel(120, 0); await page.waitForTimeout(30); } await rests(page, 1); await page.mouse.wheel(120, 0); await rests(page, 2); await page.mouse.wheel(-120, 0); await rests(page, 1); const down = await page.evaluate(() => scrollY); await page.mouse.wheel(0, 240); await page.waitForFunction(down => scrollY > down + 60, down); await rests(page, 1);
    // An old address, a link away and back, and nothing to press twice on the way back
    await page.evaluate(() => { location.hash = '#interest-embodied-intelligence'; }); await rests(page, 2); await page.evaluate(() => { location.hash = '#interest-multimodal-sensing'; }); await rests(page, 1); await page.locator('#interest-human-manipulation-data .direction-links a').first().click(); await page.waitForURL('**/projects/monocular-hand-control/'); await page.goBack(); await page.locator('.direction-tabs.is-ready').waitFor(); await rests(page, 1); assert.ok(await page.evaluate(() => history.length) <= pages + 4, 'Moving the stage adds nothing to the history');
    // On paper everything is there, whichever direction was shown. Afterwards it still is.
    await page.emulateMedia({ media: 'print' }); await page.waitForTimeout(200); assert.equal(await page.locator('.direction h3:visible').count(), 3); assert.equal(await page.locator('.direction-note h3:visible').count(), 3); assert.ok(await page.locator('.insertion-plot svg').isVisible()); await page.emulateMedia({ media: 'screen' }); await rests(page, 1);
    for (const width of [1024, 768, 390, 320, 1440]) { await page.setViewportSize({ width, height: 900 }); await rests(page, 1); }
    // For a picture of something taller than the window, a browser makes the page narrow and wide again at once.
    if (browserName === 'chromium') { await page.setViewportSize({ width: 1440, height: 420 }); await page.locator('.direction-track').screenshot(); await page.waitForTimeout(300); await rests(page, 1); await page.setViewportSize({ width: 1440, height: 900 }); await rests(page, 1); }
    // It arrives where it should although the window changes on the way.
    for (const [i, width] of [[2, 1000], [0, 420], [1, 1440]]) { await tab(page, i).evaluate(name => name.click()); await page.waitForTimeout(120); await page.setViewportSize({ width, height: 900 }); await rests(page, i); }
    // A press that comes right after a movement counts, and the movement before it does not take it back.
    await travel(page, `document.querySelector('.direction-track').scrollLeft -= 3; setTimeout(() => document.querySelector('.direction-tabs a').click(), 60);`); await rests(page, 0);
    // A scene that nobody can see gives its memory back.
    const arm = page.locator('[data-insertion]'); await tab(page, 0).click(); await rests(page, 0); await page.locator('[data-insertion]:is(.is-live,.is-still)').waitFor(); result.arm = await arm.evaluate(e => e.classList.contains('is-live')) ? 'live' : 'picture'; if (result.arm === 'live') { await tab(page, 1).click(); await rests(page, 1); await page.locator('[data-insertion].is-asleep').waitFor(); await tab(page, 0).click(); await page.locator('[data-insertion]:not(.is-asleep)').waitFor(); await rests(page, 0); }
  });
  // The closer look opens with its button, which then closes it, and it goes away with the arm. An address inside it opens it, too.
  await visit(desktop, '', async page => {
    const button = page.locator('.direction-closer'), more = page.locator('.insertion-more'); assert.equal(await button.textContent().then(words => words.trim()), 'Take a closer look'); await rests(page, 0, false); await button.click(); await rests(page, 0, false); assert.equal(await button.getAttribute('aria-expanded'), 'true'); assert.equal(await button.textContent().then(words => words.trim()), 'Show less');
    await page.waitForFunction(() => { const button = document.querySelector('.direction-closer').getBoundingClientRect(), tiles = document.querySelector('.insertion-tiles').getBoundingClientRect(); return button.top >= 0 && (tiles.top < innerHeight * .4 || tiles.bottom <= innerHeight); });
    await tab(page, 1).click(); await rests(page, 1); assert.equal(await more.getByRole('slider').isVisible(), false); await tab(page, 0).click(); await rests(page, 0); assert.ok(await more.locator('.insertion-plot svg').isVisible()); await button.click(); await rests(page, 0); assert.equal(await button.getAttribute('aria-expanded'), 'false'); assert.equal(await more.locator('svg:visible').count(), 0);
  });
  await visit(desktop, '#closer-look', async page => { await rests(page, 0, false); assert.equal(await page.locator('.direction-closer').getAttribute('aria-expanded'), 'true'); });
  // Only what is shown is fetched, and what flies past stays a picture.
  await visit(desktop, '', async page => { await page.waitForTimeout(600); const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname).filter(name => /hands\/live/.test(name))); assert.deepEqual(await fetched(), []); await tab(page, END).click(); await rests(page, END); assert.deepEqual(await fetched(), [], 'The hands were fetched although nobody looked at them'); });
  await visit({ ...desktop, reducedMotion: 'reduce' }, '#interest-force-aware-robot-learning', async page => { await rests(page, 0, false); const way = await travel(page, next, 500); await rests(page, 1); assert.equal(new Set(way.map(Math.round)).size, 1, `Without motion it is there at once: ${way.slice(0, 8)}`); });
  await visit(phone, '#interest-human-sensing', async page => {
    await rests(page, 1); assert.equal(await page.locator('.direction-arrows button:visible').count(), 0); for (const i of [0, 2]) { await tab(page, i).click(); await rests(page, i); } if (browserName !== 'chromium') return;
    // A finger: from the words, from the picture, and down the page
    const session = await page.context().newCDPSession(page), swipe = async (part, xDistance, yDistance = 0) => { const box = await page.locator(`.direction:not([inert]) ${part}`).boundingBox(); await session.send('Input.synthesizeScrollGesture', { x: 195, y: Math.round(box.y + box.height / 2), xDistance, yDistance, speed: 1200, gestureSourceType: 'touch', preventFling: false }); };
    await page.locator('.direction:not([inert]) .direction-lead').scrollIntoViewIfNeeded(); await swipe('.direction-lead', 130); await rests(page, 1); await swipe('.direction-lead', 130); await rests(page, 0); await swipe('.direction-lead', 130); await rests(page, 0); await swipe('.direction-lead', -130); await rests(page, 1);
    const down = await page.evaluate(() => scrollY); await swipe('.direction-lead', 0, -160); await page.waitForFunction(down => scrollY > down + 60, down); await rests(page, 1); await swipe('.direction-view', -130); await rests(page, 2);
  });
  return result;
}

async function projectPreview(page) {
  await page.goto(origin + '/projects/');
  const rows = page.locator('.project-card:visible:has([data-quick-trigger])');
  const titles = await rows.locator('.project-card-title').allTextContents();
  const trigger = rows.first().locator('[data-quick-trigger]');
  await trigger.click();
  const dialog = page.locator('#quick-look[open]');
  const title = dialog.locator('h2');
  assert.equal(await title.textContent(), titles[0]);
  assert.ok(await dialog.locator('.quick-track img').first().getAttribute('alt'));
  await page.keyboard.press('ArrowLeft');
  assert.equal(await title.textContent(), titles.at(-1));
  await dialog.locator('[data-quick-next]').click();
  assert.equal(await title.textContent(), titles[0]);
  assert.equal(await dialog.locator('.quick-project-link').getAttribute('href'),
    await rows.first().locator('.project-card-title a').getAttribute('href'));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement.matches('[data-quick-trigger]'));
  await page.locator('[data-filter="software"]').click();
  await trigger.click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await title.textContent(), await rows.nth(1).locator('.project-card-title').textContent());
  assert.equal(await dialog.locator('.quick-project-link').getAttribute('href'),
    await rows.nth(1).locator('.project-case-link').getAttribute('href'));
  await page.keyboard.press('Escape');
}
// Chromium touch events exercise implicit capture on the image and its transfer
// to the preview, which manually dispatched PointerEvents cannot reproduce.
async function swipePreview(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.goto(origin + '/projects/');
    const client = await context.newCDPSession(page);
    const preview = page.locator('#quick-look');
    const track = preview.locator('.quick-track');
    const titles = await page.locator('.project-card:has([data-quick-trigger]) .project-card-title').allTextContents();
    await page.locator('[data-quick-trigger]').first().tap();
    await preview.evaluate(panel => Promise.all(panel.getAnimations().map(animation => animation.finished)));
    const bounds = await track.boundingBox();
    const y = Math.round(bounds.y + bounds.height / 2);
    const touch = (type, x) => client.send('Input.dispatchTouchEvent', {
      type: 'touch' + type, touchPoints: x == null ? [] : [{ x, y }],
    });
    for (const reduce of [false, true]) {
      await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
      for (const [start, dx, release, index] of [[315,-175,'End',1], [70,175,'Cancel',1], [70,175,'End',0]]) {
        await touch('Start', start);
        for (let i = 1; i <= 7; i++) await touch('Move', start + dx * i / 7);
        const displacement = await track.evaluate(node => new DOMMatrix(getComputedStyle(node).transform).m41);
        assert.ok(reduce ? !displacement : Math.abs(displacement - dx) < 36, 'Preview should follow the drag unless motion is reduced');
        await touch(release);
        await page.waitForFunction(() => document.querySelector('.quick-track').children.length === 1);
        assert.equal(await preview.locator('h2').textContent(), titles[index]);
        assert.ok(Math.abs((await track.boundingBox()).y - bounds.y) < 1, 'Captions must not move the picture');
      }
    }
    await preview.locator('[data-quick-close]').tap();
    await preview.waitFor({ state: 'hidden' });
  } finally { await context.close(); }
}
function readWallpaperFrame() {
  const scene = document.querySelector('.wallpaper-scene');
  const reflections = document.querySelector('.main-shell .coastal-reflections');
  const frame = (element, pseudo) => {
    const style = getComputedStyle(element, pseudo);
    return [style.transform, style.opacity, style.backgroundPosition];
  };
  return {
    scenery: frame(scene),
    sceneryLight: frame(scene, '::after'),
    reflectedLight: frame(reflections, '::before'),
    reflectedRipple: frame(reflections, '::after'),
  };
}
function readReflectionCanvas() {
  const canvas = document.querySelector('.main-shell .coastal-reflections');
  const paper = document.querySelector('.main-shell :is(.home-page, .document-panel)');
  const rect = canvas.getBoundingClientRect();
  const paints = pseudo => {
    const style = getComputedStyle(canvas, pseudo);
    return style.display !== 'none' && style.content !== 'none' && style.content !== 'normal' &&
      style.backgroundImage !== 'none' && style.animationName !== 'none';
  };
  return {
    canvasWidth: rect.width,
    canvasHeight: rect.height,
    paperWidth: paper.getBoundingClientRect().width,
    visibleBands: rect.height > 0 && rect.width > 0 && paints('::before') && paints('::after'),
    decorative: Boolean(canvas.closest('[aria-hidden="true"]')),
    pointerEvents: getComputedStyle(canvas).pointerEvents,
    viewport: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  };
}
async function checkScrolledReflections(page) {
  // Sample a long document after its first screen, then when its footer appears.
  const canvas = page.locator('.main-shell .coastal-reflections');
  const bounds = () => canvas.evaluate(element => {
    const field = element.closest('.coastal-field').getBoundingClientRect();
    const tile = element.getBoundingClientRect();
    return { fieldTop: field.top, fieldBottom: field.bottom, top: tile.top, bottom: tile.bottom, height: innerHeight };
  });
  await canvas.evaluate(element => {
    const field = element.closest('.coastal-field').getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + field.top + (field.height - innerHeight) / 2, behavior: 'instant' });
  });
  const middle = await bounds();
  assert.ok(middle.fieldTop < 0 && middle.fieldBottom > middle.height, 'Reflections must cover the long document');
  assert.ok(middle.top < middle.height / 2 && middle.bottom > middle.height / 2, 'Reflections must follow the reader');
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  const end = await bounds();
  assert.ok(end.fieldBottom <= end.height && end.bottom <= end.fieldBottom + 1, 'Reflections must stop before the footer');
}
async function sampleWallpaper(page, moving, label) {
  // CSS pauses take effect on the next rendering update in WebKit and Blink.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const before = await page.evaluate(readWallpaperFrame);
  // Real elapsed time samples both composited transforms and animated light.
  await page.waitForTimeout(moving ? 1100 : 450);
  const after = await page.evaluate(readWallpaperFrame);
  for (const layer of Object.keys(before)) {
    // The photograph is a stationary frame of reference; only its light moves.
    if (moving && layer !== 'scenery') assert.notDeepEqual(after[layer], before[layer], `${label}: ${layer} must move`);
    else assert.deepEqual(after[layer], before[layer], `${label}: ${layer} must stay still`);
  }
  return { before, after };
}
async function wallpaperMotion(page) {
  const root = page.locator('html');
  const toggle = page.locator('#wallpaper-motion');
  const openSettings = () => page.locator('.background-toggle').click();
  const closeSettings = async () => {
    await page.locator('.wallpaper-close').click();
    await page.locator('#wallpaper-dialog').waitFor({ state: 'hidden' });
  };
  const contentBoxes = () => page.locator('.profile-portrait img, #profile-name, .biography p').evaluateAll(elements =>
    elements.map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    }));

  assert.equal(await root.getAttribute('data-wallpaper-motion'), 'on');
  assert.equal(await page.locator('.main-shell .coastal-reflections').count(), 1);
  const boxes = await contentBoxes();
  assert.equal(boxes.length, 3);
  const movement = await sampleWallpaper(page, true, 'Default wallpaper');
  assert.deepEqual(await contentBoxes(), boxes, 'Portrait, name, and biography must stay in place');

  await openSettings();
  assert.ok(await toggle.isChecked());
  await toggle.uncheck();
  await closeSettings();
  assert.equal(await root.getAttribute('data-wallpaper-motion'), 'off');
  await sampleWallpaper(page, false, 'Motion switched off');
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await root.getAttribute('data-wallpaper-motion'), 'off');
  await page.locator('.profile-portrait').click();
  await page.waitForURL(origin + '/about/');
  await sampleWallpaper(page, false, 'Saved preference on About');
  await openSettings();
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await closeSettings();
  await sampleWallpaper(page, true, 'Motion switched on from About');
  await page.goto(origin, { waitUntil: 'networkidle' });
  assert.equal(await root.getAttribute('data-wallpaper-motion'), 'on');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.ok(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
  await sampleWallpaper(page, false, 'Reduced motion');
  await page.emulateMedia({ reducedMotion: 'no-preference', contrast: 'more' });
  assert.ok(await page.evaluate(() => matchMedia('(prefers-contrast: more)').matches));
  await sampleWallpaper(page, false, 'High contrast');
  await page.emulateMedia({ contrast: 'no-preference' });
  await openSettings();
  await page.locator('#wallpaper-enabled').uncheck();
  await closeSettings();
  assert.equal(await root.getAttribute('data-background'), 'solid');
  await sampleWallpaper(page, false, 'Solid background');
  await openSettings();
  await page.locator('#wallpaper-enabled').check();
  await closeSettings();

  // Headless browsers keep all tabs visible. Exercise the same event and
  // hidden flag that the browser uses, then restore its native getter.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  try {
    assert.equal(await root.getAttribute('data-page-visible'), 'false');
    await sampleWallpaper(page, false, 'Hidden-page event');
  } finally {
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }
  await sampleWallpaper(page, true, 'Visible page resumed');
  return movement;
}
async function wallpaper(page, name) {
  await page.locator('.background-toggle').click();
  await page.locator('#wallpaper-enabled').uncheck();
  await page.locator('.wallpaper-close').click();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('data-background'), 'solid');
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.includes('/big-sur/')).length), 0);
  await page.locator('.background-toggle').click();
  await page.locator('#wallpaper-enabled').check();
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--wallpaper-a-image').includes('.webp'));
  const scenes = [];
  for (const [time, period] of [['06:00', 'sunrise'], ['12:00', 'day'], ['18:00', 'sunset'], ['22:00', 'night']]) {
    await page.locator(`[data-wallpaper-preset="${time}"]`).click();
    await page.waitForFunction(p => document.documentElement.dataset.wallpaperPeriod === p, period);
    await page.waitForTimeout(700); // The wallpaper's CSS crossfade is 600 ms.
    await page.locator('.wallpaper-close').click();
    await page.screenshot({ path: path.join(output, `${name}-wallpaper-${period}.png`) });
    scenes.push(await page.evaluate(() => ({
      period: document.documentElement.dataset.wallpaperPeriod,
      color: getComputedStyle(document.querySelector('.biography')).color,
      panel: getComputedStyle(document.querySelector('.profile-section')).backgroundColor,
    })));
    await page.locator('.background-toggle').click();
  }
  await page.locator('.wallpaper-close').click();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('data-background'), 'wallpaper');
  assert.equal(await page.locator('html').getAttribute('data-wallpaper-time'), '22:00');
  const photos = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(r => r.name.includes('/big-sur/')).map(r => new URL(r.name).pathname));
  assert.equal(photos.length, 1);
  assert.match(photos[0], new RegExp(name.startsWith('mobile') ? '-960.webp$' : '-1600.webp$'));
  await page.locator('.background-toggle').click();
  await page.locator('#wallpaper-enabled').uncheck();
  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(r => r.name.includes('/big-sur/')).length), 0);
  return { scenes, photos };
}
// Everything above the paper sits directly on the photograph, which on the homepage fills the whole first
// screen. With the glyphs hidden, read the pixels behind each line at every hour and hold it to WCAG AA for
// its size. Breadcrumb separators are graphics, so they need 3:1 like large text.
async function skyText(browser) {
  const hours = ['02:00', '05:30', '06:30', '08:30', '12:00', '17:00', '18:30', '19:30'];
  const routes = ['/', '/about/', '/research/', '/publications/', '/projects/', '/projects/monocular-hand-control/', '/cv/', '/posts/', '/posts/hello-world/'];
  const views = [['light', 1440], ['dark', 1440], ['light', 390], ['dark', 390]].flatMap(mode => routes.map(route => [...mode, route]));
  const lowest = {};
  const failures = [];
  const measure = async ([colorScheme, width, route]) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      for (const hour of hours) {
        await page.evaluate(time => localStorage.setItem('harry-wallpaper-time', time), hour);
        await page.goto(origin + route, { waitUntil: 'networkidle' });
        assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.includes('/big-sur/'))), true);
        const lines = await page.evaluate(foot => [...document.querySelectorAll('.header-wrap *, .main-shell *')].filter(node =>
          [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim()) && !node.closest('.sr-only, .skip-link, dialog, svg, [inert]') && node.offsetWidth !== 1 && node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        ).map(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const { x, y, right, height } = range.getBoundingClientRect();
          const style = getComputedStyle(node);
          // An ellipsis hides the end of a long title.
          const width = (style.overflowX === 'visible' ? right : Math.min(right, node.getBoundingClientRect().right)) - x;
          let opacity = 1;
          for (let up = node; up; up = up.parentElement) opacity *= getComputedStyle(up).opacity;
          return { text: node.textContent.trim().slice(0, 30), x, y, width, height, color: style.color, opacity, large: parseFloat(style.fontSize) >= 24 || node.matches('.breadcrumbs > [aria-hidden]') };
        }).filter(line => line.width && line.x >= 0 && line.x + line.width <= innerWidth && line.y >= 0 && line.y + line.height < foot), route === '/' ? 900 : 460);
        assert.ok(lines.length > 8, `${route}: text on the sky`);
        await page.addStyleTag({ content: 'body * { color:transparent!important; -webkit-text-fill-color:transparent!important } svg, img { visibility:hidden!important }' });
        const capture = (await page.screenshot()).toString('base64');
        const ratios = await page.evaluate(async ({ capture, lines }) => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + capture;
          await image.decode();
          const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d', { willReadFrequently: true });
          context.drawImage(image, 0, 0);
          const probe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
          const linear = value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
          const luminance = rgb => .2126 * linear(rgb[0]) + .7152 * linear(rgb[1]) + .0722 * linear(rgb[2]);
          return lines.map(line => {
            probe.clearRect(0, 0, 1, 1);
            probe.fillStyle = line.color;
            probe.fillRect(0, 0, 1, 1);
            const ink = probe.getImageData(0, 0, 1, 1).data;
            const alpha = ink[3] / 255 * line.opacity;
            const { data } = context.getImageData(Math.round(line.x), Math.round(line.y), Math.max(1, Math.round(line.width)), Math.max(1, Math.round(line.height)));
            const measured = [];
            for (let i = 0; i < data.length; i += 28) {
              const behind = [data[i], data[i + 1], data[i + 2]];
              const pair = [luminance(behind.map((value, c) => ink[c] * alpha + value * (1 - alpha))), luminance(behind)].sort((a, b) => b - a);
              measured.push((pair[0] + .05) / (pair[1] + .05));
            }
            return measured.sort((a, b) => a - b)[Math.floor(measured.length * .02)];
          });
        }, { capture, lines });
        ratios.forEach((ratio, index) => {
          const { text, large } = lines[index];
          const key = `${colorScheme} ${width} ${large ? 'large' : 'small'}`;
          const reading = `${ratio.toFixed(2)} ${hour} ${route} "${text}"`;
          if (!lowest[key] || ratio < parseFloat(lowest[key])) lowest[key] = reading;
          if (ratio < (large ? 3 : 4.5)) failures.push(`${colorScheme} ${width} ${reading}`);
        });
      }
    } finally { await context.close(); }
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (views.length) await measure(views.shift()); }));
  assert.deepEqual(failures, [], 'Text on the sky is hard to read');
  return lowest;
}
async function mediaFrames(browser) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const widths = [1340, 820, 720, 390, 320];
    const reference = new Map();
    const portraits = new Map();
    async function measure(selector, fullSize = true) {
      const width = page.viewportSize().width;
      const boxes = await page.locator(selector).evaluateAll(nodes => nodes.map(node => {
        const { width, height } = node.getBoundingClientRect();
        return { width, height };
      }));
      const label = width + 'px ' + selector;
      assert.ok(boxes.length, 'Missing ' + label);
      for (const box of boxes) {
        assert.ok(box.width > 0 && Math.abs(box.height - box.width * 9 / 16) < 1, label + ' must be 16:9');
        const expected = fullSize ? reference.get(width) : boxes[0].width;
        assert.ok(Math.abs(box.width - expected) < 1, label + ' has inconsistent widths');
      }
    }
    const visit = route => page.goto(origin + route, { waitUntil: 'domcontentloaded' });
    await visit('/');
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      portraits.set(width, await page.locator('.profile-portrait img').boundingBox());
    }
    await visit('/about/');
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const portrait = await page.locator('.dossier-portrait img').boundingBox();
      for (const axis of ['width', 'height']) {
        assert.ok(Math.abs(portrait[axis] - portraits.get(width)[axis]) < 1, 'Inconsistent portrait ' + axis);
      }
    }
    await visit('/projects/');
    const projects = await page.locator('.project-card:not(.lab-demo)').evaluateAll(cards => cards.map(card => card.dataset.projectUrl));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      reference.set(width, (await page.locator('.project-visual').first().boundingBox()).width);
      await measure('.project-visual');
      // Cards next to each other begin their titles and words on the same lines, and end on the same one.
      const rows = await page.locator('.project-year:visible').evaluateAll(years => years.flatMap(year => Object.values(Object.groupBy([...year.querySelectorAll('.project-card')].filter(card => card.querySelector('.project-copy').getBoundingClientRect().top >= card.querySelector('.project-visual').getBoundingClientRect().bottom), card => Math.round(card.getBoundingClientRect().top)))).map(cards => cards.map(card => ['.project-meta', '.project-card-title', '.project-card-links'].map((part, i) => { const box = card.querySelector(part).getBoundingClientRect(); return i < 2 ? box.top : box.bottom; }))));
      if (width > 760) assert.ok(rows.some(row => row.length === 2), `${width}px: cards stand next to each other`); for (const row of rows) for (const card of row) card.forEach((y, i) => assert.ok(Math.abs(y - row[0][i]) < 1, `${width}px: ${['dates', 'titles', 'links'][i]} in a row are at ${row.map(card => card[i])}`));
      await page.locator('[data-project-view="list"]').click();
      await measure('.project-visual', false);
      await page.locator('[data-project-view="cards"]').click();
    }
    await visit('/publications/');
    for (const width of [...widths, 760]) {
      await page.setViewportSize({ width, height: 900 }); const { left, first, foot, tall } = await page.evaluate(() => ({ left: document.querySelector('#under-review').getBoundingClientRect(), first: document.querySelector('.submissions h3').getBoundingClientRect(), foot: document.querySelector('.site-footer').getBoundingClientRect().bottom, tall: document.documentElement.scrollHeight }));
      // A short page still reaches the bottom of the window. On wide screens the papers stand beside what they are, on narrow ones below it.
      assert.ok(tall > 900 || Math.abs(foot - 900) < 1, `${width}px: the page ends at ${foot}`); assert.ok(width > 760 ? first.left > left.right : first.top >= left.bottom, `${width}px: the papers are at ${first.left}, ${first.top}`);
    }
    // The room has the measures of the page below it: the same stage in the same place, and words that begin on the same lines (a large title reaches a little past its line, so that its first letter stands on it). In a low window only the stage is less tall, so that nothing has to be scrolled.
    const stages = new Map(), beginnings = parts => page.evaluate(parts => parts.map(part => { const node = document.querySelector(part); return node.getBoundingClientRect().left - parseFloat(getComputedStyle(node).marginLeft); }), parts), all = [...widths, 761, 760, 560, 412, 375];
    await visit('/research/#vision'); await page.locator('.cup-room[open]').waitFor();
    for (const width of all) { await page.setViewportSize({ width, height: 900 }); stages.set(width, { ...await page.locator('.handover-view').boundingBox(), starts: await beginnings(['.cup-words h2', '.cup-words p', '.vision-figure figcaption p']) }); if (width > 560 && width <= 940) await measure('.handover-view', false); }
    for (const [width, height] of [[1920, 940], [1440, 789], [1280, 720], [1366, 657], [1280, 600]]) { await page.setViewportSize({ width, height }); const { tall, stage } = await page.locator('.cup-room').evaluate(room => ({ tall: room.scrollHeight - room.clientHeight, stage: room.querySelector('.handover-view').offsetWidth })); assert.ok(tall <= 0 && Math.abs(stage - 1122) < 1, `${width}x${height}: the room is ${tall}px too tall, and its stage ${stage}px wide`); }
    await visit('/research/'); await page.locator('.direction-closer').click(); await page.locator('.insertion-more.is-open').waitFor();
    for (const width of all) {
      await page.setViewportSize({ width, height: 900 });
      const cup = stages.get(width), stage = await page.locator('.direction-track').boundingBox(); assert.ok(Math.abs(cup.width - stage.width) < 1 && Math.abs(cup.x - stage.x) < 1, `${width}px: the stages are ${cup.width} and ${stage.width} wide`);
      if (width >= 1220) assert.ok(Math.abs(cup.height - stage.height) < 1.5, `${width}px: the stages are ${cup.height} and ${stage.height} tall`);
      const starts = await beginnings(['.research-heading h1', '.research-heading > p', '.direction-note:not(.is-away) > p']); for (const [i, left] of starts.entries()) assert.ok(Math.abs(left - cup.starts[i]) < 1.5, `${width}px: the columns begin at ${starts} and ${cup.starts}`);
      // The plates cut off whatever sticks out, so a line that is too long would not make the page scroll.
      const loose = await page.evaluate(() => {
        const range = document.createRange(); return [...document.querySelectorAll('.insertion-tiles > div:not(.insertion-note), .direction, .handover')].flatMap(plate => { const { left, right } = plate.getBoundingClientRect(); return [...plate.querySelectorAll('p,h3,h4,legend,label,button,dd,dt,li,.insertion-tick')].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.offsetWidth > 1 && !e.closest('.sr-only')).filter(e => { range.selectNodeContents(e); return [...range.getClientRects()].some(line => line.left < left + 8 || line.right > right - 8); }).map(e => e.textContent.trim()); });
      });
      assert.deepEqual(loose, [], `${width}px: words reach the edge of their plate`);
      const [words, readings] = await Promise.all(['.insertion-close .insertion-words', '.insertion-readings'].map(part => page.locator(part).boundingBox())); assert.ok(readings.y > words.y + words.height + 40 || readings.x > words.x + words.width, `${width}px: the readings of the close-up stand on its words`);
    }
    for (const route of projects) {
      await visit(route);
      for (const width of [1340, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await measure('.case-front .project-media-link, .case-front .project-motion');
      }
    }
    return Object.fromEntries(reference);
  } finally { await context.close(); }
}
async function projects(page) {
  const requests = [];
  page.on('request', req => { if (req.url().startsWith(origin) && req.url().includes('.mp4')) requests.push(req.url()); });
  await page.goto(origin + '/projects/', { waitUntil: 'networkidle' });
  const categories = await page.locator('[data-filter]').evaluateAll(es => es.map(e => e.dataset.filter));
  for (const category of categories) {
    await page.locator(`[data-filter="${category}"]`).click();
    const cards = await page.locator('[data-project-area]').evaluateAll(es => es.map(e => ({ hidden: e.hidden, area: e.dataset.projectArea })));
    for (const card of cards) assert.equal(card.hidden, category !== 'all' && card.area !== category);
  }
  await page.locator('[data-filter="all"]').click();
  const host = page.locator('[data-project-motion]').first();
  await host.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  assert.equal(requests.length, 0, 'Browsing must not download a video');
  assert.equal(await host.locator('video').evaluate(v => v.paused), true);
  await host.locator('button').click();
  await page.waitForFunction(() => {
    const video = document.querySelector('[data-project-motion] video');
    return !video.paused && video.currentTime > 0;
  });
  assert.ok(requests.length > 0);
  await host.locator('button').click();
  assert.equal(await host.locator('video').evaluate(v => v.paused), true);
  return { categories, manualVideoRequests: requests.length };
}
(async () => {
  const browser = await playwright[browserName].launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
  });
  // Two films on the Projects page come from the lab's site. These checks neither ask it for anything nor wait for it.
  const open = browser.newContext.bind(browser); browser.newContext = async options => { const context = await open(options); await context.route(/^https:\/\/pairslab\.github\.io\//, route => route.abort()); return context; };
  try {
    for (const [name, viewport, scheme] of modes) {
      const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1, timezoneId: 'Asia/Shanghai' });
      const page = await context.newPage();
      currentPage = page;
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        window.__metrics = { lcp: null, cls: 0, longTasks: [] };
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) window.__metrics.lcp = { start: e.startTime, size: e.size, element: e.element?.className, url: e.url };
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) if (!e.hadRecentInput) window.__metrics.cls += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) window.__metrics.longTasks.push(e.duration);
        }).observe({ type: 'longtask', buffered: true });
      });
      await page.goto(origin, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      // Collect before full-page capture, which can activate lazy image loading.
      const data = await page.evaluate(() => ({
        metrics: window.__metrics,
        requests: performance.getEntriesByType('resource').map(r => ({
          name: r.name.startsWith('http') ? new URL(r.name).pathname : r.name.slice(0, 40),
          bytes: r.transferSize, decoded: r.decodedBodySize, duration: r.duration,
        })),
        canvases: [...document.querySelectorAll('canvas')].map(c => ({ w: c.width, h: c.height })),
        dom: document.querySelectorAll('*').length,
        background: document.documentElement.dataset.background,
        loading: document.documentElement.hasAttribute('data-loading'),
        theme: document.documentElement.dataset.theme,
        viewport: [innerWidth, innerHeight], scrollWidth: document.documentElement.scrollWidth,
      }));
      report.metrics.push({ name, errors: [...errors], ...data });
      await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: true });
      await check(`${name}: clean default`, async () => {
        assert.equal(errors.length, 0);
        assert.equal(data.loading, false, 'Transitions resume once the page has loaded');
        assert.equal(data.background, 'wallpaper');
        assert.equal(data.theme, scheme);
        assert.equal(data.canvases.length, 0);
        assert.equal(data.scrollWidth, viewport.width);
        assert.equal(data.requests.filter(r => /liquid-glass|glass-controls|\.mp4$/.test(r.name)).length, 0);
        const photos = data.requests.filter(r => r.name.includes('/big-sur/'));
        assert.equal(photos.length, 1, 'Only the current wallpaper scene loads');
        assert.match(photos[0].name, new RegExp(name.startsWith('mobile') ? '-960.webp$' : '-1600.webp$'));
        return { bytes: data.requests.reduce((n, r) => n + r.bytes, 0), requests: data.requests.length, dom: data.dom };
      });
      if (enabled('layout')) await check(`${name}: timeline label stays clear of the Now line`, () => timelineNote(page));
      await page.evaluate(() => scrollTo(0, 0));
      if (enabled('search')) await check(`${name}: search keyboard and empty state`, () => search(page));
      if (enabled('portrait')) await check(`${name}: right-hand portrait and About link`, () => homePortrait(page));
      if (enabled('quicklook')) {
        await check(`${name}: homepage, and the way to the research vision`, () => homePage(page));
        try {
          await check(`${name}: Quick look follows project filters`, () => projectPreview(page));
        } finally {
          await page.goto(origin, { waitUntil: 'networkidle' });
        }
      }
      if (enabled('theme')) await check(`${name}: theme toggle and persistence`, async () => {
        await page.locator('.theme-toggle').click();
        const next = scheme === 'light' ? 'dark' : 'light';
        // A View Transition applies the theme on the next frame.
        await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, next, { timeout: 2000 });
        await page.reload({ waitUntil: 'networkidle' });
        assert.equal(await page.locator('html').getAttribute('data-theme'), next);
        await page.locator('.theme-toggle').click();
      });
      if (enabled('menu') && name.startsWith('mobile')) await check(`${name}: mobile menu`, async () => {
        await page.locator('.menu-toggle').click();
        assert.equal(await page.locator('.menu-toggle').getAttribute('aria-expanded'), 'true');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.menu-toggle').getAttribute('aria-expanded'), 'false');
        await page.locator('.menu-toggle').click();
        await page.locator('#mobile-nav a[href="/projects/"]').click();
        await page.waitForURL('**/projects/');
        assert.equal(await page.locator('.menu-toggle').getAttribute('aria-expanded'), 'false');
        await page.goto(origin, { waitUntil: 'networkidle' });
      });
      if (enabled('wallpaper-motion')) await check(`${name}: wallpaper motion and preferences`, () => wallpaperMotion(page));
      if (enabled('wallpaper')) await check(`${name}: wallpaper scenes and persistence`, () => wallpaper(page, name));
      if (enabled('projects')) await check(`${name}: project filtering and manual video`, () => projects(page));
      await check(`${name}: no runtime errors`, async () => assert.deepEqual(errors, []));
      await context.close();
    }
    if (enabled('motion')) await check('reduced motion: no animation or unsolicited video', async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      try {
        await page.goto(origin + '/projects/', { waitUntil: 'networkidle' });
        await page.locator('[data-project-motion]').scrollIntoViewIfNeeded();
        assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.includes('.mp4')).length), 0);
        assert.equal(await page.locator('.wallpaper-layer').first().evaluate(e => getComputedStyle(e).transitionDuration), '0s');
        await sampleWallpaper(page, false, 'Reduced motion on Projects');
        assert.equal(await page.locator('canvas').count(), 0);
      } finally { await context.close(); }
    });
    if (enabled('accessibility')) await check('dark wallpaper: print and reduced transparency', async () => {
      const context = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1440, height: 1000 } });
      const page = await context.newPage();
      try {
        await page.goto(origin, { waitUntil: 'networkidle' });
        await page.emulateMedia({ media: 'print' });
        const print = await page.evaluate(() => ({
          panel: getComputedStyle(document.querySelector('.profile-section')).backgroundColor,
          color: getComputedStyle(document.querySelector('.biography')).color,
          wallpaper: getComputedStyle(document.querySelector('.desktop-wallpaper')).display,
          reflectionsVisible: document.querySelector('.coastal-reflections').getClientRects().length > 0,
        }));
        assert.equal(print.panel, 'rgb(255, 255, 255)');
        assert.equal(print.color, 'rgb(17, 17, 17)');
        assert.equal(print.wallpaper, 'none');
        assert.equal(print.reflectionsVisible, false);
        await page.screenshot({ path: path.join(output, 'dark-print.png') });
        await page.emulateMedia({ media: 'screen', contrast: 'more' });
        const opaqueMaterial = () => ({
          panel: getComputedStyle(document.querySelector('.profile-section')).backgroundColor,
          blur: getComputedStyle(document.querySelector('.header-wrap')).backdropFilter,
        });
        const contrast = await page.evaluate(opaqueMaterial);
        assert.match(contrast.panel, /^rgb\(/);
        assert.equal(contrast.blur, 'none');
        let transparency = 'CDP media emulation is available only in Chromium; contrast fallback verified';
        if (browserName === 'chromium') {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Emulation.setEmulatedMedia', { media: 'screen', features: [
            { name: 'prefers-color-scheme', value: 'dark' },
            { name: 'prefers-reduced-transparency', value: 'reduce' },
          ] });
          assert.ok(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches));
          transparency = await page.evaluate(opaqueMaterial);
          assert.match(transparency.panel, /^rgb\(/);
          assert.equal(transparency.blur, 'none');
          await page.screenshot({ path: path.join(output, 'dark-reduced-transparency.png') });
        }
        return { print, contrast, transparency };
      } finally { await context.close(); }
    });
    if (enabled('nojs')) await check('no JavaScript: content and mobile navigation', async () => {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await page.goto(origin, { waitUntil: 'networkidle' });
        assert.equal(await page.locator('.home-question h2').isVisible(), true);
        assert.equal(await page.locator('.home-page [data-project-url]').count(), 0);
        const projectsLink = page.locator('.desktop-nav a[href="/projects/"]');
        assert.equal(await projectsLink.isVisible(), true);
        await projectsLink.click();
        await page.waitForURL('**/projects/');
        assert.equal(await page.locator('[data-category]:visible').count(), 8);
        await page.screenshot({ path: path.join(output, 'no-js.png'), fullPage: true });
      } finally { await context.close(); }
    });
    if (enabled('layout')) await check('reflection canvas adapts from phone to widescreen', async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const result = {};
      try {
        for (const route of ['/', '/projects/', '/posts/hello-world/']) {
          const widths = [390, 768, 1024, 1440, 1920];
          await page.goto(origin + route, { waitUntil: 'networkidle' });
          const sizes = [];
          for (const width of widths) {
            await page.setViewportSize({ width, height: 900 });
            const size = await page.evaluate(readReflectionCanvas);
            assert.ok(size.visibleBands, `${route} at ${width}px: missing reflections`);
            assert.ok(size.decorative);
            assert.equal(size.pointerEvents, 'none');
            assert.ok(size.scrollWidth <= size.viewport, `${route} at ${width}px: horizontal overflow`);
            assert.ok(size.paperWidth > 0 && size.paperWidth <= size.viewport);
            sizes.push(size);
            if (route === '/projects/' && (width === 390 || width === 1440)) await checkScrolledReflections(page);
          }
          assert.ok(sizes[1].canvasWidth > sizes[0].canvasWidth, `${route}: canvas must grow from phone to tablet`);
          assert.ok(sizes[3].canvasWidth > sizes[1].canvasWidth, `${route}: canvas must adapt to desktop`);
          assert.ok(sizes[4].canvasWidth >= sizes[3].canvasWidth, `${route}: canvas must accommodate wider screens`);
          if (route === '/projects/') {
            assert.ok(sizes[0].canvasHeight < sizes[3].canvasHeight, 'Long pages must use a shorter reflection area on phones');
          }
          result[route] = sizes;
        }
      } finally { await context.close(); }
      return result;
    });
    if (enabled('layout')) await check('Media frames align across pages and viewports', () => mediaFrames(browser));
    if (enabled('handover')) await check('the handover runs live or shows its picture', () => handover(browser));
    if (enabled('cup')) await check('the cup opens the room of the vision, and every way out leads back', () => cupRoom(browser));
    if (enabled('insertion')) await check('the robot arm runs live or shows its pictures', () => insertion(browser));
    if (enabled('directions')) await check('the other research directions run live or show their pictures', () => directions(browser));
    if (enabled('switching')) await check('the research directions change places, and what they show with them', () => switching(browser));
    if (enabled('contrast')) await check('Text on the sky keeps its contrast at every hour', () => skyText(browser));
    if (browserName === 'chromium' && enabled('quicklook')) {
      await check('Quick look follows a swipe, handles cancellation and honors reduced motion', () => swipePreview(browser));
    }
    if (enabled('routes')) await check('320px: routes and horizontal overflow', async () => {
      const context = await browser.newContext({ viewport: { width: 320, height: 740 } });
      const page = await context.newPage();
      const result = [];
      try {
        const routes = ['/', '/projects/', '/about/', '/research/', '/papers/', '/publications/', '/cv/', '/posts/',
          '/posts/hello-world/', '/posts/how-this-blog-works/', '/projects/underactuated-hand/',
          '/projects/monocular-hand-control/', '/projects/robotic-fish/', '/projects/language-quadruped/',
          '/projects/hyadex/', '/projects/papernas/', '/404.html'];
        for (const route of routes) {
          // /papers/ leads on to the Publications page.
          const response = await page.goto(origin + route, { waitUntil: route === '/papers/' ? 'commit' : 'networkidle' });
          if (route === '/papers/') {
            await page.waitForURL(origin + '/publications/', { waitUntil: 'domcontentloaded' });
            await page.locator('h1#publications').waitFor(); assert.ok(await page.locator('.submissions li:visible').count());
          }
          const info = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, h1: document.querySelector('h1')?.textContent.trim(), url: location.pathname }));
          result.push({ route, status: response.status(), ...info });
          assert.equal(response.status(), 200, route);
          assert.ok(info.scrollWidth <= info.width, `${route}: horizontal overflow ${info.scrollWidth}/${info.width}`);
          if (route === '/' || route === '/about/') {
            const collision = await page.locator('.trajectory').evaluate(chart => {
              const labels = [...chart.querySelectorAll('.trajectory-label')].map(label => label.getBoundingClientRect());
              return labels.some((a, i) => labels.slice(i + 1).some(b =>
                a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top));
            });
            assert.equal(collision, false, route + ' has overlapping timeline labels');
            await timelineNote(page);
          }
          const canvas = await page.evaluate(readReflectionCanvas);
          assert.ok(canvas.visibleBands, `${route}: both reflection bands must render at 320px`);
          assert.ok(canvas.decorative, `${route}: reflections must be hidden from assistive technology`);
          assert.equal(canvas.pointerEvents, 'none');
        }
        await page.goto(origin, { waitUntil: 'networkidle' });
        await page.screenshot({ path: path.join(output, 'mobile-320.png'), fullPage: true });
      } finally { await context.close(); }
      return result;
    });
  } finally {
    await browser.close();
    save();
  }
  console.log(`${report.checks.length - report.issues.length}/${report.checks.length} checks passed; artifacts: ${output}`);
  process.exitCode = report.issues.length ? 1 : 0;
})().catch(error => { console.error(error); process.exitCode = 1; });
