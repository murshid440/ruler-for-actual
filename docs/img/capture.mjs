import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { themes } from '../../web/src/themes.ts';

const { chromium } = createRequire(new URL('../../qa/package.json', import.meta.url))('playwright-core');
const demo = new URL('../../web/demo-dist/ruler-demo.html', import.meta.url);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

// Opens the offline sample with a chosen home layout and saves one picture per call.
async function open({ view = 'ruler', below = 'bars' } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce', colorScheme: 'light',
  });
  await context.addInitScript(([v, b]) => {
    localStorage.setItem('ruler-view', v);
    localStorage.setItem('ruler-home-below', b);
  }, [view, below]);
  const page = await context.newPage();
  await page.route('**/*', route => route.request().url() === demo.href ? route.continue() : route.abort());
  await page.goto(demo.href);
  await page.locator('nav button').first().waitFor();
  return page;
}

async function save(page, name) {
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
  await page.screenshot({ path: fileURLToPath(new URL(name + '.png', import.meta.url)), animations: 'disabled' });
}

const tab = (page, name) => page.locator('nav button').filter({ hasText: name }).click();

try {
  let page = await open();
  for (const { id, name } of themes) {
    await page.emulateMedia({ colorScheme: id === 'paper' ? 'light' : 'dark' });
    await page.getByRole('button', { name, exact: true }).click();
    await page.locator('html[data-palette="' + id + '"]').waitFor();
    await save(page, 'theme-' + id);
  }

  for (const [name, options] of [
    ['layout-ruler', {}], ['layout-bands', { below: 'bands' }],
    ['layout-rings', { view: 'rings' }], ['layout-pocket', { view: 'pocket' }],
  ]) await save(await open(options), name);

  page = await open();
  await tab(page, 'Budgets');
  await page.locator('.summary .bmeter').waitFor();
  await save(page, 'screen-budgets');
  await tab(page, 'Reports');
  for (const [name, button] of [
    ['report-where', /^Where/], ['report-when', /^When/], ['report-months', /^Months/],
    ['report-versus', /^Vs/], ['report-in-out', /^In & out/],
  ]) {
    await page.getByRole('button', { name: button }).first().click();
    await page.waitForTimeout(400);
    await save(page, name);
  }

  page = await open();
  await page.getByRole('button', { name: /Savings pots/ }).click();
  await page.locator('.pi-card').first().waitFor();
  await save(page, 'screen-pots');

  page = await open();
  await tab(page, 'Add');
  await page.locator('dialog[open] .keypad').waitFor();
  await save(page, 'screen-add');
} finally {
  await browser.close();
}
