/* The learning curve as a control: its marker picks how much practice the arm has had, the two buttons what it senses. */
import { clamp } from '../handover/space.js';

export function createCurve(stage, policies, use) {
  const plot = stage.querySelector('.insertion-plot'), marker = stage.querySelector('.insertion-marker'), end = +stage.querySelector('.insertion-learning').dataset.end, senses = [...stage.querySelectorAll('[name=sense]')];
  // The curves are read back from the page, so the marker always sits on the line that is drawn.
  const lines = Object.fromEntries(['touch', 'camera'].map(name => [name, stage.querySelector(`.insertion-line-${name} > path:last-child`).getAttribute('d').slice(1).split('L').map(p => p.split(' ').map(Number))]));
  const height = (name, x) => { const line = lines[name], i = line.findIndex(p => p[0] >= x); if (i < 1) return line[i < 0 ? line.length - 1 : 0][1]; const [a, b] = [line[i - 1], line[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / Math.max(b[0] - a[0], 1e-6); };
  let sense = 'touch', at = 100, stop = null, drag = null;
  const stops = () => policies.sets[sense], percent = item => clamp(item.hours / end * 100, 0, 100), nearest = x => stops().reduce((best, item) => (Math.abs(percent(item) - x) < Math.abs(percent(best) - x) ? item : best));

  function show() {
    marker.style.setProperty('--at', `${at.toFixed(2)}%`); marker.style.setProperty('--won', `${height(sense, at).toFixed(2)}%`); const x = stop ? percent(stop) : at;
    for (const cell of stage.querySelectorAll('[data-won]')) cell.textContent = `${Math.round(100 - height(cell.dataset.won, x))}%`;
    const hours = Math.round(stop.hours); stage.querySelector('[data-hours]').textContent = hours; marker.setAttribute('aria-valuenow', hours); marker.setAttribute('aria-valuetext', `${hours} hours, the peg goes in ${Math.round(100 - height(sense, x))}% of the time`);
  }
  function pick(item) { if (item === stop) return; stop = item; use({ ...item, sense }); }
  function settle() { marker.classList.add('is-settling'); at = percent(stop); show(); }
  function go(step) { const list = stops(), i = clamp(list.indexOf(stop) + step, 0, list.length - 1); pick(list[i]); settle(); }

  const place = event => { const box = plot.getBoundingClientRect(); return clamp((event.clientX - box.left) / box.width * 100, 0, 100); };
  plot.addEventListener('pointerdown', event => { if (event.button || drag) return; event.preventDefault(); marker.focus({ preventScroll: true }); plot.setPointerCapture(event.pointerId); drag = event.pointerId; marker.classList.toggle('is-settling', event.target !== marker && !marker.contains(event.target)); at = place(event); pick(nearest(at)); show(); });
  plot.addEventListener('pointermove', event => { if (event.pointerId !== drag) return; marker.classList.remove('is-settling'); at = place(event); pick(nearest(at)); show(); });
  const release = event => { if (event.pointerId !== drag) return; drag = null; settle(); }; plot.addEventListener('pointerup', release); plot.addEventListener('pointercancel', release);
  marker.addEventListener('keydown', event => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -99, End: 99, PageUp: 3, PageDown: -3 }[event.key]; if (!step || event.metaKey || event.ctrlKey || event.altKey) return; event.preventDefault(); go(step);
  });
  senses.forEach(input => input.addEventListener('change', () => { sense = stage.dataset.sense = input.value; stop = null; pick(nearest(at)); settle(); }));

  stage.dataset.sense = sense = senses.find(input => input.checked).value; pick(nearest(+stage.querySelector('.insertion-learning').dataset.start / end * 100)); at = percent(stop);
  return { show, go, get stop() { return stop; }, get sense() { return sense; } };
}
