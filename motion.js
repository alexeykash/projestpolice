/* Небольшие эффекты интерфейса без сторонних библиотек. */
(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;

  document.documentElement.classList.add('motion-ready');

  const revealObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' })
    : null;

  function observeVisibleBlocks() {
    document.querySelectorAll('[data-reveal]:not([data-reveal-ready])').forEach((element) => {
      if (element.closest('[hidden]')) return;
      element.dataset.revealReady = 'true';
      if (revealObserver) revealObserver.observe(element);
      else element.classList.add('is-visible');
    });
  }

  observeVisibleBlocks();
  const visibilityObserver = new MutationObserver(observeVisibleBlocks);
  visibilityObserver.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden']
  });
})();
