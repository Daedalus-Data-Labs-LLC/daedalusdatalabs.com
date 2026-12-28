// Offline layout checks with both local and fallback fonts and classic scrollbars.
const { chromium } = require('playwright');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');

const pages = ['/', '/sterling/support/', '/sterling/privacy/'];
const widths = [
  240, 280, 281, 320, 355, 356, 360, 361, 390, 460, 461, 480, 481, 640, 641, 760, 761, 768, 807, 808, 900, 901,
  980, 981, 1160, 1440
];

async function inspectLayout() {
  const root = document.documentElement;
  const problems = [];
  const rate = document.querySelector('#trade-rate');
  if (rate) {
    if (matchMedia('(max-width: 760px)').matches) {
      const heading = document.querySelector('.hero h1').getBoundingClientRect();
      const film = document.querySelector('.hero .film').getBoundingClientRect();
      if (film.top < heading.bottom) problems.push('artwork before the phone heading');
    }
    rate.value = '60'; // Largest balance in the example
    rate.dispatchEvent(new Event('input'));
    // Check the longest metric and the contents usually folded into details.
    for (let i = 0; i < 5; i++) document.querySelector('.next').click();
    if (document.querySelector('#metric').textContent !== 'Analyst expectations') {
      problems.push('grade controls did not update');
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (const section of document.querySelectorAll('.product')) {
      section.scrollIntoView();
      if (section.getBoundingClientRect().top < document.querySelector('header').offsetHeight - 0.5) {
        problems.push('sticky header covers ' + section.id);
      }
    }
    for (const amount of document.querySelectorAll('.trade-line strong, .trade-line data, #balance, #score')) {
      if (amount.offsetHeight > parseFloat(getComputedStyle(amount).lineHeight) + 1) {
        problems.push('split amount ' + amount.textContent);
      }
    }
    const measure = document.querySelector('.measure').getBoundingClientRect();
    const symbol = document.querySelector('.bull').getBoundingClientRect();
    if (measure.bottom > symbol.top + 0.5) problems.push('Meridian score overlaps ticker');
    for (let i = 0; i < 5; i++) document.querySelector('.prev').click();
    if (document.querySelector('video').hasAttribute('src')) problems.push('video loaded in reduced motion');
  }
  if (root.scrollWidth > root.clientWidth) problems.push('horizontal scroll');
  for (const control of document.querySelectorAll('a, button, input, summary')) {
    const box = control.getBoundingClientRect();
    const name = control.textContent.trim() || control.className || control.id;
    if (box.left < -0.5 || box.right > root.clientWidth + 0.5) problems.push('offscreen ' + name);
    if (box.width && control.closest('header') && (box.width < 44 || box.height < 44)) {
      problems.push('small navigation target ' + name);
    }
  }
  return problems;
}

async function checkContactNavigation(page) {
  const current = page.locator('.links a[aria-current="location"]');
  async function expectSection(hash) {
    // Let the browser deliver the scroll event after following a fragment.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { width, height } = page.viewportSize();
    const hashes = await current.evaluateAll((links) => links.map((link) => link.hash));
    assert.deepEqual(hashes, [hash], `Current section at ${width} × ${height}`);
  }

  const contact = page.locator('.contact-link');
  // A tablet toolbar can move the bottom of the page away from a direct
  // link. At 1024 × 1600, Sterling and Contact initially share that limit.
  for (const [width, height] of [[820, 1180], [980, 1260], [1024, 1366], [1024, 1600]]) {
    // Start a new document so the last manual scroll can't anchor this resize.
    await page.goto('about:blank');
    await page.setViewportSize({ width, height });
    await page.goto('https://site.test/#contact');
    await page.evaluate(() => document.fonts.ready);
    await expectSection('#contact');
    const before = await page.evaluate(() => scrollY);
    await page.setViewportSize({ width, height: height - 126 });
    await expectSection('#contact');
    assert.equal(await page.evaluate(() => scrollY), before, 'Resize moved the page at ' + width);
    const visible = await contact.evaluate((link) => {
      const button = link.getBoundingClientRect();
      const center = document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2);
      const rect = document.querySelector('#contact').getBoundingClientRect();
      const header = link.closest('header').getBoundingClientRect();
      return link.contains(center) && rect.top >= header.bottom && rect.bottom <= innerHeight;
    });
    assert.ok(visible, 'Contact button or address obscured at ' + width);
    await page.locator('#sterling').evaluate((section) => section.scrollIntoView());
    await expectSection('#sterling');
  }

  for (const [width, height] of [[912, 1368], [1024, 1366], [820, 1180], [1180, 820]]) {
    await page.setViewportSize({ width, height });
    await page.goto('https://site.test/');
    await page.evaluate(() => document.fonts.ready);
    const idle = await contact.evaluate((link) => getComputedStyle(link).backgroundColor);
    await contact.tap();
    await expectSection('#contact');
    assert.notEqual(await contact.evaluate((link) => getComputedStyle(link).backgroundColor), idle);
    // Manual scrolling does not update the URL fragment.
    await page.locator('#sterling').evaluate((section) => section.scrollIntoView());
    await expectSection('#sterling');
    assert.equal(await contact.evaluate((link) => getComputedStyle(link).backgroundColor), idle);
  }

  // On a tall display both links can land at the very same scroll offset.
  await page.setViewportSize({ width: 1080, height: 1920 });
  await page.locator('.links a[href="#agora"]').tap();
  await expectSection('#agora');
  await contact.tap();
  await expectSection('#contact');
  await page.locator('.links a[href="#sterling"]').tap();
  await expectSection('#sterling');
  await contact.tap();
  await expectSection('#contact');
  await page.setViewportSize({ width: 1080, height: 1794 });
  await expectSection('#contact');
  // The whole Agora section now fits above the usual scroll marker.
  await page.locator('#agora').evaluate((section) => section.scrollIntoView());
  await expectSection('#agora');
  await page.evaluate(() => scrollBy(0, 40));
  await expectSection('#agora');
}

