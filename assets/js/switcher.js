/* Moves between the research directions. They lie side by side on a track that the browser scrolls, so a finger and a
 * trackpad move it directly, and the names above it follow wherever it is. A press on a name or an arrow lets the track
 * glide there: it keeps the speed it has, and gives way at once to anybody who takes hold of it. Where the styles have
 * put the directions below each other instead, the names stay plain links and nothing here runs. */
const all = document.querySelector('.directions'), track = all?.querySelector('.direction-track'), names = all?.querySelector('.direction-tabs');
const slides = track ? [...track.children] : [], notes = all ? [...all.querySelectorAll('.direction-notes > *')] : [], closer = all?.querySelector('.direction-closer'), more = all?.querySelector('.insertion-more'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi), QUICK = 12.5;                        // how quickly it arrives: larger is quicker

let index = 0, busy = false, waiting = [];
/* Resolves once the track rests. Heavy work can wait for that, so it never costs the movement a picture. */
export const rest = () => (busy ? new Promise(done => waiting.push(done)) : Promise.resolve());

function begin() {
  const tabs = [...names.children], [back, on] = all.querySelectorAll('.direction-arrows button'), pill = Object.assign(document.createElement('span'), { className: 'direction-pill' }), voice = Object.assign(document.createElement('p'), { className: 'sr-only' });
  voice.setAttribute('role', 'status'); all.append(voice); names.append(pill); names.classList.add('is-ready'); notes[0].parentElement.classList.add('is-ready'); names.setAttribute('role', 'tablist');
  tabs.forEach((tab, i) => { tab.id = `tab-${slides[i].id}`; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', slides[i].id); slides[i].setAttribute('role', 'tabpanel'); slides[i].setAttribute('aria-labelledby', tab.id); });

  /* ---- Where the track is ---- */
  const last = slides.length - 1, step = () => (slides[last].offsetLeft - slides[0].offsetLeft) / last; let spots = [], wide = 0, at = 0, speed = 0, goal = null, opened = false, frame = 0, before = 0, held = false, theirs = false, quiet = 0, notched = false, turned = -1000;
  /* Where each name begins, and how wide it is. */
  function measure() { const from = names.getBoundingClientRect().left - names.scrollLeft; spots = tabs.map(tab => { const { left, width } = tab.getBoundingClientRect(); return [left - from, width]; }); }
  /* The surface behind the names lies between two of them while the track lies between two directions. On paper there is no track. */
  function follow() {
    const far = step(); if (!far) return index; const raw = clamp(track.scrollLeft / far, 0, last), near = Math.round(raw), place = Math.abs(raw - near) * far < 1 ? near : raw, i = Math.min(Math.floor(place), last - 1), [left, size] = spots[i].map((v, part) => v + (spots[i + 1][part] - v) * (place - i));
    pill.style.width = `${size}px`; pill.style.transform = `translateX(${left}px)`; names.scrollLeft = left + size / 2 - names.clientWidth / 2; return place;
  }
  /* Names that do not fit fade out on the side where there are more of them. */
  function edges() { const far = names.scrollWidth - names.clientWidth - names.scrollLeft; names.style.setProperty('--from', `${Math.min(names.scrollLeft, 32)}px`); names.style.setProperty('--to', `${clamp(far, 0, 32)}px`); }
  /* Pictures that are about to be seen, and with `live` what moves in them. */
  function soon(slide, live) { if (!slide) return; for (const image of slide.querySelectorAll(`[data-still="${document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'}"] img`)) image.loading = 'eager'; if (live) slide.dispatchEvent(new Event('soon')); }

  function choose(next) {
    index = next; tabs.forEach((tab, i) => { const mine = i === index; tab.setAttribute('aria-selected', mine); tab.tabIndex = mine ? 0 : -1; slides[i].inert = !mine; });
    [[back, -1, 'Previous'], [on, 1, 'Next']].forEach(([button, way, word]) => { const there = tabs[index + way], text = there ? `${word}: ${there.textContent}` : `${word} direction`; button.setAttribute('aria-disabled', !there); button.setAttribute('aria-label', text); button.title = there ? text : ''; });
    notes.forEach((note, i) => note.classList.toggle('is-away', i !== index)); unfold(); voice.textContent = '';
  }
  /* The closer look belongs to the arm. It opens when a visitor asks for it, and stays with the arm from then on. */
  function unfold(asked = opened) { opened = asked; closer.setAttribute('aria-expanded', opened); closer.firstElementChild.textContent = opened ? 'Show less' : 'Take a closer look'; more.classList.toggle('is-open', opened && slides[index].matches('[data-insertion]')); }
  closer.addEventListener('click', () => {
    all.classList.toggle('is-smooth', !calm.matches); unfold(!opened); if (opened) reveal();
  });
  /* As much of it as fits comes into sight, with the button that closes it. The directions end the page, which only gets
   * longer while the closer look opens, so this goes along with it picture by picture. Anybody can take over at once. */
  function reveal() {
    const { top, bottom } = closer.getBoundingClientRect(), far = Math.min(bottom + more.firstElementChild.scrollHeight + 48 - innerHeight, top - 24), from = scrollY, begun = performance.now(), hand = new AbortController(); if (far <= 0) return;
    for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(name, () => hand.abort(), { signal: hand.signal, passive: true });
    const move = now => { if (hand.signal.aborted) return; const t = calm.matches ? 1 : clamp((now - begun) / 700, 0, 1); scrollTo({ top: from + far * (1 - (1 - t) ** 3), behavior: 'instant' }); if (t < 1) requestAnimationFrame(move); else hand.abort(); }; move(begun);
  }
  /* The address names the direction that is shown, so a visitor who comes back or shares it finds the same one. */
  function arrived() {
    busy = theirs = false; for (const done of waiting.splice(0)) done(); for (const slide of slides) slide.classList.remove('is-passing');
    soon(slides[index], true); soon(slides[index - 1]); soon(slides[index + 1]); if (document.readyState !== 'complete') return;
    const hash = `#${slides[index].id}`; if (location.hash !== hash && (index || holder() >= 0)) history.replaceState(history.state, '', hash);
  }

  /* ---- Gliding. This is the exact solution of a spring without overshoot, so any step is fine. ---- */
  function glide(now) {
    const dt = Math.min((now - before) / 1000, .05), y = at - goal, j = (speed + y * QUICK) * dt, fade = Math.exp(-dt * QUICK); before = now; at = goal + (y + j) * fade; speed = (speed - j * QUICK) * fade;
    if (Math.abs(at - goal) < .4 && Math.abs(speed) < 12) { track.scrollLeft = goal; stop(); follow(); arrived(); return; } track.scrollLeft = at; frame = requestAnimationFrame(glide);
  }
  function stop() { cancelAnimationFrame(frame); frame = 0; goal = null; speed = 0; track.classList.remove('is-gliding'); }
  function go(next, { smooth = true } = {}) {
    clearTimeout(quiet); next = clamp(next, 0, last); const from = index; all.classList.toggle('is-smooth', smooth && !calm.matches); soon(slides[next], true); choose(next); const to = next * step(); if (Math.abs(track.scrollLeft - to) < 1) { stop(); follow(); arrived(); return; }
    if (!smooth || calm.matches) { stop(); track.scrollLeft = to; follow(); if (smooth) slides[next].animate([{ opacity: 0 }, { opacity: 1 }], 200); arrived(); return; }
    // What only flies past stays a picture.
    slides.forEach((slide, i) => slide.classList.toggle('is-passing', i !== next && i !== from && i > Math.min(from, next) && i < Math.max(from, next)));
    busy = true; if (goal === null) { at = track.scrollLeft; speed = 0; before = performance.now(); track.classList.add('is-gliding'); frame = requestAnimationFrame(glide); } goal = to;
  }
  /* A visitor takes hold of the track. It is theirs until it comes to rest. */
  function take() { clearTimeout(quiet); held = theirs = true; all.classList.add('is-smooth'); if (goal === null) return; cancelAnimationFrame(frame); frame = 0; goal = null; }
  function release() { held = false; clearTimeout(quiet); quiet = setTimeout(settle, 140); }
  function settle() { const place = follow(), next = Math.round(place); if (track.classList.contains('is-gliding') && Math.abs(place - next) > .002) go(next); else { stop(); if (next !== index) choose(next); arrived(); } }

  track.addEventListener('scroll', () => {
    const place = follow(); if (goal !== null) return; busy = true; const next = Math.round(place); if (next !== index) choose(next);
    const near = place > index ? index + 1 : place < index ? index - 1 : index; if (Math.abs(place - index) > .02) soon(slides[near], true); clearTimeout(quiet); if (!held) quiet = setTimeout(settle, 140);
  }, { passive: true });
  track.addEventListener('touchstart', take, { passive: true }); for (const name of ['touchend', 'touchcancel']) track.addEventListener(name, release, { passive: true });
  /* A trackpad moves the track like a finger does. A mouse wheel turns in notches, and a browser that snaps after each one
   * never gets anywhere, so one turn of it counts like a press on an arrow. Notches come in lines, in parts of 120, or on
   * a Mac in steps of 4.000244140625 pixels. */
  track.addEventListener('wheel', event => {
    const lines = event.deltaMode > 0, turn = event.shiftKey && !event.deltaX, side = turn ? event.deltaY : event.deltaX; if (!side || !turn && Math.abs(side) <= Math.abs(event.deltaY)) return;
    const fresh = event.timeStamp - turned > 160; turned = event.timeStamp; if (fresh) notched = lines || (turn ? event.wheelDeltaY : event.wheelDeltaX) % 120 === 0 || side * 4096 % 16385 === 0;
    if (!notched || !event.cancelable) { take(); release(); return; } event.preventDefault(); if (fresh) go(index + Math.sign(side));
  }, { passive: false });
  /* Everything in its place in a new size, unless a visitor is moving it. The names change their widths once more when their
   * typeface arrives. A page that is narrow for a moment only, as for a picture of all of it, tells nobody but the window. */
  function fit() {
    const was = wide; wide = step(); measure(); if (goal !== null) { const k = was ? wide / was : 1; at *= k; speed *= k; goal = index * wide; } else if (!theirs) track.scrollLeft = index * wide;
    follow(); edges();
  }
  const watch = new ResizeObserver(fit); for (const part of [track, ...tabs]) watch.observe(part); addEventListener('resize', fit); names.addEventListener('scroll', edges, { passive: true });

  /* ---- Names, arrows and addresses ---- */
  const say = () => { voice.textContent = `${tabs[index].textContent}, ${index + 1} of ${slides.length}`; };
  tabs.forEach((tab, i) => {
    let wait = 0; tab.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') wait = setTimeout(() => soon(slides[i], true), 90); }); tab.addEventListener('pointerleave', () => clearTimeout(wait));
    tab.addEventListener('click', event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); go(i); });
  });
  names.addEventListener('keydown', event => {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[event.key]; if (next === undefined || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault(); go((next + slides.length) % slides.length); tabs[index].focus({ preventScroll: true });
  });
  [[back, -1], [on, 1]].forEach(([button, way]) => { button.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') soon(slides[index + way], true); }); button.addEventListener('click', () => { if (button.getAttribute('aria-disabled') === 'true') return; go(index + way); say(); }); });
  /* A link may lead to a direction, to one of its old names, or to something inside it. */
  const holder = () => { let mark = null; try { mark = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { /* not an address in this page */ } if (mark && more.contains(mark)) { unfold(true); return slides.findIndex(slide => slide.matches('[data-insertion]')); } return mark ? slides.findIndex(slide => slide.contains(mark)) : -1; };
  addEventListener('hashchange', () => { const next = holder(); if (next >= 0) go(next); });

  wide = step(); measure(); choose(0); const first = holder(); if (first > 0) go(first, { smooth: false }); follow(); edges(); addEventListener('load', () => { const now = holder(); if (now > 0 && !busy) go(now, { smooth: false }); soon(slides[index + 1]); }, { once: true });
}
if (slides.length > 1 && getComputedStyle(track).overflowX === 'auto') begin();
