import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as actual from '@actual-app/api';
import { child, freePort, project, ready, token } from './harness.mjs';

test('Ruler books one real Actual expense on retry, then independently verifies the reversal from the sync server', { timeout: 90_000 }, async t => {
  const state = await mkdtemp(join(tmpdir(), 'ruler-actual-qa-'));
  const scratch = join(state, 'fixture');
  const independent = join(state, 'independent');
  await Promise.all([mkdir(scratch), mkdir(independent), mkdir(join(state, 'server'))]);
  t.after(() => rm(state, { recursive: true, force: true }));
  const actualPort = await freePort();
  const actualOrigin = `http://127.0.0.1:${actualPort}`;
  const pwd = token();
  const actualProc = await child(t, join(project, 'qa/node_modules/.bin/actual-server'), {
    cwd: join(project, 'qa'),
    env: { ACTUAL_HOSTNAME: '127.0.0.1', ACTUAL_PORT: `${actualPort}`, ACTUAL_DATA_DIR: join(state, 'server') },
  });
  await ready(`${actualOrigin}/account/login-methods`, actualProc);
  const setup = await fetch(`${actualOrigin}/account/bootstrap`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pwd }),
  });
  assert.equal(setup.status, 200);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', dateStyle: 'short' }).format(new Date());
  const month = today.slice(0, 7);
  let bank, gift, groceries, syncId;
  await actual.init({ dataDir: scratch, serverURL: actualOrigin, password: pwd });
  try {
    await actual.runImport('Ruler QA Synthetic', async () => {
      bank = await actual.createAccount({ name: 'QA bank', offbudget: false }, 25000);
      gift = await actual.createAccount({ name: 'QA gift card', offbudget: false }, 1000);
      const group = await actual.createCategoryGroup({ name: 'Food', is_income: false });
      groceries = await actual.createCategory({ name: 'QA Groceries', group_id: group, is_income: false });
    });
    await actual.setBudgetAmount(month, groceries, 15000);
    await actual.sync();
    const budgets = await actual.getBudgets();
    syncId = budgets.find(b => b.name === 'Ruler QA Synthetic' && (b.groupId || b.syncId))?.groupId
      ?? budgets.find(b => b.name === 'Ruler QA Synthetic')?.syncId;
    assert.ok(syncId, 'the synthetic budget was uploaded and assigned a Sync ID');
  } finally {
    await actual.shutdown();
  }

  const ledgerPort = await freePort();
  const ledgerOrigin = `http://127.0.0.1:${ledgerPort}`;
  const appToken = token();
  const config = join(state, 'budget.json');
  await writeFile(config, JSON.stringify({ fixedGroups: [], giftAccounts: ['QA gift card'], cashAccounts: [], fixedCategories: [], subscriptions: [] }));
  const ledger = await child(t, join(project, 'ledger/dist/index.js'), {
    cwd: join(project, 'ledger'),
    env: {
      APP_TOKEN: appToken, PROPOSAL_TOKEN: token(), CONFIRM_TOKEN: token(),
      LEDGER_MODE: 'actual', HOST: '127.0.0.1', PORT: `${ledgerPort}`, DATA_DIR: join(state, 'ledger'),
      RULER_CONFIG: config, ACTUAL_SERVER_URL: actualOrigin, ACTUAL_SYNC_ID: syncId, ACTUAL_PASSWORD: pwd,
    },
  });
  await ready(`${ledgerOrigin}/healthz`, ledger);
  async function request(path, payload) {
    const headers = { authorization: `Bearer ${appToken}` };
    if (payload) headers['content-type'] = 'application/json';
    const res = await fetch(`${ledgerOrigin}/api/${path}`, { headers, method: payload ? 'POST' : 'GET', body: payload ? JSON.stringify(payload) : undefined });
    assert.ok(res.ok, `${path}: ${res.status} ${res.ok ? '' : await res.text()}`);
    return res.json();
  }
  const boot = await request('bootstrap');
  assert.equal(boot.demo, false);
  assert.ok(boot.accounts.some(x => x.id === bank));
  assert.ok(boot.categories.some(x => x.id === groceries));
  const update = await request('budget', { month, categoryId: groceries, amount: 16789, months: 12 });
  assert.equal(update.previous, 15000);
  const proposal = await request('propose', { kind: 'expense', amount: 2345, accountId: bank, categoryId: groceries, merchant: 'Ruler QA Market', date: boot.today, note: 'synthetic' });
  const listedBefore = await request('search?q=Ruler%20QA%20Market');
  assert.equal(listedBefore.count, 0);
  const committed = await request('commit', { proposalId: proposal.proposalId });
  await request('commit', { proposalId: proposal.proposalId });
  const listedAfter = await request('search?q=Ruler%20QA%20Market');
  assert.equal(listedAfter.count, 1);
  const committedId = committed.row?.id || committed.transactionId || committed.id || listedAfter.rows[0].id;
  await request('undo', { id: committedId });
  const beforeTransfer = await request('overview');
  const topUp = await request('propose', { kind: 'transfer', amount: 4500, accountId: bank, toAccountId: gift, merchant: 'Ruler QA Gift Card Top Up', date: boot.today });
  const bookedTopUp = await request('commit', { proposalId: topUp.proposalId });
  await request('commit', { proposalId: topUp.proposalId });
  const afterTransfer = await request('overview');
  assert.equal(afterTransfer.spent, beforeTransfer.spent, 'gift card purchase is a transfer, not spending');
  assert.equal(afterTransfer.accounts.find(a => a.id === gift)?.balance, 5500);
  await request('undo', { id: bookedTopUp.row.id });
  const afterUndo = await request('overview');
  assert.equal(afterUndo.accounts.find(a => a.id === gift)?.balance, 1000);
  await actual.init({ dataDir: independent, serverURL: actualOrigin, password: pwd });
  try {
    await actual.downloadBudget(syncId);
    await actual.sync();
    for (let i = 0; i < 12; i++) {
      const date = new Date(month + '-01T00:00:00Z');
      date.setUTCMonth(date.getUTCMonth() + i);
      const budget = await actual.getBudgetMonth(date.toISOString().slice(0, 7));
      const category = budget.categoryGroups.flatMap(g => g.categories ?? []).find(c => c.id === groceries);
      assert.equal(category?.budgeted, 16789);
    }
    const rows = (await actual.getTransactions(bank, boot.today, boot.today)).filter(row => row.category === groceries && Math.abs(row.amount) === 2345);
    assert.deepEqual(rows.map(row => row.amount).sort((a,b) => a-b), [-2345,2345]);
    const transfers = (await actual.getTransactions(gift, boot.today, boot.today)).filter(row => Math.abs(row.amount) === 4500);
    assert.deepEqual(transfers.map(row => row.amount).sort((a,b) => a-b), [-4500,4500]);
    assert.ok(transfers.every(row => row.transfer_id), 'both entries are linked Actual transfers');
  } finally {
    await actual.shutdown();
  }
});