async function checkTouchGrade(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('https://site.test/#meridian');
  await page.evaluate(() => document.fonts.ready);
  const next = page.locator('.circle.next');
  const fill = () => next.evaluate((button) => getComputedStyle(button).backgroundColor);
  const idle = await fill();
  await next.tap();
  assert.equal(await page.locator('#score').innerText(), '5.3');
  assert.equal(await fill(), idle, 'A tap left the grade button highlighted');
}

async function checkKeyboardFocus(page) {
  for (const colorScheme of ['light', 'dark']) {
    await page.goto('https://site.test/');
    if (colorScheme === 'dark') await page.locator('.theme').click();
    await page.mouse.move(1, 1);
    await page.goto('https://site.test/#contact');
    await page.waitForSelector('.contact-link[aria-current]');
    const bottom = await page.evaluate(() => scrollY);
    // Tab through the sticky header and into the hero in both themes.
    for (const [from, to] of [
      ['.links a[href="#sterling"]', '.contact-link'],
      ['.theme', '.primary']
    ]) {
      await page.locator(from).focus();
      await page.keyboard.press('Tab');
      if (to === '.contact-link') {
        assert.equal(await page.evaluate(() => scrollY), bottom, 'Tab moved the page behind the sticky header');
        assert.equal(await page.locator(to).getAttribute('aria-current'), 'location');
      }
      const ring = await page.locator(to).evaluate((el) => ({
        visible: el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none',
        color: getComputedStyle(el).outlineColor,
        ground: getComputedStyle(document.body).backgroundColor
      }));
      assert.ok(ring.visible, 'No keyboard focus on ' + to);
      assert.notEqual(ring.color, ring.ground, 'Invisible focus on ' + to + ' in ' + colorScheme + ' mode');
    }
  }
}

async function checkInitialWidth(browser, serve) {
  // Safari may choose its page scale before the external stylesheets arrive.
  const page = await browser.newPage({
    viewport: { width: 820, height: 1106 },
    isMobile: true,
    hasTouch: true,
    javaScriptEnabled: false
  });
  await page.route('**/*', serve);
  for (const sheet of ['home', 'site']) {
    await page.route('**/assets/' + sheet + '.css*', (route) => route.abort());
    await page.goto('https://site.test/');
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.equal(width, 820, 'Unstyled media widened the tablet page without ' + sheet + '.css');
  }
  await page.close();
}

