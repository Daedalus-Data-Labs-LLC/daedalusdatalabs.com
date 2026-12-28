(() => {
  const root = document.documentElement;
  const header = document.querySelector('.nav');
  const button = header.querySelector('.theme');
  const meta = document.querySelector('meta[name="theme-color"]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function applyTheme(theme) {
    root.dataset.theme = theme;
    const dark = theme === 'dark';
    button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    button.setAttribute('aria-label', button.title);
    meta.content = dark ? '#0B1526' : '#F4F3EF';
    document.dispatchEvent(new Event('themechange'));
  }

  applyTheme(root.dataset.theme);
  button.hidden = false;
  button.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('daedalus-theme', next);
    } catch {}
    if (document.startViewTransition && !reduced.matches) {
      const { left, top, width, height } = button.getBoundingClientRect();
      root.style.setProperty('--theme-center', `${left + width / 2}px ${top + height / 2}px`);
      document.startViewTransition(() => applyTheme(next));
    } else {
      applyTheme(next);
    }
  });

  // Keep wrapped navigation clear of fragment links. On short screens let it scroll away.
  function sizeHeader() {
    const height = Math.ceil(header.getBoundingClientRect().height);
    const unpin = height > innerHeight * 0.4;
    header.classList.toggle('unpinned', unpin);
    root.style.setProperty('--nav-height', (unpin ? 0 : height) + 'px');
  }
  sizeHeader();
  if ('ResizeObserver' in window) new ResizeObserver(sizeHeader).observe(header);
  window.addEventListener('resize', sizeHeader);

  const links = Array.from(header.querySelectorAll('.links a[href^="#"]'), (link) => ({
    link,
    target: document.querySelector(link.hash).closest('section')
  }));
  function currentSection() {
    // A tall screen can show the next product below a selected section, or
    // leave several anchors at the same final scroll position.
    const atBottom = scrollY + root.clientHeight >= root.scrollHeight - 1;
    const selected = links.find(({ link }) => link.hash === location.hash);
    if (selected) {
      const top = Math.max(0, header.getBoundingClientRect().bottom);
      const gap = selected.target.getBoundingClientRect().top - top;
      // Allow for scroll-padding and fractional CSS pixels at the sticky header.
      if (gap >= -1 && (gap <= 3 || atBottom)) return selected;
    }
    if (atBottom) return links[links.length - 1];

    const middle = innerHeight * 0.45;
    return links.find(({ target }) => {
      const rect = target.getBoundingClientRect();
      return rect.top <= middle && rect.bottom > middle;
    });
  }

  function markSection() {
    header.classList.toggle('stuck', scrollY > 2);
    if (!links.length) return;
    const current = currentSection();
    for (const { link } of links) {
      if (link === current?.link) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  markSection();
  window.addEventListener('scroll', markSection, { passive: true });
  window.addEventListener('resize', markSection);
  window.addEventListener('hashchange', markSection);
})();
