/* Fine manipulation: a robot arm that puts a peg in a hole, live. This file only decides when to fetch the scene in
 * insertion/. Without it, or without WebGL2 and a graphics card, the pictures and the curve that came with the page stay. */
const stage = document.querySelector('[data-insertion]');
if (stage) begin(stage);

function begin(stage) {
  const play = stage.querySelector('.insertion-play'), controls = stage.querySelector('.insertion-controls'); let loading = null;
  function fail(error) {
    if (error) console.warn(`Insertion: ${error.message}`);
    // On a phone the controls take up room. It closes only where that moves nothing a visitor is reading.
    stage.live = null; stage.classList.remove('is-live', 'is-waiting'); stage.classList.add('is-still'); stage.classList.toggle('is-short', stage.getBoundingClientRect().top > 0);
  }
  const load = () => (loading ||= import('./insertion/live.js').then(({ start }) => start(stage, { fail })).then(live => { stage.live = live; }).catch(fail));
  if (!window.WebGL2RenderingContext || !window.DecompressionStream) { fail(); return; }
  // Nothing moves and nothing large is fetched for people who asked for less, until they press something.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) {
    stage.classList.add('is-waiting'); play.dataset.state = 'paused'; play.setAttribute('aria-label', 'Run the arm'); play.title = 'Run the arm';
    const ask = async event => {
      const pressed = event.target.closest('button,input'); if (!pressed || loading) return;
      await load(); if (!stage.live || pressed === play) return;
      if (pressed.type === 'radio') pressed.dispatchEvent(new Event('change')); else pressed.click();
    };
    play.addEventListener('click', ask); controls.addEventListener('click', ask); return;
  }
  new IntersectionObserver((entries, watcher) => { if (entries.some(entry => entry.isIntersecting)) { watcher.disconnect(); load(); } }, { rootMargin: '700px 0px' }).observe(stage);
}