async function checkIntroStartup(browser, serve) {
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  const artwork = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/assets/studio/')) artwork.push(path);
  });
  await page.route('**/*', serve);
  // Drive the media events without requiring an H.264 decoder in the test browser.
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.canPlayType = () => 'probably';
    HTMLMediaElement.prototype.play = async function () {
      this.dispatchEvent(new Event('playing'));
    };
  });
  await page.setContent('<iframe width="0" height="0" src="https://site.test/"></iframe>');
  const frame = page.frames()[1];
  const video = frame.locator('.film video');
  const visibility = () => video.evaluate((el) => getComputedStyle(el).visibility);
  assert.deepEqual(await frame.evaluate(() => [innerWidth, innerHeight]), [0, 0]);
  assert.equal(await frame.locator('main').boundingBox(), null, 'Laid out the homepage without a viewport');
  // Unpinning now would reserve no header space until the first resize callback.
  assert.equal(
    await frame.locator('.nav').evaluate((el) => getComputedStyle(el).position),
    'sticky',
    'Unpinned the header before Firefox gave the tab a viewport'
  );
  assert.deepEqual(artwork, [], 'Requested artwork without a viewport');
  assert.equal(await video.getAttribute('src'), null, 'Intro started without a viewport');
  const opacity = await frame.locator('h1').evaluate((el) => getComputedStyle(el).opacity);
  assert.equal(opacity, '1', 'The first frame starts with invisible text');
  // A usable viewport can arrive before Firefox schedules the first frame.
  function pauseFrames() {
    const next = window.requestAnimationFrame.bind(window);
    const queue = [];
    window.requestAnimationFrame = (callback) => queue.push(callback);
    window.resumeFrames = () => {
      window.requestAnimationFrame = next;
      queue.forEach((callback) => next(callback));
    };
    window.addEventListener('resize', () => {
      window.resized = innerWidth > 0;
    });
  }
  async function openTablet(tab) {
    await tab.evaluate(pauseFrames);
    await page.locator('iframe').evaluate((el) => {
      el.width = 820;
      el.height = 1180;
    });
    await tab.waitForFunction(() => window.resized, null, { polling: 20, timeout: 3000 });
  }
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  await openTablet(frame);
  await frame.evaluate(() => document.fonts.ready);
  const layout = () =>
    frame.evaluate(() =>
      Array.from(document.querySelectorAll('header, h1, .primary, .product, footer'), (el) => [
        el.offsetTop,
        el.offsetHeight
      ])
    );
  const firstLayout = await layout();
  for (const selector of ['.nav', 'h1', '.primary']) {
    assert.ok(await frame.locator(selector).evaluate(shown), selector + ' missing on the first frame');
  }
  assert.deepEqual(artwork, ['/assets/studio/emblem.webp'], 'Only the still should load with the first frame');
  assert.ok(await frame.locator('.stage').evaluate(shown), 'The tablet still waited for animation frames');
  assert.equal(await video.getAttribute('src'), null, 'Intro started before the first visible frame');
  assert.ok(await frame.locator('.replay').isHidden(), 'Playback control appeared without the movie');
  await frame.evaluate(() => window.resumeFrames());
  await video.waitFor({ state: 'visible', timeout: 3000 });
  assert.deepEqual(await layout(), firstLayout, 'Artwork shifted the text or product sections');
  assert.equal(await video.getAttribute('src'), '/assets/studio/emblem.mp4');
  for (const selector of ['.stage', '#meridian', '.gauge', '.cards']) {
    assert.ok(await frame.locator(selector).evaluate(shown), selector + ' did not appear on startup');
  }
  // Firefox WebRender failed to compile the SVG drop shadow on Android tablets.
  const handFilter = await frame.locator('.gauge .hand').evaluate((hand) => getComputedStyle(hand).filter);
  assert.equal(handFilter, 'none', 'Keep the dial pointer shadow in the SVG geometry');
  for (const width of [768, 820, 900, 980, 981, 1024, 1180]) {
    await page.locator('iframe').evaluate((el, w) => (el.width = w), width);
    const gap = await frame.evaluate(() => {
      const text = document.querySelector('.hero .intro p').getBoundingClientRect();
      return document.querySelector('.film').getBoundingClientRect().left - text.right;
    });
    assert.ok(gap >= -0.5, 'Intro text overlaps the moving emblem at ' + width);
  }
  await video.dispatchEvent('ended');
  assert.equal(await visibility(), 'hidden', 'The last video frame still covers the emblem');
  assert.match(await frame.locator('.stage').evaluate((el) => getComputedStyle(el).backgroundImage), /emblem\.webp/);
  await frame.locator('.replay').click();
  assert.equal(await visibility(), 'visible', 'Replay did not show the video');

  // A restored scroll position must show the requested content even with frames paused.
  await page.setContent('<iframe width="0" height="0" src="https://site.test/"></iframe>');
  const restored = page.frames()[1];
  await openTablet(restored);
  await restored.evaluate(() => document.getElementById('agora').scrollIntoView({ behavior: 'instant' }));
  await restored.waitForFunction(
    () => document.getElementById('agora').checkVisibility({ opacityProperty: true }),
    null,
    { polling: 20, timeout: 3000 }
  );
  await restored.evaluate(() => window.resumeFrames());

  // A slow deferred script can arrive after the tab has already received its only resize.
  artwork.length = 0;
  let release;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    '**/assets/home.js*',
    async (route) => {
      await waiting;
      await route.fallback();
    },
    { times: 1 }
  );
  await page.setContent('<iframe width="0" height="0" src="https://site.test/"></iframe>', {
    waitUntil: 'domcontentloaded'
  });
  const delayed = page.frames()[1];
  await delayed.locator('h1').waitFor({ state: 'attached' });
  await openTablet(delayed);
  // The resize event can fire before any text has actually been painted.
  await delayed.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, null, {
    polling: 20,
    timeout: 3000
  });
  assert.ok(await delayed.locator('.primary').evaluate(shown));
  assert.ok(await delayed.locator('#meridian').evaluate(shown));
  await delayed.evaluate(() => document.fonts.ready);
  const fontFamily = (el) => getComputedStyle(el).fontFamily;
  assert.match(await delayed.locator('h1').evaluate(fontFamily), /^Geist/, 'The typeface waited for the script');
  assert.deepEqual(artwork, ['/assets/studio/emblem.webp'], 'Product artwork loaded before the deferred script');
  assert.ok(await delayed.locator('.stage').evaluate(shown), 'A slow script held back the tablet still');
  release();
  await delayed.waitForLoadState('domcontentloaded');
  assert.ok(await delayed.locator('#meridian').evaluate(shown), 'Late script hid visible content');
  assert.deepEqual(artwork, ['/assets/studio/emblem.webp'], 'A late script loaded the product artwork too early');
  await delayed.evaluate(() => window.resumeFrames());
  await delayed.locator('.film video').waitFor({ state: 'visible', timeout: 3000 });
  assert.equal(await delayed.evaluate(() => document.documentElement.dataset.startup), 'ready');

  // The still and product artwork must remain available when home.js fails.
  await page.route('**/assets/home.js*', (route) => route.abort(), { times: 1 });
  await page.setContent('<iframe width="0" height="0" src="https://site.test/"></iframe>');
  const fallback = page.frames()[1];
  await openTablet(fallback);
  await fallback.evaluate(() => window.resumeFrames());
  await fallback.waitForFunction(() => document.documentElement.dataset.startup === 'ready', null, {
    polling: 20,
    timeout: 3000
  });
  for (const [selector, file] of [
    ['.stage', 'emblem.webp'],
    ['.foil', 'sterling-front.svg']
  ]) {
    const background = await fallback.locator(selector).evaluate((el) => getComputedStyle(el).backgroundImage);
    assert.ok(background.includes(file), 'Missing fallback ' + file);
  }
  assert.ok(await fallback.locator('.photo').evaluate(shown), 'Missing Agora illustration');

  // Some Android launches already have their final dimensions before parsing.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.route('**/*', serve);
  await phone.addInitScript(pauseFrames);
  let releaseFont;
  const fontReady = new Promise((resolve) => {
    releaseFont = resolve;
  });
  await phone.route('**/assets/fonts/geist-latin.woff2', async (route) => {
    await fontReady;
    await route.fallback();
  });
  await phone.goto('https://site.test/', { waitUntil: 'domcontentloaded' });
  for (const selector of ['.links a[href="#sterling"]', 'h1', '.primary']) {
    assert.ok(await phone.locator(selector).evaluate(shown));
    assert.match(await phone.locator(selector).evaluate(fontFamily), /^system-ui/, 'Text waited for the web font');
  }
  assert.equal(await phone.locator('.film').evaluate(shown), false, 'Painted the film before the heading');
  assert.equal(await phone.locator('video').getAttribute('src'), null);
  await phone.evaluate(() => document.querySelector('header a[href="#sterling"]').click());
  await phone.waitForFunction(() => document.querySelector('[aria-current]')?.hash === '#sterling', null, {
    polling: 20,
    timeout: 3000
  });
  await phone.evaluate(() => window.resumeFrames());
  assert.ok(await phone.locator('.cards').evaluate(shown), 'Navigating during startup left the cards hidden');
  releaseFont();
  await phone.evaluate(() => document.fonts.ready);
  assert.match(await phone.locator('h1').evaluate(fontFamily), /^Geist/, 'The brand font never returned');
  assert.equal(await phone.locator('header [aria-current]').getAttribute('href'), '#sterling');
  assert.equal(await phone.locator('video').getAttribute('src'), null, 'Autoplay after leaving the intro');
  await phone.close();

  // An anchor resolved in a zero-size tab can be thousands of pixels off after reflow.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const id of ['meridian', 'agora', 'sterling', 'contact']) {
    await page.setContent(`<iframe width="0" height="0" src="https://site.test/#${id}"></iframe>`);
    const linked = page.frames()[1];
    await linked.evaluate(() => document.fonts.ready);
    // Reproduce Firefox's saved offset even in browsers that defer anchor navigation.
    await linked.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    if (id === 'contact') {
      await page.locator('iframe').evaluate((el) => {
        el.width = el.height = 1;
      });
      await linked.waitForFunction(() => innerWidth === 1);
      assert.equal(await linked.locator('main').boundingBox(), null, 'Laid out the page at a placeholder size');
    }
    await page.locator('iframe').evaluate((el) => {
      el.width = 980;
      el.height = 1153;
    });
    await linked.waitForFunction(() => innerWidth === 980);
    await linked.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    const result = await linked.evaluate((target) => {
      const rect = document.getElementById(target).getBoundingClientRect();
      const bottom = document.querySelector('header').getBoundingClientRect().bottom;
      return [document.querySelector('.links a[aria-current]')?.hash, rect.top >= bottom - 1 && rect.top < innerHeight];
    }, id);
    assert.deepEqual(result, ['#' + id, true], 'Cold link to ' + id);
    // A second resize can replace the provisional layout with the actual phone width.
    if (id === 'agora') {
      await linked.evaluate(() => scrollTo(0, 0));
      await linked.waitForFunction(() => !document.querySelector('header [aria-current]'));
    }
    await page.locator('iframe').evaluate((el) => {
      el.width = 390;
      el.height = 711;
    });
    await linked.waitForFunction(() => innerWidth === 390);
    if (id === 'agora') {
      assert.equal(await linked.evaluate(() => scrollY), 0, 'A later resize overrode a manual scroll');
    } else {
      await linked.waitForFunction(
        (target) => {
          const box = document.getElementById(target).getBoundingClientRect();
          const bottom = document.querySelector('header').getBoundingClientRect().bottom;
          return (
            document.querySelector('header [aria-current]')?.hash === '#' + target &&
            box.top >= bottom - 1 && box.top < innerHeight &&
            (target !== 'contact' || box.bottom <= innerHeight)
          );
        },
        id,
        { timeout: 3000 }
      );
    }
  }

  // Some touch tablets report their final dimensions before even the first script runs.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(pauseFrames);
  await page.goto('https://site.test/');
  assert.ok(await page.locator('h1').evaluate(shown));
  assert.ok(await page.locator('.stage').evaluate(shown), 'No portrait still before playback');
  assert.equal(await page.locator('video').getAttribute('src'), null);
  await page.evaluate(() => window.resumeFrames());
  await page.locator('.film video').waitFor({ state: 'visible', timeout: 3000 });

  // The saved theme should select one matching still even if the tablet rotates before playback.
  await page.setViewportSize({ width: 1180, height: 626 });
  await page.addInitScript(() => localStorage.setItem('daedalus-theme', 'dark'));
  artwork.length = 0;
  await page.goto('https://site.test/');
  assert.ok(await page.locator('h1').evaluate(shown));
  assert.ok(await page.locator('.stage').evaluate(shown), 'No landscape still before playback');
  assert.deepEqual(artwork, ['/assets/studio/emblem-dark.webp'], 'Expected only the saved theme’s still');
  assert.equal(await page.locator('video').getAttribute('src'), null);
  await page.setViewportSize({ width: 820, height: 1180 });
  assert.ok(await page.locator('.stage').evaluate(shown), 'Rotating the tablet hid its still');
  await page.evaluate(() => window.resumeFrames());
  await page.locator('.film video').waitFor({ state: 'visible', timeout: 3000 });
  assert.equal(await page.locator('video').getAttribute('src'), '/assets/studio/emblem-dark.mp4');

  // Firefox's tablet tab strip and address bar both reduce the available height.
  const landscape = [
    [1180, 626],
    [960, 406],
    [800, 346],
    [1024, 445],
    [1024, 600],
    [820, 540],
    [1280, 575],
    [1366, 745],
    [1440, 550]
  ];
  for (const [width, height] of landscape) {
    await page.setViewportSize({ width, height });
    const clipped = await page.evaluate(() => {
      const top = document.querySelector('header').getBoundingClientRect().bottom;
      return ['h1', '.primary', '.replay'].filter((selector) => {
        const box = document.querySelector(selector).getBoundingClientRect();
        return !box.height || box.top < top || box.bottom > innerHeight;
      });
    });
    assert.deepEqual(clipped, [], `Content clipped at ${width} × ${height}`);
  }
  await page.close();

  // A visible stage can still be completely empty until Firefox decodes its background.
  // Compare the actual silhouette with and without the still, before any playback.
  for (const theme of ['light', 'dark']) {
    const tablet = await browser.newPage({
      viewport: { width: 1180, height: 626 },
      hasTouch: true,
      reducedMotion: 'reduce'
    });
    await tablet.addInitScript(pauseFrames);
    await tablet.addInitScript((value) => localStorage.setItem('daedalus-theme', value), theme);
    let allowStill;
    const waiting = new Promise((resolve) => {
      allowStill = resolve;
    });
    const still = theme === 'dark' ? 'emblem-dark.webp' : 'emblem.webp';
    await tablet.route('**/*', async (route) => {
      if (route.request().url().includes('/studio/emblem')) await waiting;
      return serve(route);
    });
    await Promise.all([
      tablet.waitForRequest('**/studio/' + still, { timeout: 3000 }),
      tablet.goto('https://site.test/', { waitUntil: 'domcontentloaded' })
    ]);
    assert.ok(await tablet.locator('h1').evaluate(shown));
    assert.equal(await tablet.locator('video').getAttribute('src'), null);
    const { x, y, width } = await tablet.locator('.stage').boundingBox();
    const clip = { x: x + width * 0.1, y: y + width * 0.2, width: width * 0.8, height: width * 0.6 };
    const capture = async () => (await tablet.screenshot({ clip })).toString('base64');
    const early = await capture();
    const response = tablet.waitForResponse('**/studio/' + still, { timeout: 3000 });
    allowStill();
    assert.ok((await response).ok());
    await tablet.waitForLoadState('load');
    const settled = await capture();
    // Firefox may release the composited layer between playback and repainting the still.
    await tablet.locator('.stage').evaluate((stage) => (stage.style.visibility = 'hidden'));
    const missing = await capture();
    const { ink, earlyDiff, missingDiff } = await tablet.evaluate(async (pictures) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 100;
      const context = canvas.getContext('2d');
      async function silhouette(url) {
        const image = new Image();
        image.src = 'data:image/png;base64,' + url;
        await image.decode();
        context.drawImage(image, 0, 0, 100, 100);
        const rgba = context.getImageData(0, 0, 100, 100).data;
        // Both palettes have strong contrast in the green channel. Ignore lighting and fine texture.
        return Array.from({ length: 10000 }, (_, i) => rgba[i * 4 + 1] < 128);
      }
      const [before, after, lost] = await Promise.all(pictures.map(silhouette));
      const difference = (pixels) => pixels.filter((p, i) => p !== after[i]).length;
      return { ink: after.filter(Boolean).length, earlyDiff: difference(before), missingDiff: difference(lost) };
    }, [early, settled, missing]);
    assert.ok(ink > 1500 && ink < 8500, `Empty ${theme} artwork after loading the still`);
    assert.ok(earlyDiff < 1000, `Missing or mismatched ${theme} emblem before decode (${earlyDiff}/10000)`);
    assert.ok(missingDiff < 1000, `Lost ${theme} emblem with the video layer hidden (${missingDiff}/10000)`);
    await tablet.close();
  }

  // Firefox can show the unstyled mark at full viewport width if the parser
  // reaches the body while the shared stylesheet is still in flight.
  const slow = await browser.newPage({ viewport: { width: 980, height: 1153 }, hasTouch: true });
  let allowStyle, allowFont;
  const style = new Promise((resolve) => {
    allowStyle = resolve;
  });
  const font = new Promise((resolve) => {
    allowFont = resolve;
  });
  await slow.route('**/*', async (route) => {
    if (new URL(route.request().url()).pathname === '/assets/site.css') await style;
    if (route.request().resourceType() === 'font') await font;
    return serve(route);
  });
  // Fetch the tablet still in parallel with the CSS, even when the page cannot yet be painted.
  await Promise.all([
    slow.waitForRequest('**/assets/studio/emblem.webp', { timeout: 3000 }),
    slow.goto('https://site.test/', { waitUntil: 'commit' })
  ]);
  await slow.waitForFunction(() => document.querySelector('link[href*="home.css"]')?.sheet, null, {
    polling: 20,
    timeout: 3000
  });
  assert.equal(await slow.locator('body').count(), 0, 'Parsed the page before its styles were available');
  allowStyle();
  await slow.waitForLoadState('domcontentloaded');
  // A stalled font may briefly postpone the artwork, but never the heading.
  const fonts = () => slow.locator('h1, .primary').evaluateAll((els) => els.map((el) => getComputedStyle(el).fontFamily));
  assert.ok(await slow.locator('h1').evaluate(shown));
  assert.deepEqual(await fonts(), ['system-ui, sans-serif', 'system-ui, sans-serif']);
  await slow.locator('.stage').waitFor({ state: 'visible', timeout: 3000 });
  assert.equal(await slow.evaluate(() => document.fonts.status), 'loading');
  // Switching fonts across the whole document can cancel native scroll anchoring.
  // Exercise keyboard navigation while the fallback is on screen.
  await slow.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await slow.locator('header a[href="#sterling"]').focus();
  await slow.keyboard.press('Enter');
  await slow.waitForFunction(() => document.querySelector('header [aria-current]')?.hash === '#sterling');
  const sterlingGap = () =>
    slow.evaluate(() => {
      const section = document.getElementById('sterling').getBoundingClientRect();
      return section.top - document.querySelector('header').getBoundingClientRect().bottom;
    });
  const beforeSwap = await sterlingGap();
  allowFont();
  await slow.evaluate(() => document.fonts.ready);
  await slow.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(Math.abs((await sterlingGap()) - beforeSwap) < 2, 'Font swap moved the selected section');
  assert.deepEqual(await fonts(), ['Geist, system-ui, sans-serif', 'Geist, system-ui, sans-serif']);
  await slow.close();
}

