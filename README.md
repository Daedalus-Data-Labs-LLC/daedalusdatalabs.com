# daedalusdatalabs.com

Static site for Daedalus Data Labs. No build step: `index.html`, `assets/site.css`, and the brand files in `assets/`.

Deploy: point Netlify or Vercel at this repo with the root as the publish directory. The mark's construction and usage rules are in `BRAND.md`.

## Responsive layout checks

With Node.js, Playwright and Chromium installed, run `node scripts/check-responsive.js`. Set `CHROMIUM_PATH` to use a system browser. The check loads all three pages offline with fallback fonts and tests 18 widths at normal and doubled text sizes.
