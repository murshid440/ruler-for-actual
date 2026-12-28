import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { themes } from '../../web/src/themes.ts';

const { chromium } = createRequire(new URL('../../qa/package.json', import.meta.url))('playwright-core');
const demo = new URL('../../web/demo-dist/ruler-demo.html', import.meta.url);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce',
  });
  await page.route('**/*', route => route.request().url() === demo.href ? route.continue() : route.abort());
  await page.goto(demo.href);
  await page.locator('.ruler .pace').waitFor();
  for (const { id, name } of themes) {
    await page.emulateMedia({ colorScheme: id === 'paper' ? 'light' : 'dark' });
    await page.getByRole('button', { name, exact: true }).click();
    await page.locator('html[data-palette="' + id + '"]').waitFor();
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    await page.screenshot({
      path: fileURLToPath(new URL('theme-' + id + '.png', import.meta.url)), animations: 'disabled',
    });
  }
} finally {
  await browser.close();
}
