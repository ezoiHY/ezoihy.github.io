/* A single selection controls the reading pane, illustration and shareable URL. */
(() => {
  'use strict';
  const root = document.querySelector('[data-research-map]');
  if (!root) return;
  const reset = root.querySelector('[data-map-hub]');
  const topics = [...root.querySelectorAll('[data-map-node]')].map(node => {
    const button = node.querySelector('[data-map-select]');
    return {
      node, button, slug:node.dataset.mapNode,
      anchor:node.querySelector('h3'),
      label:button.querySelector('.topic-title').textContent.trim(),
      context:document.getElementById(button.getAttribute('aria-controls')),
      evidence:[...node.querySelectorAll('.topic-projects a')],
    };
  });
  if (!topics.length || !reset) return;

  function plainClick(event) {
    return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button);
  }

  topics.forEach(topic => {
    const permalink = topic.node.querySelector('.topic-permalink');
    permalink.title = 'Copy link to this topic';
    permalink.querySelector('span').textContent = 'Copy link';
    permalink.setAttribute('aria-label', 'Copy link to ' + topic.label);
    permalink.addEventListener('click', event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      document.dispatchEvent(new CustomEvent('site:copy', {
        detail:{ text:permalink.href, message:'Topic link copied' }
      }));
    });

    // Only verified links create a relationship between two topics.
    const relations = document.createElement('div');
    relations.className = 'topic-relations';
    relations.textContent = 'Related';
    for (const other of topics) {
      if (topic === other) continue;
      const shared = topic.evidence.find(link => other.evidence.some(target => target.href === link.href));
      if (!shared) continue;
      const link = document.createElement('a');
      link.href = '#' + other.anchor.id;
      link.textContent = other.label;
      link.title = 'Also features ' + shared.textContent.trim();
      link.addEventListener('click', event => {
        if (!plainClick(event)) return;
        event.preventDefault();
        select(other, event);
        other.button.focus({ preventScroll:true });
      });
      relations.append(link);
    }
    if (relations.childElementCount) topic.node.querySelector('.topic-tools').prepend(relations);
  });

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 760px)');
  const pointer = matchMedia('(hover: hover) and (pointer: fine)');
  let selected;
  let preview;
  let animations = [];

  function illustrate(topic) {
    if (preview === topic) return;
    // Never crossfade from the complete, unenhanced stack on the first render.
    if (preview) root.classList.add('can-crossfade');
    preview?.node.classList.remove('is-previewed');
    preview = topic;
    preview.node.classList.add('is-previewed');
  }
  function settle() {
    animations.forEach(animation => animation.cancel());
    animations = [];
  }
  function show(next, animate = false) {
    if (next === selected && root.classList.contains('is-ready')) return;
    const moving = animate && !reduce.matches && !!root.animate;
    const before = moving && !narrow.matches ? topics.map(topic => topic.anchor.getBoundingClientRect().top) : [];
    settle();
    selected = next;
    if (selected) root.dataset.selected = selected.slug;
    else delete root.dataset.selected;
    reset.hidden = !selected;
    topics.forEach(topic => {
      const open = topic === selected;
      topic.button.disabled = false;
      topic.button.setAttribute('aria-expanded', String(open));
      topic.context.hidden = !open;
      topic.node.classList.toggle('is-expanded', open);
    });
    illustrate(selected || topics[0]);
    root.classList.add('is-ready');
    // Use the same scroll margin when a browser performs its native fragment
    // jump after panel selection. Keep the illustration in frame on desktop.
    if (selected) {
      const offset = narrow.matches ? 0 : selected.anchor.getBoundingClientRect().top - root.getBoundingClientRect().top;
      selected.anchor.style.setProperty('--topic-offset', offset + 'px');
    }
    if (!moving) return;

    // Text always keeps its final size. Redirect any in-flight label movement.
    const motion = { duration:240, easing:getComputedStyle(root).getPropertyValue('--motion-ease').trim() };
    const offsets = before.map((top, i) => top - topics[i].anchor.getBoundingClientRect().top);
    topics.forEach((topic, i) => {
      const dy = offsets[i] || 0;
      const from = { transform:'translateY(' + dy + 'px)' };
      if (Math.abs(dy) > 1) animations.push(topic.anchor.animate([from, { transform:'none' }], motion));
      if (selected === topic) {
        animations.push(topic.context.animate([{ ...from, opacity:0 }, { transform:'none', opacity:1 }], motion));
      } else if (!selected) {
        // The question travels with its heading, so only its opacity changes here.
        const question = topic.button.querySelector('.topic-summary');
        animations.push(question.animate([{ opacity:0 }, { opacity:1 }], motion));
      }
    });
  }
  function select(topic, event) {
    const hash = topic ? '#' + topic.anchor.id : '#research-interests';
    if (location.hash !== hash) history.pushState(history.state, '', hash);
    show(topic, !!event.detail);
    const target = narrow.matches && topic ? topic.anchor : root;
    const rect = target.getBoundingClientRect();
    if (rect.top < -10 || rect.top > innerHeight * .3) {
      target.scrollIntoView({ block:'start', behavior:reduce.matches || !event.detail ? 'instant' : 'smooth' });
    }
  }
  function restore(event) {
    const hash = location.hash;
    const topic = topics.find(item => '#' + item.anchor.id === hash);
    const previous = selected;
    show(topic);
    if (!hash || event?.persisted || (!topic && !previous)) return;

    // Some engines scroll to the fragment before the previous panel collapses.
    // Realign against the final layout, including links to demos below the list.
    const target = topic ? (narrow.matches ? topic.anchor : root.querySelector('h2'))
      : document.getElementById(hash.slice(1));
    if (target) requestAnimationFrame(() => {
      if (location.hash === hash) target.scrollIntoView({ block:'start', behavior:'instant' });
    });
  }
  topics.forEach(topic => {
    topic.button.addEventListener('click', event => select(selected === topic ? null : topic, event));
    topic.node.addEventListener('pointerenter', () => {
      if (!selected && !narrow.matches && pointer.matches) illustrate(topic);
    });
    topic.button.addEventListener('focus', () => {
      if (!selected && topic.button.matches(':focus-visible')) illustrate(topic);
    });
  });
  root.querySelector('.topic-list').addEventListener('pointerleave', () => illustrate(selected || topics[0]));
  reset.addEventListener('click', event => {
    const last = selected;
    select(null, event);
    last?.button.focus({ preventScroll:true });
  });
  reduce.addEventListener('change', settle);
  window.addEventListener('hashchange', restore);
  window.addEventListener('popstate', restore);
  window.addEventListener('pageshow', restore);
  restore();
})();
