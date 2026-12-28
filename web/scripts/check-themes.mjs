import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { themes } from '../src/themes.ts';

const requireQA = createRequire(new URL('../../qa/package.json', import.meta.url));
const { chromium } = requireQA('playwright-core');
const axe = requireQA('axe-core');
const folder = process.argv[2];
if (!folder) throw new Error('Usage: node scripts/check-themes.mjs SCREENSHOT_DIRECTORY');
await mkdir(folder, { recursive: true });
const url = new URL('../demo-dist/ruler-demo.html', import.meta.url).href;
const screens = {
  Home: '.ruler .pace',
  Budgets: '.summary .bmeter',
  Pots: '.pi-card',
  Reports: '.rep .wlist',
  Settings: '.card .themes',
  Add: 'dialog[open] .keypad',
};
const failures = [];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
async function check(theme, colorScheme) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, colorScheme, reducedMotion: 'reduce',
  });
  let label = theme.id + '-' + colorScheme;
  const fail = message => failures.push(label + ' ' + message);
  context.on('request', request => {
    if (request.url() !== url && !request.url().startsWith('data:')) fail('request ' + request.url());
  });
  context.on('console', message => {
    if (message.type() === 'error') fail('console ' + message.text());
  });
  await context.route('**/*', route => route.request().url() === url ? route.continue() : route.abort());
  await context.addInitScript({ content: axe.source });
  const page = await context.newPage();
  page.on('pageerror', error => fail('page error ' + error.message));
  page.setDefaultTimeout(5000);
  const button = name => page.getByRole('button', { name, exact: true });
  try {
    for (const [screen, selector] of Object.entries(screens)) {
      label = [theme.id, colorScheme, screen.toLowerCase()].join('-');
      try {
        // Reset navigation and any open sheet so one broken route cannot hide failures on others.
        await page.goto(url);
        const choice = button(theme.name);
        if (screen === 'Home') await choice.click();
        if (await choice.getAttribute('aria-pressed') !== 'true') {
          fail('theme selection did not persist');
          await choice.click();
        }
        if (await page.locator('html').getAttribute('data-palette') !== theme.id) fail('wrong palette');
        if (screen === 'Pots') await page.getByRole('button', { name: /^Savings pots/ }).click();
        else if (screen === 'Settings') {
          await page.locator('.moretoggle').click();
          await page.locator('main .page').getByRole('button', { name: screen, exact: true }).click();
        } else if (screen !== 'Home') {
          const name = screen === 'Add' ? 'Add entry' : screen;
          await page.locator('nav').getByRole('button', { name, exact: true }).click();
        }
        await page.locator(selector).first().waitFor({ state: 'visible' });
        await page.evaluate(async () => {
          await document.fonts.ready;
          window.scrollTo(0, 0);
        });
        const overflow = await page.evaluate(() =>
          [document.documentElement, document.body, ...document.querySelectorAll('dialog[open]')]
            .filter(el => el.scrollWidth > el.clientWidth)
            .map(el => el.tagName + ' ' + el.scrollWidth + ' > ' + el.clientWidth));
        if (overflow.length) fail('sideways scroll ' + overflow.join(', '));
        await page.screenshot({ path: join(folder, label + '.png'), fullPage: true });
        const violations = await page.evaluate(async () => {
          const result = await window.axe.run(document, { runOnly: ['color-contrast'] });
          return result.violations.flatMap(rule =>
            rule.nodes.map(n => n.target.join(' ') + ' ' + n.failureSummary));
        });
        for (const violation of violations) fail(violation);
        if (screen === 'Add') {
          const dialog = page.getByRole('dialog');
          await dialog.getByLabel('Amount', { exact: true }).fill('5');
          await dialog.getByRole('group', { name: 'Recent places' }).getByRole('button').first().click();
          await dialog.getByRole('button', { name: /^Review £5/ }).click();
          await dialog.getByRole('button', { name: /^Book £5/ }).click();
          await page.locator('.toast').filter({ hasText: 'Booked' }).waitFor();
        }
      } catch (e) {
        fail(e.message);
      }
    }
  } finally {
    await context.close();
  }
}
try {
  for (const theme of themes) {
    const modes = ['teal', 'classic'].includes(theme.id) ? ['light', 'dark'] :
      [theme.id === 'paper' ? 'light' : 'dark'];
    for (const mode of modes) {
      try { await check(theme, mode); }
      catch (e) { failures.push(theme.id + '-' + mode + ' ' + e.message); }
    }
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else console.log('All theme checks passed.');
