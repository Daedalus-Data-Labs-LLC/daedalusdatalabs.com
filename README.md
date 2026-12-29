# daedalusdatalabs.com

Static website for Daedalus Data Labs. Serve the repository root over HTTP, for example with
`python3 -m http.server 8080`. Netlify and Vercel can publish the same directory without a build step.

## Layout and assets

- `index.html` contains the product copy, screenshots, sample grades and example trade.
  The Meridian dial reads from the grade list. The Sterling calculator uses integer cents.
- `sterling/support/` and `sterling/privacy/` contain the help and privacy pages.
- `assets/site.css` and `assets/site.js` provide the navigation, theme switcher and footer.
  Page-specific styles are in `assets/home.css`, `assets/emblem.css` and `assets/sterling.css`.
  Homepage interactions live in `assets/home.js`.
- `assets/studio/` holds the logo artwork, an AI-generated campus illustration for Agora
  and original SVG card artwork.
- Geist and Geist Mono are served locally under the license in `assets/fonts/OFL.txt`.
  See [BRAND.md](BRAND.md) for the mark's construction and usage.

## Landing page motion

The mark lifts apart, settles back onto its drawing and catches the light. The sequence
starts when the mark comes into view, pauses in a hidden tab and ends after 4.35 seconds.
Leaving the introduction and returning plays it again. Direct section links open at their
destination. Reduced motion, Data Saver and browsers without JavaScript keep the mark still.

The browser picks a single WebP sprite sheet for the screen density. Both finishes and
the cast shadows are in that file, so the theme can change during the animation. CSS
animates transforms and opacity. The dial uses the Web Animations API and the pointer
reflections use elapsed time, stopping when the highlights reach their targets.

To regenerate the sheets after changing the sculpture, install Blender 4.3 and ImageMagick
with the `convert` command available, then run the following from the repository root.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/emblem.py
```

The site serves the generated files directly. It requires no renderer or JavaScript build.

The intro includes a projected copy of the header mark behind the WebP while it decodes
or if the request fails. Keep its projection in sync with the reflection in `assets/emblem.css`.
Firefox touch tablets can reuse one sheet from local storage. A cache-only read after
load saves it in `daedalus-emblem`. The URL (including density) and UTC day must match.
If storage is blocked or decoding fails, CSS falls back to the original URL.

Netlify uses `_headers` to let browsers reuse the homepage styles, scripts, fonts and artwork for
one day. HTML still revalidates on each visit. When changing a cached asset, bump its version
in every URL that references it, including those on the Sterling pages for shared files.

## Browser checks

With Node.js, Playwright and Chromium installed, run `node scripts/check-responsive.js`.
Set `CHROMIUM_PATH` to use a system browser. The offline check exercises all three pages
at 26 widths with local and fallback fonts, normal and doubled text, and expanded details.
It checks the navigation, section offsets, Meridian display, trade amounts and reduced-motion media.

Run `node scripts/check-motion.js` for playback, theme changes, keyboard controls, interrupted
grade changes and still fallbacks. Set `BROWSER=firefox` or `BROWSER=webkit` to use another
Playwright engine. Set `BROWSER_PATH` to override its executable. The check seeks the CSS
animation at frame intervals from 60 through 215 Hz and also lets a full sequence play.
Measuring delivered frames requires a display and graphics hardware running at the target refresh rate.
