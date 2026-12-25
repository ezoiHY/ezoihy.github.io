/* The cup at the end of the Research page. Whoever takes it meets a robot's hand that holds it out: my research vision, as
 * something to try. It is one cup, so it moves from the footer into the robot's hand, and back when the room closes. Both
 * ways can be turned round while they last. The address says that the room is open (#vision), so a link leads there and
 * Back closes it. What is in the room is fetched when somebody reaches for the cup: see handover.js. */
const cup = document.querySelector('.cup'), room = document.querySelector('.cup-room'), root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)');
const inside = room.querySelector('.cup-inside'), stage = room.querySelector('.handover'), seat = room.querySelector('.handover-seat'), flight = room.querySelector('.cup-flight'), shut = room.querySelector('.cup-close');
const ADDRESS = '#vision', loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise(done => addEventListener('load', done, { once: true }));

let going = [], way = 0, turns = 0, waiting = [], scene = null, bringing = null;   // what moves, and whether the room opens (1) or closes (-1)
const quiet = () => (room.open && !way ? loaded : new Promise(done => waiting.push(done)));
const bring = () => (bringing ||= import('./handover.js').then(({ begin }) => { scene = begin(stage, quiet); }).catch(() => stage.classList.add('is-still')));

/* ---- The way of the cup ---- */
const middle = part => { const { left, top, width, height } = part.getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2, size: width }; };
const inSight = part => { const { top, bottom } = part.getBoundingClientRect(); return top < innerHeight && bottom > 0; };
/* Up first and then across, like a hand would do it, on springs that do not overshoot. The cup leans a little as it goes. */
function carry(from, to, duration) {
  const { width: w, height: h } = flight.getBoundingClientRect(), spring = (t, late, response) => { const k = 2 * Math.PI * Math.max(t - late, 0) / response; return 1 - Math.exp(-k) * (1 + k); }, end = duration / 1000;
  const mix = (a, b, k) => a + (b - a) * k, [first, then] = from.y > to.y ? [[0, .44], [.035, .52]] : [[.02, .46], [0, .44]], steps = Array.from({ length: 37 }, (_, i) => {
    const t = end * i / 36, up = spring(t, ...first) / spring(end, ...first), over = spring(t, ...then) / spring(end, ...then), lean = Math.max(-7, Math.min(7, (to.x - from.x) / 40)) * 4 * over * (1 - over);
    return { transform: `translate(${mix(from.x, to.x, over) - w / 2}px,${mix(from.y, to.y, up) - h / 2}px) rotate(${lean}deg) scale(${Math.exp(mix(Math.log(from.size / w), Math.log(to.size / w), over))})` };
  });
  return flight.animate(steps, { duration, fill: 'both' });
}
const fade = (part, from, to, duration, delay = 0, more = {}) => part.animate([{ opacity: from }, { opacity: to }], { duration, delay, easing: 'ease-out', fill: 'both', ...more });
const rise = (part, delay) => part.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
const veil = { pseudoElement: '::before' };

/* Lets everything move, and says when it has arrived. */
function move(next, parts) { way = next; if (parts) going = parts; else for (const part of going) part.reverse(); const turn = ++turns; Promise.all(going.map(part => part.finished)).then(() => { if (turn === turns) arrive(); }, () => {}); }
function arrive() {
  if (way < 0) { room.close(); tidy(); return; }
  settle(); for (const done of waiting.splice(0)) loaded.then(done);
}
function settle() { turns++; way = 0; for (const part of going.splice(0)) part.cancel(); room.classList.remove('is-moving'); }
/* The room is gone, and the cup stands where it stood. */
function tidy() { settle(); cup.classList.remove('is-taken'); delete root.dataset.covered; scene?.hide(); }

/* ---- Opening and closing ---- */
function enter() {
  if (way > 0 || room.open && !way) return; if (way < 0) { root.dataset.covered = ''; move(1); quiet().then(() => scene?.show()); return; }
  const from = inSight(cup) && !calm.matches ? middle(cup) : null; if (!room.open) room.showModal(); room.scrollTop = 0; root.dataset.covered = ''; cup.classList.add('is-taken'); bring().then(() => { if (room.open) scene?.show(); });
  if (!from) { move(1, [fade(room, 0, 1, 180)]); return; }
  const { width, height } = seat.getBoundingClientRect(); Object.assign(flight.style, { width: `${width}px`, height: `${height}px` }); room.classList.add('is-moving');
  move(1, [
    carry(from, middle(seat), 760), fade(room, 0, 1, 320, 0, veil), fade(stage, 0, 1, 380, 60), rise(inside.querySelector('.cup-words'), 160), rise(inside.querySelector('figcaption'), 260), fade(shut, 0, 1, 260, 300),
    // The hands appear round the cup once it is there.
    ...[...stage.children].map(part => fade(part, 0, 1, 280, 590)),
  ]);
}
function leave() {
  if (!room.open || way < 0) return;
  // The directions wake up first, so that this does not cost the movement a picture.
  delete root.dataset.covered; document.querySelector('.direction:not([inert])')?.dispatchEvent(new Event('soon')); if (way > 0) { move(-1); return; }
  const at = middle(seat), to = inSight(cup) && !calm.matches ? middle(cup) : null; if (!to) { move(-1, [fade(room, 1, 0, 160)]); return; }
  const from = scene?.part();
  Object.assign(flight.style, { width: `${at.size}px`, height: `${at.size * 386 / 268}px` }); room.classList.add('is-moving');
  move(-1, [carry(from ? { ...from, size: from.size * at.size } : at, to, 620), fade(inside, 1, 0, 170), fade(shut, 1, 0, 120), fade(room, 1, 0, 360, 70, veil)]);
}
/* The search closes it too, before it opens itself. */
room.addEventListener('close', () => { if (room.open) return; if (cup.classList.contains('is-taken')) tidy(); if (location.hash === ADDRESS) forget(); });

/* ---- The address ---- */
const forget = () => { if (history.state?.cup) history.back(); else history.replaceState(history.state, '', location.pathname + location.search); };
const goBack = () => { leave(); forget(); };
cup.addEventListener('click', event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); enter(); history.pushState({ cup: true }, '', ADDRESS); });
shut.addEventListener('click', goBack);
room.addEventListener('cancel', event => { event.preventDefault(); goBack(); });
let pressed = null; room.addEventListener('pointerdown', event => { pressed = event.target; }); room.addEventListener('click', event => { if (event.target === pressed && (pressed === room || pressed === inside)) goBack(); });
addEventListener('popstate', () => { if (location.hash === ADDRESS) enter(); else leave(); });

/* ---- Somebody reaches for it ---- */
for (const name of ['pointerenter', 'touchstart']) cup.addEventListener(name, () => { bring().then(() => scene?.load()); }, { once: true, passive: true });
/* The first time it is in sight, it rocks once, as if somebody had touched the table. */
if (!calm.matches) new IntersectionObserver((entries, watcher) => {
  if (!entries.some(entry => entry.isIntersecting)) return; watcher.disconnect();
  setTimeout(() => { if (!room.open && !cup.matches(':hover')) cup.firstElementChild.animate([0, -5, 3.2, -1.8, .9, 0].map(lean => ({ transform: `rotate(${lean}deg)`, easing: 'cubic-bezier(.37,0,.63,1)' })), 1050); }, 500);
}, { threshold: 1 }).observe(cup);

// The page itself has opened the room when the address asked for it.
if (room.open) { root.dataset.covered = ''; cup.classList.add('is-taken'); loaded.then(() => bring()).then(() => { if (room.open) scene?.show(); }); } else if (location.hash === ADDRESS) enter();
