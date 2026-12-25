/* When the live parts of the Research page are fetched, and what happens without them. Every one of them has pictures
 * and words that came with the page. They stay where there is no WebGL2 or graphics card. `more` belongs to the same
 * scene but stands somewhere else, so it is told the same things. Files are fetched as soon as they may be needed, but
 * a scene is only put together once the stage rests, so that this never costs its movement a picture. */
import { covered } from './loop.js';
import { rest } from './switcher.js';

export function prepare(stage, { what, play, controls, more, bring }) {
  let loading = null; const mark = (name, on) => { for (const part of [stage, more]) part?.classList.toggle(name, on); };
  /* The round button says what it will do next. */
  function label(paused) { const words = `${paused ? 'Run' : 'Pause'} ${what}`; play.dataset.state = paused ? 'paused' : 'playing'; play.setAttribute('aria-label', words); play.title = words; }
  function fail(error) {
    if (error) console.warn(`${what}: ${error.message}`);
    // The controls disappear, but the room they take up on a phone stays: nothing may move under a visitor's eyes.
    stage.live = null; mark('is-live', false); mark('is-waiting', false); mark('is-still', true);
  }
  const load = () => (loading ||= bring().then(({ start }) => start(stage, { fail, label, mark, more, rest })).then(live => { if (stage.classList.contains('is-still')) return; stage.live = live; mark('is-waiting', false); mark('is-live', true); stage.classList.add('is-arriving'); setTimeout(() => stage.classList.remove('is-arriving'), 600); }).catch(fail));
  if (!window.WebGL2RenderingContext || !window.DecompressionStream) { fail(); return; }
  // Nothing moves and nothing large is fetched for people who asked for less, until they press something.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) {
    mark('is-waiting', true); label(true);
    const ask = async event => {
      const pressed = event.target.closest('button,input'); if (!pressed || loading) return;
      await load(); if (!stage.live || pressed === play) return;
      if (pressed.matches('input')) pressed.dispatchEvent(new Event('change')); else pressed.click();
    };
    play.addEventListener('click', ask); controls.addEventListener('click', ask); return;
  }
  // The switcher says when a direction is about to be shown, and cup.js when it can be seen again. One that flies past while
  // the stage moves on is not asked for.
  new IntersectionObserver((entries, watcher) => { if (entries.some(entry => entry.isIntersecting) && !stage.inert && !covered()) { watcher.disconnect(); load(); } }, { rootMargin: '240px 0px' }).observe(stage);
  stage.addEventListener('soon', () => { load(); stage.live?.loop.look(); });
}
