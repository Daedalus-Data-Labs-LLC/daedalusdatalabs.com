// Offline checks. Set BROWSER to chromium (default), webkit or firefox.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, firefox, webkit } = require('playwright');

const engine = { chromium, firefox, webkit }[process.env.BROWSER || 'chromium'];
const origin = 'https://site.test';
const errors = [];

async function open(browser, { hash = '', saver = false, missingSheet = false, ...options } = {}) {
  const page = await browser.newPage(options);
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(12000);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (missingSheet && url.pathname.includes('/studio/assembly')) return route.abort();
    if (/\/studio\/emblem.*\.(mp4|webp)$/.test(url.pathname)) errors.push('Requested old art ' + url.pathname);
    return route.fulfill({ path: path.join(__dirname, '..', url.pathname === '/' ? 'index.html' : url.pathname) });
  });
  if (saver) {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });
  }
  await page.goto(origin + '/' + hash);
  if (options.javaScriptEnabled !== false) await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('.hero video, .hero button').count(), 0);
  return page;
}

// Seek the real CSS animation rather than guessing refresh rate from the CI machine.
// This tests interpolation and duration, not the throughput of a physical display.
function sampleAssembly() {
  const stage = document.querySelector('.emblem');
  const bowl = stage.querySelector('.bowl');
  const animations = stage.getAnimations({ subtree: true });
  const slides = animations.filter((a) => a.animationName === 'assemble');
  for (const a of animations) a.pause();
  const duration = slides[0].effect.getTiming().duration;
  const samples = [60, 90, 120, 144, 165, 215].map((hz) => {
    const positions = [];
    for (let frame = 0; frame <= Math.ceil(hz * duration / 1000); frame++) {
      const now = Math.min(duration, frame * 1000 / hz);
      for (const slide of slides) slide.currentTime = now;
      const transform = getComputedStyle(bowl, '::after').transform;
      positions.push(transform === 'none' ? 0 : new DOMMatrix(transform).m41);
    }
    return {
      hz,
      peak: Math.max(...positions),
      last: positions.at(-1),
      distinct: new Set(positions).size / positions.length
    };
  });
  const end = Math.max(...animations.map((a) => a.effect.getComputedTiming().endTime));
  for (const a of animations) a.finish();
  return { samples, end, pieces: slides.length };
}

async function intro(browser) {
  const page = await open(browser);
  const artwork = () => page.evaluate(() => performance.getEntriesByType('resource')
    .filter(({ name }) => name.includes('/studio/assembly')).map(({ name }) => name));
  await page.waitForSelector('.emblem.assembling');
  const loaded = await artwork();
  assert.equal(new Set(loaded).size, 1, 'Only one pixel density should load');
  const { samples, end, pieces } = await page.evaluate(sampleAssembly);
  assert.equal(pieces, 3);
  assert.ok(end > 0 && end < 5000, 'The intro must settle on its own within five seconds');
  for (const sample of samples) {
    assert.ok(sample.peak > 10 && Math.abs(sample.peak - samples[0].peak) < 0.05, JSON.stringify(sample));
    assert.ok(sample.distinct > 0.98 && sample.last === 0, JSON.stringify(sample));
  }
  await page.waitForSelector('.emblem.lit');
  await page.locator('.more.primary').click();
  await page.waitForSelector('.emblem:not(.assembling)');
  await page.waitForSelector('.links [href="#meridian"][aria-current="location"]');
  await page.locator('.brand').click();
  await page.waitForSelector('.emblem.assembling:not(.lit)');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const state = () => page.locator('.assembly').evaluate((el) => getComputedStyle(el).animationPlayState);
  assert.equal(await state(), 'paused');
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await state(), 'running');
  await page.locator('.theme').click();
  await page.waitForSelector('html[data-theme="dark"]');
  const finish = await page.locator('.bowl').evaluate((el) => getComputedStyle(el, '::after').backgroundPositionY);
  assert.equal(finish, '100%');
  // Let the second run finish on the real document timeline, including the theme change.
  await page.waitForSelector('.emblem.lit');
  assert.deepEqual(await artwork(), loaded, 'Changing theme requested more hero artwork');
  assert.ok(await page.locator('.emblem').evaluate((el) =>
    el.getAnimations({ subtree: true }).every((a) => a.playState !== 'running')
  ));
  if (await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)) {
    const box = await page.locator('.emblem').boundingBox();
    await page.mouse.move(box.x + box.width * 0.77, box.y + box.height * 0.5);
    await page.waitForSelector('.emblem.tracking');
    await page.waitForSelector('.emblem.tracking', { state: 'detached' });
    await page.mouse.move(4, 4);
  }
  await page.locator('.theme').evaluate((button) => {
    button.click();
    button.click();
  });
  await page.waitForSelector('html[data-theme="dark"]');
  assert.equal(await page.evaluate(() => localStorage.getItem('daedalus-theme')), 'dark');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForSelector('.emblem:not(.assembling)');
  assert.equal(await page.locator('.hero').evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  await page.close();
}

async function products(browser) {
  const page = await open(browser, { hash: '#meridian', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.waitForSelector('.links [href="#meridian"][aria-current]');
  assert.equal(await page.locator('.assembling').count(), 0);
  const sheet = await page.locator('.bowl').evaluate((el) => getComputedStyle(el, '::after').backgroundImage);
  assert.match(sheet, /assembly-2x\.webp/);
  // Interrupt the entrance, then change direction before the first selection finishes.
  await page.locator('.next').click();
  await page.locator('.next').click();
  await page.locator('.prev').click();
  await page.waitForSelector('.instrument:not(.moving)');
  assert.equal(await page.textContent('#grade-reading'), 'Valuation 5.3 out of 10');
  assert.equal(await page.textContent('#score'), '5.3');
  const details = page.locator('#meridian details');
  const summary = details.locator('summary');
  await summary.press('Enter');
  await page.waitForSelector('#meridian details[open] #grades');
  await summary.press('Space');
  await page.waitForSelector('#meridian details:not([open])');
  await page.waitForSelector('#grades', { state: 'hidden' });
  await page.locator('.links [href="#sterling"]').click();
  await page.waitForSelector('.cards.seen');
  const slider = page.locator('#trade-rate');
  await slider.press('End');
  assert.equal(await page.textContent('#payer'), 'You pay');
  assert.equal(await page.textContent('#balance'), '$12.00');
  await slider.press('Home');
  assert.equal(await page.textContent('#balance'), '$36.00');
  await page.waitForSelector('.tracking', { state: 'detached' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.next').click();
  assert.equal(await page.textContent('#score'), await page.locator('#grades dd').nth(2).textContent());
  assert.equal(await page.locator('.instrument.moving').count(), 0);
  await page.close();
}

async function check() {
  const browser = await engine.launch({
    executablePath: process.env.BROWSER_PATH || (engine === chromium ? process.env.CHROMIUM_PATH : undefined)
  });
  try {
    await intro(browser);
    await products(browser);
    for (const options of [{ reducedMotion: 'reduce' }, { saver: true }, { javaScriptEnabled: false }, { missingSheet: true }]) {
      const page = await open(browser, options);
      const stage = page.locator('.emblem');
      if (options.missingSheet) {
        await page.waitForSelector('html[data-artwork="fallback"]');
        assert.ok(await stage.locator('.relief').isVisible());
      }
      assert.equal(await stage.evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
      assert.ok(await stage.isVisible());
      assert.ok(await page.locator('.more.primary').isVisible());
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log(engine.name() + ' passed automatic motion, simulated 60–215 Hz, controls and still fallbacks.');
  } finally {
    await browser.close();
  }
}

check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
