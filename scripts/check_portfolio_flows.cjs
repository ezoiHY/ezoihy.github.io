#!/usr/bin/env node
/* Regression checks for the project comparison, research topics, and web CV.
 * Start scripts/preview.sh, then run: node scripts/check_portfolio_flows.cjs
 * Same runtime overrides as check_browser.cjs: SITE_URL, PLAYWRIGHT_MODULE,
 * AUDIT_BROWSER=chromium|webkit|firefox, BROWSER_EXECUTABLE.
 */
'use strict';
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const engine = process.env.AUDIT_BROWSER || 'chromium';
assert.ok(['chromium', 'webkit', 'firefox'].includes(engine), 'Unknown AUDIT_BROWSER');

async function projectIndex(page) {
  await page.goto(origin + '/projects/');
  const index = page.locator('[data-project-index]');
  const links = index.locator('[data-project-link]');
  const cards = page.locator('.project-card');
  assert.equal(await links.count(), await cards.count());
  assert.equal(await links.first().isVisible(), false);
  const title = await cards.first().locator('h3').boundingBox();
  assert.ok(title.y + title.height <= page.viewportSize().height, 'The first title should fit in the initial viewport');
  await page.locator('[data-filter="robotics"]').click();
  await index.locator('summary').click();
  await links.first().waitFor();
  assert.equal(await index.locator('.is-filtered-out').count(), await page.locator('.project-card[hidden]').count());
  assert.ok(await links.evaluateAll(items => items.every(a => new URL(a.href).searchParams.get('area') === 'robotics')));
  await page.locator('#compare-projects summary').click();
  await page.locator('.compare-controls').waitFor();
  assert.equal(await links.first().isVisible(), false);
  await index.locator('summary').press('Enter');
  await links.first().waitFor();
  await page.waitForFunction(() => !location.search.includes('compare='));
  assert.equal(await page.locator('[data-filter="robotics"]').getAttribute('aria-pressed'), 'true');
}

async function compareProjects(page) {
  await page.goto(origin + '/projects/?view=list');
  const board = page.locator('#compare-projects');
  const selectors = board.locator('[data-compare-select]');
  const choices = await selectors.first().locator('option').evaluateAll(items => items.map(item => item.value));
  assert.ok(choices.length >= 2);
  await board.locator('summary').press('Enter');
  await selectors.first().waitFor();
  const previews = await board.locator('.compare-thumb').evaluateAll(frames => frames.map(frame => {
    const {width, height} = frame.getBoundingClientRect();
    const image = frame.querySelector('img').getBoundingClientRect();
    return { width, height, imageWidth: image.width, imageHeight: image.height };
  }));
  assert.equal(previews.length, 2);
  for (const {width, height, imageWidth, imageHeight} of previews) {
    assert.ok(width > 0 && Math.abs(height - width * 9 / 16) < 1);
    assert.ok(Math.abs(width - imageWidth) < 1 && Math.abs(height - imageHeight) < 1,
      'Comparison images must fit their frames');
  }
  const pair = [await selectors.first().inputValue(), await selectors.last().inputValue()];
  assert.notEqual(pair[0], pair[1]);
  // Choosing the other column's project swaps the pair without duplicating it.
  await selectors.first().selectOption(pair[1]);
  const swapped = [pair[1], pair[0]];
  assert.deepEqual(await selectors.evaluateAll(items => items.map(item => item.value)), swapped);
  const params = new URL(page.url()).searchParams;
  assert.equal(params.get('compare'), swapped.join(','));
  assert.equal(params.get('view'), 'list');

  for (const [index, key] of swapped.entries()) {
    const record = await page.locator('[data-compare-key]').evaluateAll(
      (items, value) => ({...items.find(item => item.dataset.compareKey === value).dataset}), key
    );
    const title = board.locator('thead a').nth(index);
    assert.equal(await title.textContent(), record.shortTitle);
    for (const field of ['designChoice', 'contribution', 'evidence']) {
      assert.ok(record[field]?.trim());
      assert.equal(await board.locator('[data-compare-field="' + field + '"] td').nth(index).textContent(), record[field]);
    }
  }

  await board.locator('[data-copy-comparison]').click();
  const copyField = board.locator('.compare-share input');
  await copyField.waitFor();
  assert.equal(await copyField.inputValue(), page.url(), 'Manual copy fallback must preserve the comparison');
  const caseLink = board.locator('thead a').first();
  const destination = await caseLink.evaluate(link => link.href);
  await caseLink.click();
  await page.waitForURL(destination);
  const back = page.locator('.project-return-links [data-project-return]');
  await back.click();
  await selectors.first().waitFor();
  assert.equal(await selectors.first().inputValue(), swapped[0]);
  assert.equal(await selectors.last().inputValue(), swapped[1]);
  assert.equal(new URL(page.url()).searchParams.get('view'), 'list');

  await page.locator('[data-filter="robotics"]').click();
  const expected = { compare: swapped.join(','), view: 'list', area: 'robotics' };
  const caseLinks = page.locator('.project-card [data-project-link]');
  for (const href of await caseLinks.evaluateAll(links => links.map(link => link.href))) {
    assert.deepEqual(Object.fromEntries(new URL(href).searchParams), expected);
  }
  const caseTitle = page.locator('.project-card:visible .project-card-title a').first();
  await caseTitle.click();
  await page.locator('[data-project-continue]').first().click();
  assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), expected);
  await back.click();
  await selectors.first().waitFor();
  assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), expected);
  assert.deepEqual(await selectors.evaluateAll(items => items.map(item => item.value)), swapped);
  await board.locator('summary').press('Enter');
  await page.waitForFunction(() => !location.search.includes('compare='));
  const cleanLinks = await caseLinks.evaluateAll(links => links.every(link => !new URL(link.href).searchParams.has('compare')));
  assert.ok(cleanLinks, 'Closing the comparison must clear it from card and cover links');

  // An anchor on the already-loaded archive must open the native disclosure.
  await page.goto(origin + '/projects/');
  await page.locator('.header-tools .search-trigger').click();
  await page.locator('#site-search').fill('Compare projects');
  await page.locator('#search-results a[href="/projects/#compare-projects"]').click();
  await selectors.first().waitFor();
  assert.equal(await board.evaluate(el => el.open), true);
  await page.goto(origin + '/projects/?compare=unknown-project,unknown-project');
  await page.waitForFunction(() => !location.search.includes('compare='));
  assert.equal(await board.evaluate(el => el.open), false);
}

