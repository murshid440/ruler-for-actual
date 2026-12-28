// node docs/img/demo-gif.mjs <output-directory>
// Encode frames 001–075 at 5 fps (200 ms per frame, 15 seconds total).
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const output = process.argv[2];
if (!output) throw Error('Usage: node docs/img/demo-gif.mjs <output-directory>');
const { chromium } = createRequire(new URL('../../qa/package.json', import.meta.url))('playwright-core');
const demo = new URL('../../web/demo-dist/ruler-demo.html', import.meta.url);
const fps = 5;
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
  });
  await page.route('**/*', route => route.request().url() === demo.href ? route.continue() : route.abort());
  await page.goto(demo.href);
  const layouts = page.getByRole('group', { name: 'Home layout' });
  await layouts.getByRole('button', { name: 'Rings' }).click();
  await page.locator('.hero .middle strong').waitFor();
  await page.evaluate(async () => { await document.fonts.ready; });

  // Hold each pose for a fixed number of frames, independent of capture speed.
  let frame = 0;
  async function hold(seconds) {
    const png = await page.screenshot({ animations: 'disabled' });
    for (let i = 0; i < seconds * fps; i++) {
      await writeFile(join(output, String(++frame).padStart(3, '0') + '.png'), png);
    }
  }

  await hold(3);
  await page.getByRole('navigation').getByRole('button', { name: 'Add entry' }).click();
  const dialog = page.getByRole('dialog');
  const amount = dialog.getByLabel('Amount', { exact: true });
  await amount.waitFor();
  await hold(1);
  for (const value of ['7', '7.', '7.4', '7.43']) {
    await amount.fill(value);
    await hold(0.4);
  }
  await dialog.getByRole('group', { name: 'Recent places' }).getByRole('button').first().click();
  await hold(1.4);
  await dialog.getByRole('button', { name: /^Review £7\.43/ }).click();
  const book = dialog.getByRole('button', { name: 'Book £7.43' });
  await book.waitFor();
  await hold(2);
  await book.click();
  const toast = page.locator('.toast').filter({ hasText: 'Booked' });
  await toast.waitFor();
  await hold(3);
  await toast.waitFor({ state: 'hidden' });
  await layouts.getByRole('button', { name: 'Bands' }).click();
  await page.locator('.ruler .tape').waitFor();
  await hold(3);
} finally {
  await browser.close();
}
