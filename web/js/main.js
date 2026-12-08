// Marks the visitor's operating system so the matching download button is the highlighted one.
(() => {
  const platform = `${navigator.userAgentData?.platform ?? ''} ${navigator.userAgent}`.toLowerCase();
  const os = platform.includes('android') ? 'android' : platform.includes('win') ? 'windows' : platform.includes('linux') ? 'linux' : null;
  if (os) document.documentElement.dataset.os = os;
})();

// Scroll motion: text and components fade in as they enter the viewport, headings reveal word by word,
// and the product screens drift at their own depth while scrolling. Skipped when the visitor prefers
// reduced motion; without JavaScript everything is simply visible.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  root.classList.add('motion');

  // ---- word-by-word headings (re-split when the page language changes) ----
  const splitHeading = (heading) => {
    const text = (heading.dataset.i18n ? heading.textContent : heading.getAttribute('aria-label') ?? heading.textContent).trim();
    heading.setAttribute('aria-label', text);
    heading.classList.add('split');
    heading.replaceChildren(
      ...text.split(/\s+/).flatMap((word, i, all) => {
        const span = document.createElement('span');
        span.className = 'w';
        span.setAttribute('aria-hidden', 'true');
        span.style.setProperty('--i', String(i));
        span.textContent = word;
        return i < all.length - 1 ? [span, document.createTextNode(' ')] : [span];
      })
    );
  };
  const headings = document.querySelectorAll('main section:not(.hero) h2');
  for (const heading of headings) splitHeading(heading);
  document.addEventListener('coordslab:lang', () => {
    for (const heading of headings) {
      // The translation script has just replaced the heading text with plain text.
      heading.removeAttribute('aria-label');
      splitHeading(heading);
    }
  });

  // ---- fade-in on enter ----
  const targets = document.querySelectorAll(
    'main section:not(.hero) :is(.lead, .copy p, .head p, .statement p, .facts li, .axes-list li, .modes > div, .rows li, .platform, .note, .shot)'
  );
  for (const node of targets) {
    node.classList.add('reveal');
    const siblings = [...node.parentElement.children].filter((n) => n.classList.contains('reveal') || n === node);
    node.style.setProperty('--reveal-delay', `${Math.min(siblings.indexOf(node), 5) * 90}ms`);
  }
  const show = (node) => node.classList.add('in');
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) continue;
        show(entry.target);
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
  );
  for (const node of [...targets, ...document.querySelectorAll('.split')]) observer.observe(node);

  // ---- parallax: each .depth layer drifts between its --drift-from and --drift-to ----
  const wide = matchMedia('(min-width: 60rem)');
  const layers = [...document.querySelectorAll('.depth')].map((node) => {
    const style = getComputedStyle(node);
    return {
      node,
      from: parseFloat(style.getPropertyValue('--drift-from')) || 50,
      to: parseFloat(style.getPropertyValue('--drift-to')) || -50,
      y: 0,
    };
  });
  let queued = false;
  const update = () => {
    queued = false;
    const vh = innerHeight;
    for (const layer of layers) {
      if (!wide.matches) {
        layer.node.style.transform = '';
        layer.y = 0;
        continue;
      }
      const rect = layer.node.getBoundingClientRect();
      if (rect.bottom < -300 || rect.top > vh + 300) continue;
      const top = rect.top - layer.y; // position without the transform applied by this loop
      const progress = Math.min(1, Math.max(0, (vh - top) / (vh + rect.height)));
      layer.y = layer.from + (layer.to - layer.from) * progress;
      layer.node.style.transform = `translate3d(0, ${layer.y.toFixed(1)}px, 0)`;
    }
  };
  const schedule = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  update();
})();
