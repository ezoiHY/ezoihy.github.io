#!/usr/bin/env node
/* Regression checks for the project comparison, the demonstrations on film, research topics, old addresses and web CV.
 * Start scripts/preview.sh, then run: node scripts/check_portfolio_flows.cjs
 * Same runtime overrides as check_browser.cjs: SITE_URL, PLAYWRIGHT_MODULE,
 * AUDIT_BROWSER=chromium|webkit|firefox, BROWSER_EXECUTABLE.
 */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = (process.env.SITE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const engine = process.env.AUDIT_BROWSER || 'chromium';
assert.ok(['chromium', 'webkit', 'firefox'].includes(engine), 'Unknown AUDIT_BROWSER');

async function projectIndex(page) {
  await page.goto(origin + '/projects/');
  const index = page.locator('[data-project-index]');
  const links = index.locator('[data-project-link]'), rows = index.locator('[data-index-key] a');
  const cards = page.locator('.project-card');
  assert.equal(await rows.count(), await cards.count());
  // The index and the page have the same order.
  assert.deepEqual(await index.locator('[data-index-key]').evaluateAll(all => all.map(row => row.dataset.indexKey)), await cards.evaluateAll(all => all.map(card => card.dataset.compareKey || card.id)));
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

/* Two demonstrations on film stand among the projects. The films stay on the lab's site, and stand-ins answer for it here. */
async function demonstrations(page) {
  const files = { mp4: 'assets/video/language-quadruped-demo.mp4', webp: 'assets/img/optimized/language-quadruped-cover-800.webp' }, asked = []; let broken = false;
  const lab = /^https:\/\/pairslab\.github\.io\//, answer = route => { const kind = route.request().url().split('.').pop(); asked.push(kind); return broken ? route.abort() : route.fulfill({ path: path.resolve(__dirname, '..', files[kind]) }); }; await page.route(lab, answer);
  const calm = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), card = page.locator('#wrist-sensing'), button = card.locator('.lab-demo-play'), film = card.locator('video'), says = words => page.waitForFunction(words => document.querySelector('#wrist-sensing .lab-demo-play').textContent === words, words);
  await page.goto(origin + '/projects/', { waitUntil: 'load' }); await card.scrollIntoViewIfNeeded(); for (let i = 0; i < 60 && !asked.includes('webp'); i++) await page.waitForTimeout(50); assert.ok(asked.includes('webp'), 'The picture loads once the card is near');
  // The page itself comes first, wherever the cards stand.
  const [loaded, starts] = await page.evaluate(() => [performance.getEntriesByType('navigation')[0].loadEventStart, performance.getEntriesByType('resource').filter(entry => !entry.name.startsWith(location.origin)).map(entry => entry.startTime)]); for (const start of starts) assert.ok(start >= loaded, `Something from elsewhere was fetched at ${start}, before the page was there at ${loaded}`);
  // The browser's own controls are for visitors without scripts.
  assert.equal(await film.evaluate(v => v.controls || (getComputedStyle(v).visibility === 'visible') !== v.parentElement.classList.contains('is-ready')), false);
  const plays = await film.evaluate(v => v.canPlayType('video/mp4; codecs="avc1.42E01E"') !== '');
  if (calm) { await page.waitForTimeout(400); assert.ok(!asked.includes('mp4'), 'Nothing plays by itself without motion'); await says('Play preview'); await button.click(); }
  if (plays) {
    await says('Pause preview'); assert.equal(await film.evaluate(v => v.paused || !v.muted), false); await button.click(); await says('Play preview'); assert.ok(await film.evaluate(v => v.paused));
    // Whoever paused it finds it paused on the way back.
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await page.waitForTimeout(250); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); assert.ok(await film.evaluate(v => v.paused));
    await button.click(); await says('Pause preview'); await page.locator('[data-filter="software"]').click(); await page.waitForFunction(() => document.querySelector('#wrist-sensing video').paused); assert.equal(await card.isVisible(), false); await page.locator('[data-filter="all"]').click();
  } else { await says('Retry preview'); assert.ok(await card.locator('.lab-demo-error').isVisible()); }
  // If the lab's site cannot be reached, the card says so and still leads to the whole film.
  broken = true; await page.goto('about:blank'); await page.goto(origin + '/projects/#wrist-sensing', { waitUntil: 'load' }); if (calm) await button.click(); await says('Retry preview'); assert.ok(await card.locator('.lab-demo-error').isVisible()); assert.match(await card.locator('.project-card-links a').getAttribute('href'), lab);
  // Searching finds both by where they were made, and the index leads to them.
  await page.locator('#project-search').fill('pairs lab'); assert.deepEqual(await page.locator('.project-card:visible').evaluateAll(cards => cards.map(card => card.id)), ['wrist-sensing', 'block-stacking']); await page.locator('#project-search').fill('');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.locator('.project-index summary').click(); await page.locator('.project-index a[href="#block-stacking"]').click(); await page.waitForFunction(() => { const { top } = document.querySelector('#block-stacking').getBoundingClientRect(); return top > 0 && top < innerHeight * .5; });
  await page.unroute(lab, answer);
}

