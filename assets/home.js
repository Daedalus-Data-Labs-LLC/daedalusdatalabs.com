(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Firefox on Android can load a visible tab before it has a viewport.
  function whenVisible(start) {
    const root = document.documentElement;
    const cold = !innerWidth || !innerHeight;
    if (!cold && !document.hidden) return start();
    if (cold) root.dataset.startup = 'pending';

    function ready() {
      if (document.hidden || !innerWidth || !innerHeight) return;
      window.removeEventListener('resize', ready);
      document.removeEventListener('visibilitychange', ready);
      if (!cold) return start();

      // Give the browser a frame for the heading and links before drawing the effects.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          root.dataset.startup = 'ready';
          start();
        });
      });
    }

    window.addEventListener('resize', ready);
    document.addEventListener('visibilitychange', ready);
    ready();
  }

  function intro() {
    const film = document.querySelector('.film video');
    const button = document.querySelector('.replay');
    if (!film.canPlayType('video/mp4')) return;
    let autoplay = false;

    function label(text) {
      button.querySelector('span').textContent = text;
      button.setAttribute('aria-label', text + ' the Daedalus animation');
    }

    function reset() {
      autoplay = false;
      film.pause();
      film.classList.remove('playing');
      film.removeAttribute('src');
      film.load();
      button.hidden = reduced.matches;
      label('Play');
    }

    function play() {
      if (reduced.matches) return;
      if (!film.hasAttribute('src')) film.src = film.dataset[document.documentElement.dataset.theme];
      film.play().catch(() => label('Play'));
    }

    button.addEventListener('click', () => {
      autoplay = false;
      if (film.paused) play();
      else film.pause();
    });
    film.addEventListener('playing', () => {
      film.classList.add('playing');
      label('Pause');
    });
    film.addEventListener('pause', () => {
      if (film.hasAttribute('src')) label(film.ended ? 'Replay' : 'Resume');
    });
    film.addEventListener('ended', () => {
      // Return to the matching still even if Android releases the last video frame.
      film.classList.remove('playing');
      label('Replay');
    });
    film.addEventListener('error', () => {
      button.hidden = true;
      film.classList.remove('playing');
    });
    document.addEventListener('themechange', reset);
    reduced.addEventListener('change', reset);
    reset();
    const atTop = () => !location.hash || location.hash === '#top';
    if (atTop()) {
      autoplay = !reduced.matches && !navigator.connection?.saveData;
      whenVisible(() => {
        if (autoplay && atTop() && !document.hidden && scrollY === 0) play();
      });
    }
  }

  function trade() {
    const input = document.getElementById('trade-rate');
    const cards = document.querySelector('.cards');
    const customer = Number(document.getElementById('customer-cards').value);
    const vendor = Number(document.getElementById('vendor-cards').value);
    const dollars = (cents) => '$' + (cents / 100).toFixed(2);

    function tilt(fraction) {
      if (reduced.matches) {
        cards.style.removeProperty('--turn');
        cards.style.removeProperty('--shine');
        return;
      }
      cards.style.setProperty('--shine', 8 + 85 * fraction + '%');
      cards.style.setProperty('--turn', -18 + 32 * fraction + 'deg');
    }

    function update() {
      const rate = input.valueAsNumber;
      const fraction = (rate - input.min) / (input.max - input.min);
      // Sterling rounds credit to whole cents before calculating the balance.
      const credit = Math.round((customer * rate) / 100);
      const due = vendor - credit;
      document.getElementById('trade-credit').textContent = dollars(credit);
      document.getElementById('rate-label').textContent = rate + '%';
      document.getElementById('payer').textContent =
        due > 0 ? 'Customer pays' : due < 0 ? 'You pay' : 'Even trade';
      document.getElementById('balance').textContent = dollars(Math.abs(due));
      input.setAttribute('aria-valuetext', rate + '%');
      input.style.setProperty('--pct', 100 * fraction + '%');
      tilt(fraction);
    }

    input.disabled = false;
    document.querySelector('.trade-demo .hint').hidden = false;
    input.addEventListener('input', update);
    reduced.addEventListener('change', update);
    update();

    cards.addEventListener('pointermove', (event) => {
      if (reduced.matches || event.pointerType !== 'mouse') return;
      const rect = cards.getBoundingClientRect();
      tilt(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)));
    });
    cards.addEventListener('pointerleave', () => {
      tilt((input.valueAsNumber - input.min) / (input.max - input.min));
    });
  }

  function instrument() {
    const gauge = document.querySelector('.instrument');
    const grades = Array.from(document.querySelectorAll('#grades div'), (row) => ({
      name: row.querySelector('dt').textContent,
      score: Number(row.querySelector('dd').textContent)
    }));
    const arc = gauge.querySelector('#goldarc');
    const hand = gauge.querySelector('.hand');
    const value = document.getElementById('score');
    let index = 0;
    let reading = grades[0].score;
    let frame;

    function draw(n) {
      reading = n;
      value.textContent = n.toFixed(1);
      arc.setAttribute('stroke-dasharray', 10 * n + ' 100');
      hand.setAttribute('transform', 'rotate(' + (27 * n - 135) + ' 200 200)');
    }

    function select(next, first = false) {
      cancelAnimationFrame(frame);
      index = (next + grades.length) % grades.length;
      const { name, score } = grades[index];
      gauge.querySelector('#metric').textContent = name;
      // Only announce the selected grade, not every intermediate animation frame.
      document.getElementById('grade-reading').textContent = name + ' ' + score.toFixed(1) + ' out of 10';
      if (reduced.matches) return draw(score);

      const from = first ? 0 : reading;
      const start = performance.now();
      function step(now) {
        const t = Math.min(1, Math.max(0, (now - start) / (first ? 1360 : 710)));
        draw(from + (score - from) * (1 - (1 - t) ** 4));
        if (t < 1) frame = requestAnimationFrame(step);
      }
      frame = requestAnimationFrame(step);
    }

    for (const control of gauge.querySelectorAll('button')) {
      control.hidden = false;
      control.addEventListener('click', () => select(index + (control.matches('.prev') ? -1 : 1)));
    }
    reduced.addEventListener('change', () => {
      cancelAnimationFrame(frame);
      draw(grades[index].score);
    });
    return () => select(index, true);
  }

  intro();
  trade();
  const startDial = instrument();
  if ('IntersectionObserver' in window && !reduced.matches) {
    const entrance = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entrance.unobserve(entry.target);
          if (entry.target.matches('.instrument')) startDial();
          else entry.target.classList.add('seen');
        }
      },
      { rootMargin: '0px 0px -8% 0px' }
    );
    document.querySelectorAll('.product, .instrument, .cards').forEach((el) => entrance.observe(el));
  }
})();
