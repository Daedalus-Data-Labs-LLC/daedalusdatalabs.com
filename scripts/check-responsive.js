// Run with Node and Playwright Chromium. Exercise the fallback font and classic scrollbars offline.
const {chromium} = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');

const pages = ['/', '/sterling/support/', '/sterling/privacy/'];
const widths = [240, 280, 281, 320, 360, 361, 390, 460, 461, 640, 641, 768, 807, 808, 900, 901, 1160, 1440];

async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    ignoreDefaultArgs: ['--hide-scrollbars']
  });
  try {
    const page = await browser.newPage({reducedMotion: 'reduce'});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://site.test') return route.abort();
      const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      return route.fulfill({path: path.join(__dirname, '..', file)});
    });
    for (const route of pages) {
      for (const width of widths) {
        await page.setViewportSize({width, height: 740});
        await page.goto('https://site.test' + route);
        for (const scale of [1, 2]) {
          const label = route + ' at ' + width + 'px, text ×' + scale;
          // Stress text independently of the layout. Read all sizes before changing inherited styles.
          if (scale === 2) await page.evaluate(() => {
            const sizes = Array.from(document.querySelectorAll('body, body *'), el =>
              [el, parseFloat(getComputedStyle(el).fontSize)]);
            for (const [el, size] of sizes) el.style.fontSize = 2 * size + 'px';
          });
          const issues = await page.evaluate(async () => {
            const root = document.documentElement;
            const problems = [];
            const rate = document.querySelector('#trade-rate');
            if (rate) {
              rate.value = '60'; // Largest balance in the example
              rate.dispatchEvent(new Event('input'));
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              document.querySelector('#sterling').scrollIntoView();
              if (document.querySelector('#sterling').getBoundingClientRect().top < document.querySelector('header').offsetHeight) {
                problems.push('sticky header covers anchor');
              }
              for (const amount of document.querySelectorAll('.trade-line strong, .trade-line data, #balance')) {
                if (amount.offsetHeight > parseFloat(getComputedStyle(amount).lineHeight) + 1) {
                  problems.push('split amount ' + amount.textContent);
                }
              }
            }
            if (root.scrollWidth > root.clientWidth) problems.push('horizontal scroll');
            for (const control of document.querySelectorAll('a, button, input')) {
              const box = control.getBoundingClientRect();
              if (box.left < -0.5 || box.right > root.clientWidth + 0.5) {
                problems.push('offscreen ' + (control.textContent.trim() || control.className || control.id));
              }
            }
            return problems;
          });
          assert.deepEqual(issues, [], label + ' — ' + issues.join(', '));
        }
      }
    }
    console.log('Responsive checks passed for all three pages at ' + widths.length + ' widths and both text sizes.');
  } finally {
    await browser.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