/* The Research page once held everything. Whoever follows an address from then arrives where that part is now. */
async function oldAddresses(page) {
  const places = { '/#vision': '/research/#vision', '/publications/#vision': '/research/#vision', '/publications/#research-interests': '/research/#research-interests', '/publications/#fine-manipulation': '/research/#fine-manipulation', '/publications/#closer-look': '/research/#closer-look', '/publications/#interest-human-sensing': '/research/#interest-human-manipulation-data', '/publications/#publications': '/publications/#publications', '/publications/#demos': '/projects/', '/publications/#research-projects': '/projects/', '/publications/#lab-demos': '/projects/#wrist-sensing', '/publications/#block-stacking': '/projects/#block-stacking', '/papers/': '/publications/', '/papers/#fine-manipulation': '/research/#fine-manipulation' };
  await page.route(/^https:\/\/pairslab\.github\.io\//, route => route.abort());
  for (const [from, to] of Object.entries(places)) {
    await page.goto('about:blank'); await page.goto(origin + from, { waitUntil: 'load' }).catch(error => { if (!/interrupted|ERR_ABORTED/.test(error.message)) throw error; }); await page.waitForURL(origin + to);
    const { hash } = new URL(origin + to); if (hash) await page.waitForFunction(hash => { const { top, bottom } = document.querySelector(hash).getBoundingClientRect(); return bottom > 0 && top < innerHeight; }, hash, { timeout: 5000 }).catch(() => assert.fail(`${from} led to ${to}, but not into view`));
  }
  // The way back leads to where the visitor came from, not to the old address.
  await page.goBack(); assert.equal(page.url(), 'about:blank'); await page.unroute(/^https:\/\/pairslab\.github\.io\//);
}

async function researchPage(page) {
  // Everything here comes from this site.
  const elsewhere = [], note = request => { if (/^http/.test(request.url()) && !request.url().startsWith(origin)) elsewhere.push(request.url()); };
  page.on('request', note); await page.goto(origin + '/research/', { waitUntil: 'load' }); await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await page.waitForTimeout(400); assert.deepEqual(elsewhere, []); page.off('request', note);

  // A shared address of a direction brings it into view, also when it has another name by now.
  const arm = 'dexterous-and-fine-manipulation', hands = 'human-manipulation-data', film = 'agentic-robot-systems', places = { 'fine-manipulation': arm, 'dexterous-manipulation': arm, 'force-aware-robot-learning': arm, 'embodied-intelligence': film, 'human-sensing': hands, 'multimodal-sensing': hands };
  for (const [old, now] of Object.entries(places)) {
    await page.goto('about:blank'); await page.goto(origin + '/research/#interest-' + old, { waitUntil: 'load' });
    await page.waitForFunction(id => { const place = document.getElementById(id), track = document.querySelector('.direction-track').getBoundingClientRect(), { top, left } = place.querySelector('.direction-lead').getBoundingClientRect(); return top >= 0 && top < innerHeight * .7 && left >= track.left && left < track.right && !place.inert && document.querySelector('.direction-tabs [aria-selected="true"]').hash === '#' + id; }, 'interest-' + now);
  }
  // Each direction has a name, a line that says what it is about, a note, and something to look at. No two say the same.
  const directions = page.locator('.direction-track > article'); assert.equal(await directions.count(), 3); assert.equal(await page.locator('.direction-notes > *').count(), 3);
  assert.deepEqual(await page.locator('.direction-tabs [role=tab]').allTextContents(), await directions.locator('h3').allTextContents()); const leads = []; for (const direction of await directions.all()) { const lead = (await direction.locator('.direction-lead').innerText()).trim(); assert.match(lead, /^[A-Z][^.?!]+\.$/); leads.push(lead); assert.ok(await direction.locator('canvas, video').count()); } assert.equal(new Set(leads).size, 3);
  assert.ok(await page.locator('#interest-human-manipulation-data a[href="/projects/monocular-hand-control/"]').isVisible());

  // The sections of the page have addresses of their own, and stand in this order.
  await page.goto(origin + '/research/');
  const order = await page.locator('#vision, #research-interests, #fine-manipulation, #closer-look').evaluateAll(marks => marks.map(mark => mark.id));
  assert.deepEqual(order, ['research-interests', 'fine-manipulation', 'closer-look', 'vision']);
  // The page is about the directions. Papers and projects have pages of their own, and the directions lead there.
  assert.equal(await page.locator('.submissions, .project-card, .lab-demo').count(), 0);
  for (const id of ['wrist-sensing', 'block-stacking']) assert.equal(await page.locator(`.direction-links a[href="/projects/#${id}"]`).count(), 1, id);

  // On paper all the words, the notes and the curve are there, and nothing to press.
  await page.emulateMedia({ media: 'print' });
  for (const words of ['.direction h3', '.direction-lead', '.direction-note h3']) assert.equal(await page.locator(`${words}:visible`).count(), 3, words);
  assert.ok(await page.locator('.insertion-plot svg').isVisible());
  assert.equal(await page.locator('.directions :is(button,.direction-tabs,.direction-view,.insertion-cut,.insertion-readings,.direction-film):visible, .cup:visible, .cup-room:visible').count(), 0);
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
  // The same papers are listed here and on the Publications page, where the heading beside them says that they are under review.
  const papers = () => page.locator('.submissions li').evaluateAll(rows => rows.map(row => [...row.children].slice(0, 3).map(part => part.textContent.trim()))), here = await papers();
  assert.ok(here.length); for (const row of await page.locator('.submissions li').allTextContents()) assert.match(row, /under review/i);
  const pdf = await page.request.get(await page.locator('.dossier-actions a[download]').evaluate(a => a.href));
  assert.equal(pdf.status(), 200);
  assert.equal((await pdf.body()).subarray(0, 5).toString(), '%PDF-');
  await page.goto(origin + '/publications/');
  assert.deepEqual(await papers(), here); assert.equal(await page.locator('.publications h2').first().textContent(), 'Under review');
  assert.equal(await page.locator('.desktop-nav a[href="/cv/"], .mobile-nav a[href="/cv/"]').count(), 0);
}

async function noScript(page) {
  await page.goto(origin + '/projects/');
  await page.locator('.project-index summary').click();
  assert.equal(await page.locator('.project-index a:visible').count(), await page.locator('.project-card').count());
  // The films are ordinary videos with their own controls.
  const ordinary = async films => { for (const video of await films.all()) assert.deepEqual([await video.getAttribute('controls'), !!await video.getAttribute('poster')], ['', true]); return films.count(); };
  assert.equal(await ordinary(page.locator('.lab-demo-media video:visible')), 2);
  await page.locator('.project-compare summary').click();
  const expectedCount = await page.locator('[data-compare-select]').first().locator('option').count();
  assert.ok(expectedCount >= 2);
  assert.equal(await page.locator('.comparison-record h3 a:visible').count(), expectedCount);
  assert.equal(await page.locator('.compare-controls:visible').count(), 0);
  await page.goto(origin + '/papers/');
  await page.locator('.papers-forward a').click();
  await page.waitForURL(origin + '/publications/'); assert.ok(await page.locator('.submissions li').first().isVisible());
  await page.locator('.desktop-nav a[href="/research/"]').click(); await page.waitForURL(origin + '/research/');
  // The cup leads to the picture of the handover and its words, which then stand at the end of the page.
  const cup = page.locator('.handover-still[data-still="light"] img'); assert.equal(await page.locator('.cup-room:visible').count(), 0); await page.locator('.cup').click(); await page.waitForURL(origin + '/research/#vision'); await cup.scrollIntoViewIfNeeded(); assert.ok(await cup.isVisible()); assert.ok(await page.locator('.cup-room h2').isVisible()); assert.equal(await page.locator('.cup-room :is(button,.handover-trace,.handover-note):visible').count(), 0);
  // Without scripts the arm is a picture, and the curve and its numbers are part of the page.
  const still = page.locator('.insertion-view .direction-still[data-still="light"] img');
  await still.scrollIntoViewIfNeeded();
  assert.ok(await still.isVisible());
  assert.ok(await page.locator('.insertion-plot svg').isVisible());
  assert.ok(await page.locator('.insertion-more table tbody tr').count() > 12);
  // The directions stand below each other, and their names are links to them.
  assert.equal(await page.locator('.direction h3:visible').count(), 3); assert.equal(await page.locator('.direction-notes > *:visible').count(), 3);
  for (const link of await page.locator('.direction-tabs a').all()) { await link.click(); let top; for (let i = 0; i < 40; i++) { top = await page.locator(':target').evaluate(e => e.getBoundingClientRect().top); if (top > -2 && top < 370) break; await page.waitForTimeout(100); } assert.ok(top > -2 && top < 370, `${await link.textContent()} is at ${top}`); }
  assert.equal(await page.locator('.directions :is(button,.direction-controls label,.insertion-marker):visible').count(), 0);
  assert.equal(await ordinary(page.locator('.direction-film video:visible')), 1);
  assert.equal(await page.locator('.direction-lead:visible').count(), 3);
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
      const checks = settings.javaScriptEnabled === false ? [noScript] : [projectIndex, compareProjects, demonstrations, researchPage, oldAddresses, aboutAndCv];
      for (const check of checks) {
        await check(page);
        assert.deepEqual(errors, [], check.name + ': uncaught page error');
        console.log('PASS ' + engine + ' ' + name + ': ' + check.name);
      }
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
