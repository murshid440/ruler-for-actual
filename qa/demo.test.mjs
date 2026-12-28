import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { themes } from '../web/src/themes.ts';

const url = 'https://murshid440.github.io/ruler-for-actual/';
const html = await readFile(new URL('../web/demo-dist/ruler-demo.html', import.meta.url), 'utf8');

async function checkNote(page) {
  const note = page.getByRole('note').filter({ hasText: 'Sample data, nothing is saved' });
  await note.getByText('Sample data, nothing is saved', { exact: true }).waitFor();
  const link = note.getByRole('link');
  assert.equal(await link.getAttribute('href'), 'https://github.com/murshid440/ruler-for-actual');
  assert.equal(await link.getAttribute('target'), '_blank');
  assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
  assert.ok(await link.evaluate(el => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), 'link is visible and clickable');
  assert.ok(await note.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const controls = document.querySelectorAll('dialog[open], .pi-sheet, .pi-preview, .pi-sheet .pi-top, .top, nav');
    return rect.top >= 0 && [...controls].every(node => rect.bottom <= node.getBoundingClientRect().top) &&
      [document.documentElement, document.body, ...document.querySelectorAll('dialog[open], .pi-sheet, .pi-preview')]
        .every(node => node.scrollWidth <= node.clientWidth);
  }), 'note clears controls and page fits the viewport');
}

