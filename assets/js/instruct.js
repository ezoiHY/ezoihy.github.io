/* Pick an instruction, and the film of the real robot plays the part that belongs to it. */
export function begin(stage) {
  const film = stage.querySelector('video'), steps = [...stage.querySelectorAll('.direction-steps li')], buttons = [...stage.querySelectorAll('.direction-buttons button')], calm = matchMedia('(prefers-reduced-motion: reduce)');
  let turn = 0, end = 0, watch = 0; film.removeAttribute('controls'); stage.classList.add('is-ready');
  const mark = now => steps.forEach((step, i) => step.classList.toggle('is-on', i === now)), wait = ms => new Promise(done => setTimeout(done, calm.matches ? 0 : ms));
  function rest() { cancelAnimationFrame(watch); film.pause(); buttons.forEach(button => button.setAttribute('aria-pressed', 'false')); mark(-1); }
  /* The film stops where the part ends, to the frame and not to the quarter of a second that browsers report. */
  function follow() { if (film.currentTime >= end || film.ended) { rest(); return; } watch = requestAnimationFrame(follow); }
  async function play(button) {
    const mine = ++turn, asked = button.getAttribute('aria-pressed') === 'true'; rest(); if (asked) return;
    button.setAttribute('aria-pressed', 'true'); end = +button.dataset.to; film.preload = 'auto'; const ready = seek(+button.dataset.from).catch(() => false);
    // The instruction goes from one station to the next.
    mark(0); await wait(420); if (mine !== turn) return; mark(1); await wait(620); if (mine !== turn) return;
    const there = await ready; if (mine !== turn) return; mark(2);
    try { if (there === false) throw new Error('no film'); await film.play(); if (mine === turn) follow(); } catch { if (mine === turn) { rest(); film.controls = true; } }
  }
  /* The first picture of the part, before it plays. */
  async function seek(from) {
    if (film.readyState < 1) { film.load(); await new Promise((done, lost) => { film.addEventListener('loadedmetadata', done, { once: true }); film.addEventListener('error', lost, { once: true }); setTimeout(lost, 15000); }); }
    if (Math.abs(film.currentTime - from) > .02) { film.currentTime = from; await new Promise(done => { film.addEventListener('seeked', done, { once: true }); setTimeout(done, 4000); }); }
  }
  for (const button of buttons) { button.setAttribute('aria-pressed', 'false'); button.addEventListener('click', () => play(button)); }
  new IntersectionObserver((entries, watcher) => { if (entries.some(entry => entry.isIntersecting)) { watcher.disconnect(); film.poster = film.dataset.poster; } }, { rootMargin: '900px 0px' }).observe(film);
  new IntersectionObserver(([entry]) => { if (!entry.isIntersecting && !film.paused) { turn++; rest(); } }).observe(film); document.addEventListener('visibilitychange', () => { if (document.hidden) { turn++; rest(); } });
}