async function researchPage(page) {
  // A shared address of a direction brings it into view, also when it has another name by now.
  const places = { 'human-sensing': 'human-sensing', 'multimodal-sensing': 'human-sensing', 'force-aware-robot-learning': 'fine-manipulation' };
  for (const [old, now] of Object.entries(places)) {
    await page.goto('about:blank'); await page.goto(origin + '/publications/#interest-' + old, { waitUntil: 'load' });
    await page.waitForFunction(id => { const place = document.getElementById(id), track = document.querySelector('.direction-track').getBoundingClientRect(), { top, left } = place.querySelector('.direction-question').getBoundingClientRect(); return top >= 0 && top < innerHeight * .7 && left >= track.left && left < track.right && !place.inert && document.querySelector('.direction-tabs [aria-selected="true"]').hash === '#' + id; }, 'interest-' + now);
  }
  // Each direction has a name, a question and something to look at.
  const directions = page.locator('.direction-track > article'); assert.equal(await directions.count(), 4);
  assert.deepEqual(await page.locator('.direction-tabs [role=tab]').allTextContents(), await directions.locator('h3').allTextContents()); for (const direction of await directions.all()) { assert.ok((await direction.locator('.direction-question').innerText()).trim().endsWith('?')); assert.ok(await direction.locator('canvas, video').count()); }
  assert.ok(await page.locator('#interest-human-sensing a[href="/projects/monocular-hand-control/"]').isVisible());

  // The sections of the page have addresses of their own, and stand in this order.
  await page.goto(origin + '/publications/');
  for (const link of await page.locator('.research-jumps a').all()) {
    const { hash } = new URL(await link.evaluate(a => a.href));
    await link.click();
    await page.waitForFunction(hash => { const { top } = document.querySelector(hash).getBoundingClientRect(); return top >= -1 && top < innerHeight; }, hash);
  }
  const order = await page.locator('#research-interests, #fine-manipulation, #publications, #demos, #research-projects, #lab-demos').evaluateAll(marks => marks.map(mark => mark.id));
  assert.deepEqual(order, ['research-interests', 'fine-manipulation', 'publications', 'demos', 'research-projects', 'lab-demos']);
  assert.equal(await page.locator('.work h3 a').count(), 4);
  assert.ok(await page.locator('#wrist-sensing, #block-stacking').count() === 2, 'Links to the lab videos keep working');

  // On paper the words, the curve and every question are there, and nothing to press.
  await page.emulateMedia({ media: 'print' });
  for (const words of ['h3', '.direction-question']) assert.equal(await page.locator(`.direction ${words}:visible`).count(), 4);
  assert.ok(await page.locator('.insertion-plot svg').isVisible());
  assert.equal(await page.locator('.directions :is(button,.direction-tabs,.direction-view,.insertion-cut,.insertion-readings,.direction-film):visible').count(), 0);
  await page.emulateMedia({ media: 'screen' });
}

