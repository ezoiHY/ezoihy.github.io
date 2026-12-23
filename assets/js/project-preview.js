(() => {
  'use strict';
  const dialog = document.querySelector('#quick-look');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const cards = [...document.querySelectorAll('.project-card')].map(row => ({
    row,
    trigger: row.querySelector('[data-quick-trigger]'),
    template: row.querySelector('template[data-quick-content]'),
  })).filter(project => project.trigger && project.template);
  const body = dialog.querySelector('[data-quick-body]');
  const status = dialog.querySelector('[data-quick-status]');
  const counter = dialog.querySelector('[data-quick-count]');
  const previous = dialog.querySelector('.quick-prev');
  const next = dialog.querySelector('[data-quick-next]');
  let projects = [];
  let selected = 0;
  let opener;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const wrap = index => (index + projects.length) % projects.length;
  let drag, track, offset = 0, frame;
  function place(x) {
    offset = x;
    track.style.transform = x ? 'translate3d(' + x + 'px,0,0)' : '';
  }
  function clearTrack() {
    cancelAnimationFrame(frame);
    if (!track) return;
    place(0);
    track.querySelectorAll('[aria-hidden]').forEach(img => img.remove());
  }
  function stop() {
    drag = null;
    clearTrack();
  }
  function neighbor(side) {
    if (track.querySelector('[data-side="' + side + '"]')) return;
    const img = projects[wrap(selected + side)].template.content.querySelector('img').cloneNode();
    img.dataset.side = side;
    img.setAttribute('aria-hidden', 'true');
    img.style.left = side * 100 + '%';
    track.append(img);
  }
  // Critically damped, with position and release velocity in px and px/s.
  // Keeping the current offset lets another touch interrupt the return.
  function settle(distance, velocity) {
    if (reduce.matches || !distance) { stop(); return; }
    neighbor(-Math.sign(distance));
    const start = performance.now();
    const omega = 2 * Math.PI / .3;
    velocity = Math.max(-Math.abs(distance) * omega, Math.min(Math.abs(distance) * omega, velocity));
    function step(now) {
      const t = Math.max(0, now - start) / 1000;
      const x = (distance + (velocity + omega * distance) * t) * Math.exp(-omega * t);
      if (Math.abs(x) < .35) { stop(); return; }
      place(x);
      frame = requestAnimationFrame(step);
    }
    step(start);
  }
  function showProject(index, distance = 0, velocity = 0) {
    stop();
    body.toggleAttribute('data-step', !!distance);
    selected = wrap(index);
    body.replaceChildren(projects[selected].template.content.cloneNode(true));
    // The live case link includes the current filters, layout and comparison.
    const caseLink = projects[selected].row.querySelector('.project-case-link');
    body.querySelector('.quick-project-link').setAttribute('href', caseLink.getAttribute('href'));
    track = body.querySelector('.quick-track');
    const position = (selected + 1) + ' of ' + projects.length;
    counter.textContent = position;
    status.textContent = body.querySelector('h2').textContent + ', ' + position;
    dialog.scrollTop = 0;
    if (distance) settle(distance, velocity);
  }
  cards.forEach(card => {
    const { trigger } = card;
    trigger.hidden = false;
    trigger.addEventListener('click', () => {
      opener = trigger;
      projects = cards.filter(item => !item.row.hidden);
      previous.hidden = next.hidden = projects.length < 2;
      showProject(projects.indexOf(card));
      dialog.showModal();
      document.body.classList.add('quick-open');
    });
  });
  previous.addEventListener('click', event => showProject(selected - 1, event.detail ? -track.offsetWidth : 0));
  next.addEventListener('click', event => showProject(selected + 1, event.detail ? +track.offsetWidth : 0));
  dialog.querySelector('[data-quick-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    if (projects.length < 2 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      showProject(selected + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  // Only lock a horizontal drag. Vertical scrolling and pinch zoom stay native.
  body.addEventListener('pointerdown', event => {
    if (projects.length < 2 || event.pointerType !== 'touch' || !event.isPrimary || !event.target.closest('.quick-media')) return;
    cancelAnimationFrame(frame);
    drag = { id:event.pointerId, x:event.clientX, y:event.clientY, start:offset, width:track.offsetWidth,
      last:event.clientX, time:event.timeStamp, velocity:0, active:false, still:reduce.matches };
  });
  body.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (!drag.active) {
      if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(event.clientY - drag.y)) return;
      drag.active = true;
      body.setPointerCapture(event.pointerId);
      if (!drag.still) { neighbor(-1); neighbor(1); }
    }
    const elapsed = Math.max(8, event.timeStamp - drag.time);
    drag.velocity = drag.velocity * .45 + .55 * (event.clientX - drag.last) * 1000 / elapsed;
    drag.time = event.timeStamp;
    drag.last = event.clientX;
    if (!drag.still) place(Math.max(-drag.width, Math.min(drag.width, drag.start + dx)));
  });
  function release(event) {
    // Transferring implicit capture from the image emits a bubbling loss first.
    if (event.type === 'lostpointercapture' && event.target !== body) return;
    if (drag?.id !== event.pointerId) return;
    const { active, x, width, time, velocity, still } = drag;
    drag = null;
    if (!active || event.type !== 'pointerup') { settle(offset, 0); return; }
    const speed = event.timeStamp - time < 80 ? velocity : 0;
    const projected = (still ? event.clientX - x : offset) + speed * .10;
    if (Math.abs(projected) < width * .27) { settle(offset, speed); return; }
    const direction = projected < 0 ? 1 : -1;
    showProject(selected + direction, still ? 0 : offset + direction * width, speed);
  }
  ['pointerup','pointercancel','lostpointercapture'].forEach(type => body.addEventListener(type, release));
  reduce.addEventListener('change', () => {
    // A preference change settles motion without swallowing a gesture in progress.
    if (!reduce.matches) return;
    if (drag) drag.still = true;
    clearTrack();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    stop();
    document.body.classList.remove('quick-open');
    if (!document.querySelector('dialog[open]')) opener?.focus({ preventScroll: true });
  });
})();
