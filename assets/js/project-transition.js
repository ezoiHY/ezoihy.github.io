// The browser owns navigation and scroll restoration. Name just the image pair
// involved in this navigation, reusing the same history entry on Back.
(() => {
  if (!window.navigation || !('onpagereveal' in window)) return;
  const { home, projects } = document.currentScript.dataset;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let pressed = null;
  addEventListener('pointerdown', event => { pressed = event.target.closest?.('[data-project-url]') || null; }, { capture: true, passive: true });

  function visible(image) {
    const bounds = image?.getBoundingClientRect();
    return bounds?.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight &&
      bounds.right > 0 && bounds.left < innerWidth;
  }

  // A case study pairs its own hero with the archive, and with any project it arrives from.
  // Leaving for another project, a list page or a case study names that project's picture.
  function matchingImage(other, arriving) {
    if (document.querySelector('dialog[open]')) return null;
    const hero = document.querySelector('.project-detail .project-figure img');
    if (other.pathname === home || other.pathname === projects) {
      if (other.searchParams.get('view') === 'list') return null;
      return hero;
    }
    if (hero && arriving) return hero;
    if (document.querySelector('[data-project-explorer][data-view="list"]')) return null;
    // The picture that was pressed or focused wins; otherwise the archive's small index
    // thumbnails yield to the larger card images.
    const frames = [...document.querySelectorAll('[data-project-url]')]
      .filter(item => item.dataset.projectUrl === other.pathname)
      .sort((a, b) => Number(a.matches('[data-project-index] *')) - Number(b.matches('[data-project-index] *')));
    const chosen = frames.find(item => item === pressed) || frames.find(item => item.contains(document.activeElement));
    if (chosen) frames.unshift(chosen);
    for (const frame of frames) {
      const image = frame.querySelector('.project-visual img, .selected-project-image img, .project-index-thumb img, .related-thumb img');
      if (visible(image)) return image;
    }
    return null;
  }

  function pair(transition, entry, arriving) {
    if (!transition) return;
    // Skipping a snapshot rejects ready, including normal outgoing-page teardown.
    // Navigation still finishes. Observe that rejection before deciding to skip.
    transition.ready.catch(() => {});
    const image = entry?.url && !reduced.matches ? matchingImage(new URL(entry.url), arriving) : null;
    if (!visible(image)) {
      transition.skipTransition();
      return;
    }
    image.style.viewTransitionName = 'project-image';
    transition.finished.then(() => { image.style.viewTransitionName = ''; });
  }
  addEventListener('pageswap', event => pair(event.viewTransition, event.activation?.entry, false));
  addEventListener('pagereveal', event => pair(event.viewTransition, navigation.activation?.from, true));
})();