// The CV and the About page are one page. The old address leads to the same section.
async function aboutAndCv(page) {
  await page.goto(origin + '/cv/#experience');
  await page.waitForURL(origin + '/about/#experience');
  const jumps = await page.locator('.folio-jumps a').evaluateAll(links => links.map(a => a.hash));
  for (const target of ['#background', '#education', '#publications', '#experience', '#projects', '#awards']) assert.ok(jumps.includes(target), target);
  for (const target of jumps) assert.equal(await page.locator(target).count(), 1, target);
  await page.locator('.folio-jumps a[href="#projects"]').press('Enter');
  assert.equal(new URL(page.url()).hash, '#projects');
  // The same papers are listed here and on the Research page.
  const papers = () => page.locator('.submissions li').evaluateAll(rows => rows.map(row => row.textContent.replace(/\s+/g, ' ').trim())), here = await papers();
  assert.ok(here.length && here.every(row => /under review/i.test(row)));
  const pdf = await page.request.get(await page.locator('.dossier-actions a[download]').evaluate(a => a.href));
  assert.equal(pdf.status(), 200);
  assert.equal((await pdf.body()).subarray(0, 5).toString(), '%PDF-');
  await page.goto(origin + '/publications/');
  assert.deepEqual(await papers(), here);
  assert.equal(await page.locator('.desktop-nav a[href="/cv/"], .mobile-nav a[href="/cv/"]').count(), 0);
}

async function noScript(page) {
  await page.goto(origin + '/projects/');
  await page.locator('.project-index summary').click();
  assert.equal(await page.locator('.project-index a:visible').count(), await page.locator('.project-card').count());
  await page.locator('.project-compare summary').click();
  const expectedCount = await page.locator('[data-compare-select]').first().locator('option').count();
  assert.ok(expectedCount >= 2);
  assert.equal(await page.locator('.comparison-record h3 a:visible').count(), expectedCount);
  assert.equal(await page.locator('.compare-controls:visible').count(), 0);
  await page.goto(origin + '/papers/');
  await page.locator('.papers-forward a').click();
  await page.waitForURL(origin + '/publications/#publications');
  // Without scripts the arm is a picture, and the curve and its numbers are part of the page.
  const still = page.locator('.insertion-view .direction-still[data-still="light"] img');
  await still.scrollIntoViewIfNeeded();
  assert.ok(await still.isVisible());
  assert.ok(await page.locator('.insertion-plot svg').isVisible());
  assert.ok(await page.locator('.insertion-more table tbody tr').count() > 12);
  // The directions stand below each other, and their names are links to them.
  assert.equal(await page.locator('.direction h3:visible').count(), 4);
  for (const link of await page.locator('.direction-tabs a').all()) { await link.click(); let top; for (let i = 0; i < 40; i++) { top = await page.locator(':target').evaluate(e => e.getBoundingClientRect().top); if (top > -2 && top < 370) break; await page.waitForTimeout(100); } assert.ok(top > -2 && top < 370, `${await link.textContent()} is at ${top}`); }
  assert.equal(await page.locator('.directions :is(button,.direction-controls label,.insertion-marker):visible').count(), 0);
  // The film of the real robot is an ordinary video with its own controls.
  for (const video of await page.locator('.direction-film video:visible, .lab-demo-media video:visible').all()) assert.deepEqual([await video.getAttribute('controls'), !!await video.getAttribute('poster')], ['', true]);
  assert.equal(await page.locator('.direction-film video:visible, .lab-demo-media video:visible').count(), 3);
  assert.equal(await page.locator('.direction-question:visible').count(), 4);
  await page.goto(origin + '/cv/');
  assert.ok(await page.locator('.papers-forward a[download]').isVisible());
  await page.locator('.papers-forward a[href="/about/"]').press('Enter');
  await page.waitForURL(origin + '/about/');
  assert.ok(await page.locator('.submissions li').first().isVisible());
}

(async () => {
  const browser = await playwright[engine].launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE });
  try {
    for (const [name, settings] of [
      ['desktop', { viewport: { width: 1280, height: 900 }}],
      ['mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce' }],
      ['no-JS', { viewport: { width: 320, height: 740 }, javaScriptEnabled: false }],
    ]) {
      const context = await browser.newContext(settings);
      const page = await context.newPage();
      const errors = [];
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        // Exercise denied clipboard access without writing to the host clipboard.
        Object.defineProperty(navigator, 'clipboard', {value: {writeText: () => Promise.reject(new Error('Clipboard unavailable'))}});
        window.print = () => { window.__portfolioPrintRequested = true; };
      });
      const checks = settings.javaScriptEnabled === false ? [noScript] : [projectIndex, compareProjects, researchPage, aboutAndCv];
      for (const check of checks) {
        await check(page);
        assert.deepEqual(errors, [], check.name + ': uncaught page error');
        console.log('PASS ' + engine + ' ' + name + ': ' + check.name);
      }
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