for (const width of [390, 1280]) for (const blocked of [false, true]) {
  test(`offline demo at ${width}px, storage ${blocked ? 'blocked' : 'available'}`, async t => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    t.after(() => browser.close());
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    const errors = [];
    const page = await context.newPage();
    let allowLoad = true;
    // Serve the build at its Pages path without contacting the site.
    await context.route('**/*', route => {
      const request = route.request();
      if (request.url() === url && request.isNavigationRequest() && allowLoad &&
          request.frame() === page.mainFrame()) {
        allowLoad = false;
        return route.fulfill({ contentType: 'text/html', body: html });
      }
      errors.push(request.url());
      return route.abort();
    });
    await context.addInitScript(() => {
      // Database names and versions stay the same when existing records change.
      for (const [prototype, methods] of [
        [IDBObjectStore.prototype, ['add', 'put', 'delete', 'clear']],
        [IDBCursor.prototype, ['update', 'delete']],
      ]) {
        for (const method of methods) {
          const original = prototype[method];
          prototype[method] = function (...args) {
            console.error('Unexpected IndexedDB write: ' + method);
            return original.apply(this, args);
          };
        }
      }
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register = async () => {
          console.error('Unexpected service worker registration');
          throw new Error('Unexpected service worker registration');
        };
      }
    });
    if (blocked) await context.addInitScript(() => {
      for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) {
        Object.defineProperty(window, key, { get() { throw new DOMException('Blocked', 'SecurityError'); } });
      }
    });
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(url);
    assert.equal(await page.locator('link[rel="manifest"]').count(), 0);
    const layouts = page.getByRole('group', { name: 'Home layout' });
    for (const [name, selector] of [
      ['Bands', '.ruler .tape'], ['Ruler', '.ruler .bars'],
      ['Rings', '.hero[aria-label="Monthly progress"]'], ['Pocket', '.hero[aria-label="Everyday spending"]'],
    ]) {
      const choice = layouts.getByRole('button', { name, exact: true });
      await choice.click();
      await page.locator(selector).waitFor();
      assert.equal(await choice.getAttribute('aria-pressed'), 'true');
      await checkNote(page);
    }
    // Teal and Classic share their light colours.
    await page.emulateMedia({ colorScheme: 'dark' });
    const backgrounds = {
      teal: 'rgb(15, 36, 48)', classic: 'rgb(16, 18, 27)', midnight: 'rgb(9, 12, 22)',
      paper: 'rgb(245, 237, 218)', gold: 'rgb(16, 17, 17)',
    };
    for (const { id, name } of themes) {
      await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name, exact: true }).click();
      assert.equal(await page.locator('html').getAttribute('data-palette'), id);
      assert.equal(await page.locator('html').evaluate(el => getComputedStyle(el).backgroundColor), backgrounds[id]);
      await checkNote(page);
    }

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await checkNote(page);
    const nav = page.getByRole('navigation');
    const dialog = page.getByRole('dialog');
    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    await page.getByRole('button', { name: 'Savings pots' }).click();
    await page.getByRole('button', { name: 'New pot' }).click();
    await dialog.getByRole('note').waitFor();
    assert.ok(await close.evaluate(el => el === document.activeElement));
    await checkNote(page);
    await dialog.getByLabel('Name', { exact: true }).fill('Adventure');
    await dialog.getByRole('button', { name: 'Preview new pot' }).click();
    await dialog.getByRole('heading', { name: 'What this would do' }).waitFor();
    await checkNote(page);
    await dialog.locator('.pi-preview .pi-go').click();
    await close.click();
    await dialog.waitFor({ state: 'hidden' });
    await checkNote(page);

    const snapshot = () => page.evaluate(async () => [
      { ...localStorage }, { ...sessionStorage }, await indexedDB.databases(), document.cookie,
    ]);
    const before = blocked ? null : await snapshot();
    async function startEntry(amount) {
      await nav.getByRole('button', { name: 'Add entry' }).click();
      assert.ok(await close.evaluate(el => el === document.activeElement));
      await checkNote(page);
      await dialog.getByLabel('Amount', { exact: true }).fill(amount);
      await dialog.getByRole('group', { name: 'Recent places' }).getByRole('button').first().click();
    }
    await startEntry('7.43');
    await dialog.getByRole('button', { name: /^Review £7\.43/ }).click();
    await dialog.getByRole('button', { name: 'Book £7.43' }).click();
    await page.locator('.toast').filter({ hasText: 'Booked' }).waitFor();
    const activity = nav.getByRole('button', { name: 'Activity' });
    await activity.click();
    const entry = page.locator('.activity .row').filter({ hasText: '£7.43' });
    await entry.click();
    assert.ok(await close.evaluate(el => el === document.activeElement));
    await checkNote(page);
    await close.click();
    if (!blocked) assert.deepEqual(await snapshot(), before);

    await startEntry('8.43');
    await dialog.getByRole('button', { name: 'Save draft' }).click();
    await page.locator('.toast').filter({ hasText: 'Draft saved' }).waitFor();
    if (!blocked) assert.deepEqual(await snapshot(), before);

    await startEntry('9.43');
    await dialog.getByRole('button', { name: /Note & options/ }).click();
    await dialog.getByRole('checkbox', { name: /Apple Pay capture/ }).check();
    await dialog.getByRole('button', { name: 'Send to Drafts' }).click();
    await page.locator('.toast').filter({ hasText: 'Added to Drafts' }).waitFor();
    const drafts = page.getByRole('button', { name: /^Drafts ·/ });
    await drafts.click();
    const draft = page.locator('.row').filter({ hasText: '£8.43' });
    const capture = page.locator('.row').filter({ hasText: '£9.43' });
    await draft.waitFor();
    await capture.waitFor();
    if (!blocked) assert.deepEqual(await snapshot(), before);

    allowLoad = true;
    await page.reload();
    await layouts.waitFor();
    await checkNote(page);
    assert.equal(await layouts.locator('[aria-pressed=true]').innerText(), blocked ? 'Ruler' : 'Pocket');
    assert.equal(await page.locator('html').getAttribute('data-palette'), blocked ? 'teal' : themes.at(-1).id);
    await activity.click();
    await page.locator('.activity .row').first().waitFor();
    assert.equal(await entry.count(), 0);
    await drafts.click();
    await page.getByText('No saved drafts on the server.').waitFor();
    await page.getByText('No entries to show.').waitFor();
    assert.equal(await draft.count(), 0);
    assert.equal(await capture.count(), 0);
    if (!blocked) assert.deepEqual(await snapshot(), before);
    assert.deepEqual(errors, []);
  });
}
