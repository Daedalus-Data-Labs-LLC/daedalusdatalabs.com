(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Smooth input in elapsed milliseconds rather than frames. Only request frames while
  // catching up to a new pointer position or slider value, even on a high-polling-rate mouse.
  function reflections(surface, draw, rest = 0.5) {
    let position = rest;
    let target = rest;
    let previous;
    let frame;
    let bounds;

    function tick(now) {
      const distance = target - position;
      const done = Math.abs(distance) < 0.0005;
      position = done ? target : target - distance * Math.exp(-Math.max(0, now - previous) / 64);
      previous = now;
      draw(position);
      if (done) {
        surface.classList.remove('tracking');
        frame = null;
      } else {
        frame = requestAnimationFrame(tick);
      }
    }

    function move(next) {
      target = next;
      if (frame != null || target === position || reduced.matches) return;
      previous = performance.now();
      surface.classList.add('tracking');
      frame = requestAnimationFrame(tick);
    }

    surface.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse' || reduced.matches) return;
      bounds ??= surface.getBoundingClientRect();
      move(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)));
    });
    surface.addEventListener('pointerleave', () => {
      bounds = null;
      move(rest);
    });
    window.addEventListener('resize', () => { bounds = null; });
    reduced.addEventListener('change', () => {
      cancelAnimationFrame(frame);
      frame = null;
      surface.classList.remove('tracking');
      position = target = rest;
      draw(rest);
    });
    draw(rest);
    return (value) => {
      rest = value;
      move(value);
    };
  }

  // Firefox can report a zero-size or one-pixel viewport while attaching the tab.
  function firstLayout() {
    const root = document.documentElement;
    const sized = innerWidth > 1 && innerHeight > 1;
    if (sized && !root.dataset.startup) return intro();

    const hash = location.hash;
    const home = !hash || hash === '#top';
    if (home && root.dataset.startup === 'ready') return intro();
    // A late script must not hide content that is already on screen.
    const unpainted = 'PerformancePaintTiming' in window && !performance.getEntriesByType('paint').length;
    if (home && (!sized || unpainted)) root.dataset.startup = 'initial';

    function showPage() {
      root.dataset.startup = 'ready';
      window.removeEventListener('scroll', showPage);
    }

    function restoreLink() {
      const target = document.getElementById(hash.slice(1));
      if (!target || location.hash !== hash) return;
      const align = () => target.scrollIntoView({ behavior: 'instant' });
      align();

      // Firefox can replace a tablet layout with the phone width. Reflow can
      // change scrollY too, so only cancel a jump made at the original width.
      const position = scrollY;
      const width = innerWidth;
      const pending = new AbortController();
      window.addEventListener(
        'scroll',
        () => {
          if (innerWidth === width && scrollY !== position) pending.abort();
        },
        { signal: pending.signal, passive: true }
      );
      window.addEventListener(
        'resize',
        () => {
          pending.abort();
          if (innerWidth !== width && location.hash === hash) align();
        },
        { signal: pending.signal, once: true }
      );
    }

    function onResize() {
      if (innerWidth <= 1 || innerHeight <= 1) return;
      window.removeEventListener('resize', onResize);
      if (!home) {
        showPage();
        restoreLink();
        return intro();
      }
      // A restored tab can already be scrolled past the intro.
      if (scrollY) showPage();
      else window.addEventListener('scroll', showPage);

      function addArtwork() {
        // Give text and navigation one frame before starting the animation.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            showPage();
            intro();
          });
        });
      }

      // Only the artwork waits for fonts. A stalled request must not hold it indefinitely.
      if (root.dataset.startup !== 'initial' || !root.dataset.font) return addArtwork();
      const limit = new Promise((resolve) => setTimeout(resolve, 300));
      Promise.race([document.fonts.ready, limit]).then(addArtwork);
    }
    if (sized) onResize();
    else window.addEventListener('resize', onResize);
  }

  // The layers are also the still. Only run the assembly when the mark comes into view.
  function intro() {
    const emblem = document.querySelector('.emblem');
    const connection = navigator.connection;
    if (!('IntersectionObserver' in window)) return;

    const shine = emblem.querySelector('.shine');
    reflections(emblem, (x) => {
      shine.style.transform = `translateX(${(x - 0.5) * 150}%) skewX(-15deg)`;
    });
    emblem.addEventListener('animationend', (event) => {
      if (event.animationName === 'sweep') emblem.classList.add('lit');
    });

    let visible = false;
    let observer;

    function sync() {
      emblem.classList.toggle('paused', document.hidden);
      const active = visible && !reduced.matches && !connection?.saveData &&
        document.documentElement.dataset.artwork !== 'fallback';
      emblem.classList.toggle('assembling', active);
      if (!active) emblem.classList.remove('lit');
    }

    function observe() {
      observer?.disconnect();
      const inset = parseFloat(document.documentElement.style.getPropertyValue('--nav-height')) || 0;
      observer = new IntersectionObserver(
        (entries) => {
          // The square has clear space around the mark. Don't start on a sliver or
          // reset if the user reverses direction part way through a scroll.
          const { intersectionRatio } = entries[entries.length - 1];
          if (intersectionRatio >= 0.3) visible = true;
          if (intersectionRatio <= 0.1) visible = false;
          sync();
        },
        { threshold: [0.1, 0.3], rootMargin: `-${inset}px 0px 0px` }
      );
      observer.observe(emblem);
    }

    // Wait for the artwork and restored scroll position before the first entrance.
    if (document.readyState === 'complete') observe();
    window.addEventListener('pageshow', observe);
    window.addEventListener('resize', observe);
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    connection?.addEventListener?.('change', sync);
  }

  function trade() {
    const input = document.getElementById('trade-rate');
    const cards = document.querySelector('.cards');
    const customer = Number(document.getElementById('customer-cards').value);
    const vendor = Number(document.getElementById('vendor-cards').value);
    const dollars = (cents) => '$' + (cents / 100).toFixed(2);

    const foil = cards.querySelector('.foil');
    const highlights = cards.querySelectorAll('.shine');
    const fraction = () => (input.valueAsNumber - input.min) / (input.max - input.min);
    const tilt = reflections(cards, (x) => {
      foil.style.rotate = reduced.matches ? '' : `y ${-18 + 32 * x}deg`;
      for (const light of highlights) {
        light.style.transform = reduced.matches ? '' : `translateX(${58 * (x - 0.5)}%)`;
      }
    }, fraction());

    function update() {
      const rate = input.valueAsNumber;
      const ratio = fraction();
      // Sterling rounds credit to whole cents before calculating the balance.
      const credit = Math.round((customer * rate) / 100);
      const due = vendor - credit;
      document.getElementById('trade-credit').textContent = dollars(credit);
      document.getElementById('rate-label').textContent = rate + '%';
      document.getElementById('payer').textContent =
        due > 0 ? 'Customer pays' : due < 0 ? 'You pay' : 'Even trade';
      document.getElementById('balance').textContent = dollars(Math.abs(due));
      input.setAttribute('aria-valuetext', rate + '%');
      input.style.setProperty('--pct', 100 * ratio + '%');
      tilt(ratio);
    }

    input.disabled = false;
    document.querySelector('.trade-demo .hint').hidden = false;
    input.addEventListener('input', update);
    update();
  }

  function instrument() {
    const gauge = document.querySelector('.instrument');
    const grades = Array.from(document.querySelectorAll('#grades div'), (row) => ({
      name: row.querySelector('dt').textContent,
      score: Number(row.querySelector('dd').textContent)
    }));
    const left = gauge.querySelector('.arc.start svg');
    const right = gauge.querySelector('.arc.end svg');
    const hand = gauge.querySelector('.hand');
    const value = document.getElementById('score');
    const metric = document.getElementById('metric');
    const announcement = document.getElementById('grade-reading');
    let index = 0;
    let movement = [];
    let selected = false;

    // The needle, arc and two digit columns all share one browser timeline.
    const digits = [0, 1].map(() => {
      const strip = document.createElement('span');
      strip.textContent = '0\n1\n2\n3\n4\n5\n6\n7\n8\n9';
      return strip;
    });
    const pose = (n) => [27 * n - 135, Math.floor(n), Math.round(n * 10) % 10];
    const rotate = (angle) => `rotate(${angle}deg)`;
    const roll = (n) => `translateY(${-n}em)`;
    let from = pose(grades[0].score);
    let to = from;

    function stop() {
      for (const animation of movement) {
        animation.onfinish = null;
        animation.cancel();
      }
      movement = [];
    }

    function settle() {
      stop();
      gauge.classList.remove('moving');
      value.textContent = grades[index].score.toFixed(1);
      left.style.transform = rotate(Math.min(0, to[0]));
      right.style.transform = rotate(Math.max(0, to[0]));
      hand.style.transform = rotate(to[0]);
    }

    function select(next, first = false) {
      // If a second click interrupts the sweep, continue from its exact position.
      const progress = movement[0]?.effect.getComputedTiming().progress ?? 1;
      from = first ? pose(0) : to.map((end, i) => from[i] + (end - from[i]) * progress);
      stop();
      index = (next + grades.length) % grades.length;
      const { name, score } = grades[index];
      to = pose(score);
      metric.textContent = name;
      if (!first) {
        selected = true;
        announcement.textContent = name + ' ' + score.toFixed(1) + ' out of 10';
      }
      if (reduced.matches || !hand.animate || from[1] >= 10 || to[1] >= 10) return settle();

      gauge.classList.add('moving');
      value.replaceChildren(digits[0], '.', digits[1]);
      const timing = {
        duration: first ? 1460 : 760,
        easing: 'cubic-bezier(0.32, 0, 0.16, 1)',
        fill: 'both'
      };
      const [start] = from;
      const [end] = to;
      const arc = [{ angle: start, offset: 0 }, { angle: end, offset: 1 }];
      // Crossing noon hands the fill from one half of the gauge to the other.
      if (start * end < 0) arc.splice(1, 0, { angle: 0, offset: start / (start - end) });
      const sweep = (clamp) => arc.map(({ angle, offset }) => ({ transform: rotate(clamp(0, angle)), offset }));
      movement = [
        hand.animate({ transform: [rotate(start), rotate(end)] }, timing),
        left.animate(sweep(Math.min), timing),
        right.animate(sweep(Math.max), timing),
        digits[0].animate({ transform: [roll(from[1]), roll(to[1])] }, timing),
        digits[1].animate({ transform: [roll(from[2]), roll(to[2])] }, timing)
      ];
      movement[0].onfinish = settle;
    }

    for (const control of gauge.querySelectorAll('button')) {
      control.hidden = false;
      control.addEventListener('click', () => select(index + (control.matches('.prev') ? -1 : 1)));
    }
    reduced.addEventListener('change', settle);
    return () => {
      if (!selected) select(index, true);
    };
  }

  firstLayout();
  trade();
  const startDial = instrument();
  if ('IntersectionObserver' in window && !reduced.matches) {
    const entrance = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        entrance.unobserve(target);
        if (document.documentElement.dataset.startup === 'initial') continue;
        if (target.matches('.instrument')) startDial();
        else if (target.matches('.kicker')) target.closest('.product').classList.add('seen');
        else target.classList.add('seen');
      }
    });
    // The product introductions, pictures and instruments can be several screens apart on mobile.
    document.querySelectorAll('.product .kicker, .photo, .instrument, .cards, .closing')
      .forEach((el) => entrance.observe(el));
  }
})();