// Check what can paint as the parser reaches the heading and the video, before deferred scripts run.
async function checkTabletHeading(browser, serve) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 626 }, hasTouch: true });
  const html = readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const probe = (name, selectors) => `<script>
    window.${name} = ${JSON.stringify(selectors)}.every(selector =>
      document.querySelector(selector)?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    );
  </script>`;
  const body = html
    .replace('</h1>', '</h1>' + probe('artAtHeading', ['.film .relief', '.film .stage']))
    .replace(/<template\b|<video\b/, (tag) => probe('introAtVideo', ['.hero h1', '.hero .primary']) + tag);
  await page.route('**/*', (route) => {
    if (route.request().url() !== 'https://site.test/') return serve(route);
    return route.fulfill({ contentType: 'text/html', body });
  });
  await page.goto('https://site.test/');
  assert.equal(await page.evaluate(() => window.artAtHeading), true, 'Missing emblem at the heading');
  assert.equal(await page.evaluate(() => window.introAtVideo), true, 'Missing intro at the video');
  await page.close();
}

// Route interception disables the browser cache. Check the cache mode explicitly
// and serve the original WebP for the cache-only read.
async function checkTabletStill(browser, serve) {
  const page = await browser.newPage({
    viewport: { width: 1180, height: 626 },
    hasTouch: true,
    reducedMotion: 'reduce',
    userAgent: 'Mozilla/5.0 (Android 15; Tablet; rv:162.0) Gecko/162.0 Firefox/162.0'
  });
  const images = [];
  await page.route('**/*', serve);
  page.on('request', (request) => {
    const file = new URL(request.url()).pathname;
    if (request.resourceType() === 'image' && file.startsWith('/assets/studio/emblem') && file.endsWith('.webp')) {
      images.push(file);
    }
  });
  await page.addInitScript(() => {
    const read = window.fetch;
    window.reads = [];
    window.fetch = (url, options) => {
      window.reads.push([url, options?.mode, options?.cache]);
      return read(url, options);
    };
  });
  const background = () => page.locator('.stage').evaluate((node) => getComputedStyle(node).backgroundImage);
  const capture = async () => {
    await page.evaluate(() => document.fonts.ready);
    return page.screenshot({ clip: { x: 620, y: 105, width: 480, height: 435 } });
  };
  for (const theme of ['light', 'dark']) {
    const file = '/assets/studio/emblem' + (theme === 'dark' ? '-dark' : '') + '.webp';
    if (theme === 'dark') await page.evaluate(() => localStorage.setItem('daedalus-theme', 'dark'));
    images.length = 0;
    await page.goto('https://site.test/');
    await page.waitForFunction(() => localStorage.getItem('daedalus-emblem'), null, { timeout: 3000 });
    assert.deepEqual(await page.evaluate(() => window.reads), [[file, 'same-origin', 'only-if-cached']]);
    assert.ok((await background()).includes(file));
    const original = await capture();
    await page.reload();
    assert.match(await background(), /data:image\/webp;base64,/);
    assert.deepEqual(await page.evaluate(() => window.reads), []);
    assert.deepEqual(images, [file], 'Only the matching still should be requested on a cache miss');
    assert.ok(original.equals(await capture()), 'Cached pixels changed in ' + theme + ' mode');
  }

  // Neither stale nor undecodable data should leave the stage without the full still.
  const key = 'daedalus-emblem';
  const valid = await page.evaluate((key) => localStorage.getItem(key), key);
  for (const entry of [valid.replace(/\/\d+\//, '/0/'), valid.slice(0, -25000)]) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, entry]);
    await page.reload();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.stage')).backgroundImage.includes('emblem-dark.webp'),
      null,
      { timeout: 3000 }
    );
  }
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError');
      }
    });
  });
  await page.reload();
  assert.ok((await background()).includes('emblem.webp'));
  assert.deepEqual(await page.evaluate(() => window.reads), []);
  await page.close();
}

