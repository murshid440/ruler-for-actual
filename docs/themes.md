# Adding a theme

1. Append a unique lowercase `id` and display `name` to `themes` in `web/src/themes.ts`. The palette type and picker in `App.svelte` derive from this list. Unknown values fall back to Teal.
2. In `web/src/app.css`, copy the nearest `:root[data-palette='paper']` or dark palette block. Set `color-scheme`, background, foreground and chart colours. Include the new ID in any shared selectors it needs. Add a matching `[data-preview]` swatch and adjust the five-column picker grid for small screens.
3. Update `web/test/themes.test.ts`, the mode list in `web/scripts/check-themes.mjs` and the screenshot colour scheme in `docs/img/capture.mjs`. Check Settings and reload. The choice persists under `ruler-palette`. The theme helper updates both browser colour meta tags.
4. With web and QA dependencies installed, run

```sh
npm --prefix web test
npm --prefix web run check
npm --prefix web run build:demo
npm --prefix qa exec -- playwright-core install chromium
node web/scripts/check-themes.mjs web/test-results/themes
node docs/img/capture.mjs
```

The first script checks contrast, persistence, layout and sample entry booking. The second writes 780 × 1688 PNGs at twice the 390 × 844 viewport resolution from the standalone sample. Add the new image to the README.
