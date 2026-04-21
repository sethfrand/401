(function () {
  const hero = document.querySelector('.hero');
  const revealItems = document.querySelectorAll('.reveal');

  if (hero) {
    window.requestAnimationFrame(() => {
      hero.classList.add('is-loaded');
      revealItems.forEach((item) => {
        if (hero.contains(item)) {
          item.classList.add('is-visible');
        }
      });
    });
  }

  if (typeof window.IntersectionObserver !== 'function') {
    revealItems.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.16, rootMargin: '0px 0px -8% 0px' }
  );

  revealItems.forEach((item) => {
    if (!hero || !hero.contains(item)) {
      observer.observe(item);
    }
  });
})();
