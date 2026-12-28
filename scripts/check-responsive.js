// Offline layout checks with both local and fallback fonts and classic scrollbars.
const { chromium } = require('playwright');
const path = require('node:path');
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

async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    ignoreDefaultArgs: ['--hide-scrollbars']
  });
  try {
    for (const fonts of ['local', 'fallback']) {
      // Isolate the font cache so a previous navigation cannot satisfy a blocked request.
      const page = await browser.newPage({ reducedMotion: 'reduce' });
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== 'https://site.test') return route.abort();
        if (fonts === 'fallback' && route.request().resourceType() === 'font') return route.abort();
        const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
        return route.fulfill({ path: path.join(__dirname, '..', file) });
      });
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
