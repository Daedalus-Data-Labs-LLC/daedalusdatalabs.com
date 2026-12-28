# daedalusdatalabs.com

Static website for Daedalus Data Labs. Serve the repository root over HTTP, for example with
`python3 -m http.server 8080`. Netlify and Vercel can publish the same directory without a build step.

## Layout and assets

- `index.html` contains the product copy, screenshots, sample grades and example trade.
  The Meridian dial reads from the grade list. The Sterling calculator uses integer cents.
- `sterling/support/` and `sterling/privacy/` contain the help and privacy pages.
- `assets/site.css` and `assets/site.js` provide the navigation, theme switcher and footer.
  Page-specific styles are in `assets/home.css` and `assets/sterling.css`. Homepage interactions
  live in `assets/home.js`.
- `assets/studio/` holds the light and dark logo renders, matching stills, an AI-generated campus
  illustration for Agora, and original SVG card artwork. Each silent video runs once for 2.4 seconds.
  Reduced motion uses only the still image. Data Saver and direct section links skip autoplay.
- Geist and Geist Mono are served locally under the license in `assets/fonts/OFL.txt`.
  See [BRAND.md](BRAND.md) for the mark's construction and usage.

The homepage includes a small inline drawing of the emblem for touch tablets. It stays behind
the matching WebP and video so the mark remains visible during decoding and playback transitions.
Keep its two palettes and 864 × 864 viewBox aligned with the stills when updating the artwork.

Netlify uses `_headers` to let browsers reuse the homepage styles, scripts, fonts and stills for
one day. HTML still revalidates on each visit. When changing a cached asset, bump its version
in every URL that references it, including those on the Sterling pages for shared files.

On Firefox touch tablets, a return visit can decode the original WebP directly from local
storage. After page load, a cache-only read saves at most one still in `daedalus-emblem`.
The image URL and UTC day must both match. The next eligible visit discards a stale entry.
If storage is blocked or decoding fails, the CSS uses the normal image URL. When replacing
a still, update its URL in both `index.html` and `assets/home.css`.

## Responsive layout checks

With Node.js, Playwright and Chromium installed, run `node scripts/check-responsive.js`.
Set `CHROMIUM_PATH` to use a system browser. The offline check exercises all three pages
at 26 widths with local and fallback fonts, normal and doubled text, and expanded details.
It checks the navigation, section offsets, Meridian display, trade amounts and reduced-motion media.
