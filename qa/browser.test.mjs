import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit, devices } from 'playwright-core';
import { child, freePort, project, ready, token } from './harness.mjs';

const engines = process.env.QA_ENGINES?.split(',') ?? ['chromium', 'webkit'];

for (const engine of engines) test(`mobile browsing and gateway contract (${engine})`, { timeout: 70_000 }, async t => {
  const state = await mkdtemp(join(tmpdir(), 'ruler-demo-qa-'));
  t.after(() => rm(state, { recursive: true, force: true }));
  const ledgerPort = await freePort();
  const uiPort = await freePort();
  const appToken = token();
  const ledgerOrigin = `http://127.0.0.1:${ledgerPort}`;
  const origin = `http://127.0.0.1:${uiPort}`;
  const ledger = await child(t, join(project, 'ledger/dist/index.js'), { cwd: join(project, 'ledger'), env: {
    APP_TOKEN: appToken, PROPOSAL_TOKEN: token(), CONFIRM_TOKEN: token(),
    LEDGER_MODE: 'demo', HOST: '127.0.0.1', PORT: '' + ledgerPort, DATA_DIR: join(state, 'ledger'),
  }});
  await ready(`${ledgerOrigin}/healthz`, ledger);
  const gateway = await child(t, join(project, 'gateway/src/server.mjs'), { cwd: join(project, 'gateway'), env: {
    WEB_MODE: 'demo', PUBLIC_ORIGIN: origin, HOST: '127.0.0.1', PORT: '' + uiPort, LEDGER_URL: ledgerOrigin,
    APP_TOKEN: appToken, DATA_DIR: join(state, 'gateway'),
  }});
  await ready(`${origin}/auth/status`, gateway);
  const browser = await ({ chromium, webkit })[engine].launch(engine === 'chromium' && process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH } : {});
  t.after(() => browser.close());
  const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 360, height: 780 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  const external = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => { if (req.url().startsWith('http') && new URL(req.url()).origin !== origin) external.push(req.url()); });
  const overview = page.waitForResponse(r => r.url().startsWith(`${origin}/api/overview`) && r.ok());
  const html = await page.goto(origin);
  assert.equal(html.status(), 200);
  assert.ok((await html.allHeaders())['content-security-policy']);
  const finances = await (await overview).json();
  assert.ok(Number.isSafeInteger(finances.safeToday));
  const authenticated = await page.evaluate(async () => (await fetch('/auth/status')).json());
  assert.equal(authenticated.demo, true);
  const nav = page.getByRole('navigation').first();
  for (const control of await nav.getByRole('button').all()) {
    const bounds = await control.boundingBox();
    assert.ok(bounds?.width >= 44 && bounds.height >= 44, 'main navigation gives each control a 44px touch target');
  }

  if (process.env.QA_SCREENSHOT_DIR) {
    await mkdir(process.env.QA_SCREENSHOT_DIR, { recursive: true });
    await page.getByRole('navigation').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(process.env.QA_SCREENSHOT_DIR, `${engine}-home-dark.png`), animations: 'disabled' });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.screenshot({ path: join(process.env.QA_SCREENSHOT_DIR, `${engine}-home-light.png`), animations: 'disabled' });
    await page.emulateMedia({ colorScheme: 'dark' });
  }
  async function selectView(name) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const choice = page.getByRole('button', { name, exact: true, pressed: false });
    await choice.click();
    await page.getByRole('button', { name, exact: true, pressed: true }).waitFor();
    await nav.getByRole('button', { name, exact: true }).click();
  }
  await page.locator('.moretoggle').click();
  await selectView('Pocket');
  await page.getByText('Everyday left', { exact: true }).first().waitFor();
  if (process.env.QA_SCREENSHOT_DIR) {
    await page.screenshot({ path: join(process.env.QA_SCREENSHOT_DIR, `${engine}-pocket-dark.png`), animations: 'disabled' });
  }
  await selectView('Rings');
  await page.getByRole('region', { name: 'Monthly progress' }).waitFor();
  const giftBefore = finances.accounts.find(account => account.gift && /fern/i.test(account.name))?.balance;
  assert.ok(Number.isSafeInteger(giftBefore), 'the sample Fern gift card is visible');
  await page.getByRole('button', { name: 'Add entry', exact: true }).click();
  const entry = page.getByRole('dialog', { name: 'Add entry' });
  await entry.getByRole('button', { name: /Note & options/ }).click();
  await entry.getByRole('textbox', { name: 'Quick text' }).fill('4.73 fern gc');
  await entry.getByRole('button', { name: 'Apply shortcut' }).click();
  await entry.getByRole('button', { name: /^Review £4\.73 · Groceries$/ }).click();
  try {
    await entry.getByRole('heading', { name: 'Review entry' }).waitFor();
  } catch(error) {
    t.diagnostic('Entry status: ' + (await entry.getByRole('alert').allTextContents()).join(' '));
    throw error;
  }
  const accountBalance = () => page.evaluate(async () => {
    const res = await fetch('/api/accounts', { cache: 'no-store' });
    return (await res.json()).accounts.find(a => a.gift && /fern/i.test(a.name)).balance;
  });
  assert.equal(await accountBalance(), giftBefore, 'preview does not write a transaction');
  await entry.getByRole('button', { name: /^Book £4\.73$/ }).click();
  await entry.waitFor({ state: 'hidden' });
  assert.equal(await accountBalance(), giftBefore - 473, 'confirmed gift-card spend uses exact pence');
  if (engine === 'chromium') {
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    await entry.getByRole('button', { name: /Note & options/ }).click();
    await entry.getByRole('textbox', { name: 'Quick text' }).fill('6.72 fern gc');
    await entry.getByRole('button', { name: 'Apply shortcut' }).click();
    await entry.getByRole('button', { name: 'Save draft', exact: true }).click();
    await entry.waitFor({ state: 'hidden' });
    await context.setOffline(false);
    await page.waitForFunction(async () => {
      try { return (await (await fetch('/api/drafts')).json()).items.some(d => d.amount === 672); }
      catch { return false; }
    });
    assert.equal(await accountBalance(), giftBefore - 473, 'reconnect uploaded the draft but did not book it');
  }
  if (engine === 'chromium') await t.test('confirming an edited saved draft consumes it', async () => {
    await page.getByRole('button', { name: /^Drafts ·/ }).click();
    await page.getByRole('button', { name: /Preview draft.*6.72/ }).click();
    await entry.getByLabel('Edit preview').click();
    await entry.getByLabel('Amount', { exact: true }).fill('6.73');
    await entry.getByRole('button', { name: /^Review £6.73/ }).click();
    await entry.getByRole('button', { name: 'Book £6.73' }).click();
    await entry.waitFor({ state: 'hidden' });
    assert.equal(await accountBalance(), giftBefore - 473 - 673);
    assert.deepEqual((await (await page.request.get(origin + '/api/drafts')).json()).items, []);
  });
  await nav.getByText(/activity/i).click();
  await nav.getByText(/budget/i).click();
  await nav.getByText(/trend|report/i).click();
  await page.waitForTimeout(600); // the page slides in from the side; measure once it has settled
  const fit = await page.evaluate(() => {
    const name = e => `${e.tagName}.${e.getAttribute('class') ?? ''} "${(e.textContent ?? '').trim().slice(0, 30)}"`;
    const wide = [];
    for (const e of document.querySelectorAll('body, body *')) {
      const right = e.getBoundingClientRect().right;
      if (right > innerWidth + 0.5) wide.push(`box ${name(e)} ${Math.round(right)}`);
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth)
        wide.push(`inside ${name(e)} ${e.scrollWidth}>${e.clientWidth}`);
    }
    return { doc: document.documentElement.scrollWidth, viewport: innerWidth, wide: wide.slice(-12) };
  });
  assert.ok(fit.doc <= fit.viewport, `all content fits a 360px viewport: ${fit.doc}px, ${fit.wide.join(', ')}`);
  const sensitive = await page.request.get(`${origin}/api/overview`);
  assert.match(sensitive.headers()['cache-control'] ?? '', /no-store/);
  if (process.env.QA_SCREENSHOT_DIR) {
    await mkdir(process.env.QA_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: join(process.env.QA_SCREENSHOT_DIR, `${engine}-360-dark.png`) });
  }
  await nav.getByText(/budget/i).click();
  const groceries = page.getByRole('button', { name: /^Groceries/ }).first();
  const amount = page.getByLabel('Amount in £');
  await groceries.click();
  await amount.waitFor();
  await t.test('fresh budget replaces a cached amount until typing starts', async () => {
    await page.getByLabel('Back', { exact: true }).click();
    const res = await fetch(ledgerOrigin + '/api/budget', {
      method: 'POST', headers: { authorization: 'Bearer ' + appToken, 'content-type': 'application/json' },
      body: JSON.stringify({ month: finances.month, categoryId: 'groceries', amount: 32145 }),
    });
    assert.equal(res.status, 200);
    await groceries.click();
    await page.getByText('of £321.45', { exact: false }).first().waitFor();
    assert.equal(await amount.inputValue(), '321.45');
    if (engine === 'chromium') {
      await page.getByLabel('Back', { exact: true }).click();
      await page.route('**/api/categories/groceries?*', async route => {
        const response = await route.fetch();
        const data = await response.json();
        data.category.budget = 22222;
        await amount.fill('98.76');
        await route.fulfill({ response, json: data });
      }, { times: 1 });
      await groceries.click();
      await page.getByText('of £222.22', { exact: false }).first().waitFor();
      assert.equal(await amount.inputValue(), '98.76');
    }
  });
  await t.test('malformed grouping cannot submit a year of budgets', async () => {
    let writes = 0;
    page.on('request', req => { if (req.url() === origin + '/api/budget') writes++; });
    await amount.fill('1,2,3');
    await page.getByRole('button', { name: 'Keep for 12 months' }).click();
    await page.locator('.setbudget [role=alert]').waitFor();
    assert.equal(writes, 0);
    await amount.fill('1,234.56');
    const saved = page.waitForResponse(origin + '/api/budget');
    await page.getByRole('button', { name: /^Save for / }).click();
    const response = await saved;
    assert.equal(response.status(), 200);
    assert.equal((await response.json()).amount, 123456);
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
});