async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    ignoreDefaultArgs: ['--hide-scrollbars']
  });
  try {
    for (const fonts of ['local', 'fallback']) {
      // Isolate the font cache so a previous navigation cannot satisfy a blocked request.
      const serve = (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== 'https://site.test') return route.abort();
        if (fonts === 'fallback' && route.request().resourceType() === 'font') return route.abort();
        const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
        return route.fulfill({ path: path.join(__dirname, '..', file) });
      };
      if (fonts === 'local') {
        await checkInitialWidth(browser, serve);
        await checkIntroStartup(browser, serve);
        await checkTabletHeading(browser, serve);
        await checkTabletStill(browser, serve);
      }
      const touch = await browser.newPage({ reducedMotion: 'reduce', hasTouch: true, isMobile: true });
      await touch.route('**/*', serve);
      await checkContactNavigation(touch);
      await checkTouchGrade(touch);
      await touch.close();

      const page = await browser.newPage({ reducedMotion: 'reduce' });
      await page.route('**/*', serve);
      await checkKeyboardFocus(page);
      for (const route of pages) {
        for (const width of widths) {
          await page.setViewportSize({ width, height: 740 });
          await page.goto('https://site.test' + route);
          const geistLoaded = await page.evaluate(async () => {
            for (const details of document.querySelectorAll('details')) details.open = true;
            await document.fonts.ready;
            return Array.from(document.fonts).some((face) => face.family === 'Geist' && face.status === 'loaded');
          });
          assert.equal(geistLoaded, fonts === 'local', route + ' at ' + width + 'px with ' + fonts + ' fonts');
          for (const scale of [1, 2]) {
            const label = route + ' at ' + width + 'px, ' + fonts + ' fonts, text ×' + scale;
            // Stress text independently of layout. Read all sizes before changing inherited styles.
            if (scale === 2)
              await page.evaluate(() => {
                const sizes = Array.from(document.querySelectorAll('body, body *'), (el) => [
                  el,
                  parseFloat(getComputedStyle(el).fontSize)
                ]);
                for (const [el, size] of sizes) el.style.fontSize = 2 * size + 'px';
              });
            const issues = await page.evaluate(inspectLayout);
            assert.deepEqual(issues, [], label + ' — ' + issues.join(', '));
          }
        }
      }
      await page.close();
    }
    console.log('All three pages passed at ' + widths.length + ' widths, both font stacks and both text sizes.');
  } finally {
    await browser.close();
  }
}

check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
