import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';
import { server } from '../src/server.js';
import { WEEK, View } from '../src/view.js';
import { Store } from '../src/store.js';
import { seed } from '../src/demo.js';
import type { Draft } from '../src/domain.js';

const token = () => randomBytes(32).toString('base64url');
const expense = {
  kind: 'expense',
  date: '2026-12-14',
  accountId: 'fern',
  categoryId: 'groceries',
  merchant: 'Fern',
  amount: 2000,
};
const transfer = {
  kind: 'transfer',
  date: '2026-12-14',
  accountId: 'everyday',
  toAccountId: 'fern',
  merchant: 'Fern gift card',
  amount: 4200,
};
async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ruler-ledger-test-'));
  const env = {
    DATA_DIR: dir,
    LEDGER_MODE: 'demo',
    APP_TOKEN: token(),
    PROPOSAL_TOKEN: token(),
    CONFIRM_TOKEN: token(),
  };
  let app = await server(env);
  const restart = async () => {
    await app.close();
    app = await server(env);
  };
  t.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const request = async (
    path: string,
    body?: object,
    role = 'app',
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      url: '/api/' + path,
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: 'Bearer ' + (env as Record<string, string>)[role.toUpperCase() + '_TOKEN'],
        ...headers,
      },
      payload: body,
    });
  const ok = async (path: string, body?: object, role = 'app') => {
    const r = await request(path, body, role);
    assert.equal(r.statusCode, 200, r.body.slice(0, 200));
    return r.json();
  };
  const book = async (payload: object = expense) => {
    const { proposalId } = await ok('propose', payload);
    return (await ok('commit', { proposalId })).row;
  };
  return { request, ok, book, restart, env, app, dir };
}
test('Rings penny totals align with spending, safe today, fixed bills and projected savings', async (t) => {
  const { ok } = await fixture(t);
  const o = await ok('overview');
  assert.deepEqual(
    [
      o.spent,
      o.budget,
      o.reserved,
      o.left,
      o.daysLeft,
      o.safeToday,
      o.billsPaid,
      o.billsDue,
      o.saved,
      o.goal,
      o.previous,
    ],
    [104100, 145000, 6700, 34200, 18, 1900, 183100, 12600, 77300, 83600, 74100],
  );
  const report = await ok('reports?period=month');
  assert.deepEqual(
    [report.start, report.end, report.previousStart, report.previousEnd, report.lastYearEnd],
    ['2026-12-01', '2026-12-14', '2026-11-01', '2026-11-14', '2025-12-14'],
  );
  assert.equal(report.total, o.spent);
  assert.equal(report.previous, o.previous);
  assert.equal(report.income, o.income);
  for (const [total, key] of [
    [report.income, 'income'],
    [report.incomePrevious, 'incomePrevious'],
    [report.incomeLastYear, 'incomeLastYear'],
  ] as const)
    assert.equal(
      report.series.reduce((s: number, x: Record<string, number>) => s + x[key], 0),
      total,
    );
  const cat = await ok('categories/groceries');
  assert.equal(cat.category.spent, 35850);
  assert.equal(cat.category.left, 12150);
  assert.equal(
    cat.merchants.reduce((s: number, x: { amount: number }) => s + x.amount, 0),
    35850,
  );
  assert.equal((await ok('reports?period=week')).start, '2026-12-07');
  assert.equal((await ok('reports?period=year')).previousEnd, '2025-12-14');
  for (const period of ['week', 'month', 'year']) {
    const r = await ok('reports?period=' + period + '&date=2026-11-17');
    for (const metric of ['amount', 'previous', 'lastYear'])
      assert.equal(
        r.series.reduce((s: number, x: Record<string, number>) => s + x[metric], 0),
        r[metric === 'amount' ? 'total' : metric],
      );
  }
});
test('Monday and Tuesday default to last full week; real month boundaries clamp safely', () => {
  const s = seed(),
    store = new Store(':memory:', 'demo');
  try {
    s.today = '2026-12-15';
    assert.equal(new View(s, store, true).report('week').end, '2026-12-13');
    s.today = '2026-12-16';
    assert.equal(new View(s, store, true).report('week').end, '2026-12-16');
    s.today = '2026-03-30';
    assert.equal(new View(s, store, true).report().previousEnd, '2026-02-28');
    s.today = '2024-02-29';
    assert.equal(new View(s, store, true).report().lastYearEnd, '2023-02-28');
  } finally {
    store.close();
  }
});
test('Propose changes no balances; concurrent retries survive process restart; reversal is retained once', async (t) => {
  const { ok, restart } = await fixture(t);
  const initial = await ok('overview');
  const p = await ok('propose', expense);
  assert.match(p.preview, /£35.93 → £15.93/);
  assert.deepEqual(await ok('overview'), initial);
  const retries = await Promise.all(
    Array.from({ length: 4 }, () => ok('commit', { proposalId: p.proposalId })),
  );
  assert.equal(new Set(retries.map((x) => x.row.id)).size, 1);
  const id = retries[0].row.id;
  await restart();
  assert.equal((await ok('commit', { proposalId: p.proposalId })).row.id, id);
  assert.equal((await ok('overview')).spent, initial.spent + 2000);
  await ok('undo', { id });
  await ok('undo', { id });
  assert.ok((await ok('transactions/' + id)).undone);
  assert.equal((await ok('overview')).spent, initial.spent);
});
test('Transfer then spend: £0 spending on top up, one spend, guard overdraw and reverse only with funds', async (t) => {
  const { ok, request, book } = await fixture(t);
  const initial = await ok('overview');
  const p = await ok('propose', transfer);
  assert.match(p.preview, /£0.00 spending/);
  const top = (await ok('commit', { proposalId: p.proposalId })).row;
  assert.equal((await ok('overview')).spent, initial.spent);
  const spent = await book({ ...expense, amount: 6600 });
  assert.equal((await ok('overview')).spent, initial.spent + 6600);
  assert.equal((await request('propose', expense)).statusCode, 409);
  assert.equal((await request('undo', { id: top.id })).statusCode, 409);
  await ok('undo', { id: spent.id });
  await ok('undo', { id: top.id });
  assert.deepEqual(await ok('overview'), initial);
});
test('Stale previews are checked again, potential duplicates require approval', async (t) => {
  const { request, book, ok } = await fixture(t);
  const { proposalId } = await ok('propose', expense);
  await book({ ...expense, amount: 2100 });
  assert.equal((await request('commit', { proposalId })).json().code, 'balance');
  const item = { ...expense, amount: 30 };
  await book(item);
  const p = await ok('propose', item);
  assert.equal(p.duplicate, true);
  assert.equal((await request('commit', { proposalId: p.proposalId })).json().code, 'duplicate');
  await ok('commit', { proposalId: p.proposalId, allowDuplicate: true });
});
test('No undo for native rows or bookings beyond seven days; disallow currency fractions and unknown fields', async (t) => {
  const { request, ok, book, dir } = await fixture(t);
  assert.equal((await request('undo', { id: 'd1' })).statusCode, 403);
  const row = await book();
  const db = new Database(join(dir, 'side.db'));
  db.prepare('UPDATE jobs SET booked=? WHERE rowId=?').run(Date.now() - WEEK - 1, row.id);
  db.close();
  assert.equal((await request('undo', { id: row.id })).statusCode, 409);
  for (const change of [
    { amount: 0 },
    { amount: 1.2 },
    { amount: '100' },
    { date: '2026-02-30' },
    { other: true },
    { kind: 'income' },
  ]) {
    assert.equal((await request('propose', { ...expense, ...change })).statusCode, 400);
  }
  const unsafeText = 'A <b>kiosk</b>';
  const item = await book({ ...expense, merchant: unsafeText, accountId: 'credit' });
  assert.equal((await ok('transactions/' + item.id)).merchant, unsafeText);
});
test('Role separation, route allowlist, direct app vs external confirmation, no row data in summaries', async (t) => {
  const { request, app, ok } = await fixture(t);
  const reads = [
    'bootstrap',
    'overview',
    'transactions',
    'transactions/d1',
    'search',
    'budgets',
    'categories/groceries',
    'reports',
    'income',
    'bills',
    'subscriptions',
    'accounts',
    'inbox',
    'recap',
    'drafts',
  ];
  const writes = [
    'propose',
    'commit',
    'undo',
    'edit',
    'inbox/d1/confirm',
    'rules',
    'budget',
    'drafts',
    'drafts/d1/resume',
    'capture',
  ];
  for (const role of ['app', 'proposal', 'confirm', 'none']) {
    for (const path of reads)
      assert.equal((await request(path, undefined, role)).statusCode, role === 'app' ? 200 : 401, path);
    for (const path of writes)
      assert.equal((await request(path, {}, role)).statusCode === 401, role !== 'app', path);
    assert.equal(
      (await request('proposal/summary', undefined, role)).statusCode,
      role === 'proposal' ? 200 : 401,
    );
    assert.equal((await request('proposal/propose', {}, role)).statusCode, role === 'proposal' ? 400 : 401);
    assert.equal((await request('confirm', {}, role)).statusCode, role === 'confirm' ? 400 : 401);
  }
  assert.equal((await request('overview', undefined, 'app', { 'x-ruler-mode': 'actual' })).statusCode, 403);
  assert.doesNotMatch(app.printRoutes(), /delete|export|rawquery/i);
  const summary = await ok('proposal/summary', undefined, 'proposal');
  assert.deepEqual(Object.keys(summary).sort(), ['budget', 'left', 'safeToday', 'spent']);
  const p = await ok('proposal/propose', expense, 'proposal');
  assert.equal((await request('commit', { proposalId: p.proposalId })).statusCode, 404);
  assert.equal((await request('inbox/' + p.proposalId + '/confirm', {})).statusCode, 404);
  await ok('confirm', { proposalId: p.proposalId }, 'confirm');
  const appP = await ok('propose', transfer);
  assert.equal((await request('confirm', { proposalId: appP.proposalId }, 'confirm')).statusCode, 404);
});
test('Resuming a draft never auto-books; inbox override, edit and create-only rule', async (t) => {
  const { ok, request } = await fixture(t);
  const d = await ok('drafts', expense);
  const initial = await ok('overview');
  const p = await ok('drafts/' + d.id + '/resume', {});
  assert.deepEqual(await ok('overview'), initial);
  await ok('commit', { proposalId: p.proposalId });
  assert.equal((await ok('drafts')).items.length, 0);
  const a = await ok('capture', { ...expense, merchant: 'New vendor', accountId: 'everyday' });
  const row = (await ok('inbox/' + a.id + '/confirm', { categoryId: 'shopping' })).row;
  assert.equal(row.categoryId, 'shopping');
  const edit = await ok('edit', { id: row.id, categoryId: 'groceries', note: 'veg' });
  assert.equal(edit.row.note, 'veg');
  await ok('rules', { merchant: row.merchant, categoryId: 'groceries' });
  assert.equal(
    (await request('rules', { merchant: row.merchant, categoryId: 'shopping' })).statusCode,
    409,
  );
  assert.equal(
    (await ok('bootstrap')).merchants.find((m: { name: string }) => m.name === row.merchant).categoryId,
    'groceries',
  );
});
test('Curve CSV queues GBP purchases once and never inserts them as bookings', async (t) => {
  const { env, ok, restart } = await fixture(t);
  const input =
    'Date,Merchant,Billing Amount,Billing Currency,Transaction ID\n2026-12-13,Curve Shop,12.34,GBP,tx123\n2026-12-13,Refund,-5,GBP,tx124\n2026-12-12,Euro,3,EUR,tx125\n';
  function load() {
    const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/curve.ts', '-', 'credit', 'shopping'], {
      input,
      env: { ...process.env, ...env },
      encoding: 'utf-8',
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  assert.deepEqual(load(), { queued: 1, alreadyQueued: 0, skipped: 2, booked: 0 });
  assert.equal(load().alreadyQueued, 1);
  await restart();
  const result = await ok('search?q=Curve%20Shop');
  assert.equal(result.count, 1);
  assert.equal(result.total, 0);
  assert.equal(result.rows[0].amount, 1234);
});
test('An owner can link one imported duplicate to a booked purchase without writing it again', async (t) => {
  const { ok, request, book, restart } = await fixture(t);
  const d = { ...expense, accountId: 'everyday', merchant: 'Example Market' };
  const original = await book(d);
  const pending = await ok('capture', d);
  const route = 'inbox/' + pending.id + '/confirm';
  assert.equal((await request(route, {})).json().code, 'duplicate');
  assert.equal((await ok(route, { matchExisting: true })).row.id, original.id);
  await restart();
  assert.equal((await ok(route, { matchExisting: true })).row.id, original.id);
  assert.equal((await ok('search?q=Example%20Market')).count, 1);
});
test('Lost acknowledgement recovers an already-written marker, never resubmits', async () => {
  const { Ledger } = await import('../src/ledger.js');
  const { Demo } = await import('../src/demo.js');
  const store = new Store(':memory:', 'demo');
  class Interrupted extends Demo {
    attempts = 0;
    async insert(...args: Parameters<Demo['insert']>) {
      this.attempts++;
      await super.insert(...args);
      throw Error('synthetic lost acknowledgement');
    }
  }
  const db = new Interrupted(store.db),
    l = new Ledger(db, store, true);
  try {
    await l.refresh();
    const p = l.propose({ ...expense, kind: 'expense' });
    await assert.rejects(l.commit(p.proposalId, 'app'), /unverified/i);
    const r = await l.commit(p.proposalId, 'app');
    assert.equal(r.row.amount, 2000);
    assert.equal(db.attempts, 1);
    assert.equal(l.view.overview().spent, 106100);
  } finally {
    await l.close();
  }
});
test('An unresolved write without an identifiable marker blocks further writes rather than replaying', async () => {
  const { Ledger } = await import('../src/ledger.js');
  const { Demo } = await import('../src/demo.js');
  const store = new Store(':memory:', 'demo');
  class Interrupted extends Demo {
    attempts = 0;
    async insert() {
      this.attempts++;
      throw Error('simulated interruption');
    }
  }
  const db = new Interrupted(store.db),
    l = new Ledger(db, store, true);
  try {
    await l.refresh();
    const p = l.propose({ ...expense, kind: 'expense' });
    await assert.rejects(l.commit(p.proposalId, 'app'), /unverified/i);
    await assert.rejects(l.commit(p.proposalId, 'app'), /unresolved/i);
    assert.equal(db.attempts, 1);
    assert.equal(l.view.overview().spent, 104100);
  } finally {
    await l.close();
  }
});
test('Second ledger writer cannot use the same active directory', async (t) => {
  const { env } = await fixture(t);
  await assert.rejects(server(env), /locked/);
});

test('Setting a budget changes this month and later months, never past months, and never income', async (t) => {
  const { ok, request } = await fixture(t);
  const before = await ok('budgets');
  const groc = before.categories.find((c: { id: string }) => c.id === 'groceries');
  const r = await ok('budget', { month: '2026-12', categoryId: 'groceries', amount: 51000, months: 3 });
  assert.equal(r.previous, groc.budget);
  const after = await ok('budgets');
  assert.equal(after.categories.find((c: { id: string }) => c.id === 'groceries').budget, 51000);
  assert.equal((await ok('budgets?month=2027-02')).categories.find((c: { id: string }) => c.id === 'groceries').budget, 51000);
  assert.equal((await request('budget', { month: '2026-11', categoryId: 'groceries', amount: 1 })).statusCode, 400);
  assert.equal((await request('budget', { month: '2026-12', categoryId: 'salary', amount: 1 })).statusCode, 400);
  assert.equal((await request('budget', { month: '2026-12', categoryId: 'groceries', amount: -5 })).statusCode, 400);
  assert.equal((await request('budget', { month: '2026-12', categoryId: 'groceries', amount: 1 }, 'proposal')).statusCode, 401);
});

test('history gives money in, all money out and everyday spending per month, oldest first', () => {
  const s = seed(),
    store = new Store(':memory:', 'demo');
  try {
    s.today = '2026-12-14';
    const v = new View(s, store, true);
    const h = v.history('2026-12', 3);
    assert.deepEqual(h.months.map((m) => m.month), ['2026-10', '2026-11', '2026-12']);
    for (const m of h.months) {
      assert.ok(m.income >= 0 && m.spend >= m.everyday && m.everyday >= 0);
    }
    assert.ok(h.months[2].spend > 0 && h.months[2].income > 0);
    assert.throws(() => v.history('2027-01', 3));
    assert.throws(() => v.history('2026-12', 25));
    assert.throws(() => v.history('2026-13', 3));
  } finally {
    store.close();
  }
});

test('a changed reversal counts both live amounts and cannot be undone twice', async t => {
  const { Ledger } = await import('../src/ledger.js');
  const { Demo } = await import('../src/demo.js');
  const store = new Store(':memory:', 'demo');
  const db = new Demo(store.db);
  const ledger = new Ledger(db, store, true);
  t.after(() => ledger.close());
  await ledger.refresh();
  const before = ledger.view.overview().spent;
  const p = ledger.propose({ ...expense, kind: 'expense' });
  const { row } = await ledger.commit(p.proposalId, 'app');
  await ledger.undo(row.id);
  const reversal = store.list('booked').find(j => j.undoOf === row.id)!;
  await db.edit(ledger.view.byId.get(reversal.rowId!)!, { amount: -1500 });
  await ledger.refresh();
  assert.equal(ledger.view.overview().spent, before + 500);
  assert.equal(ledger.view.getRow(row.id).canUndo, false);
  await assert.rejects(ledger.undo(row.id), /changed/i);
});

test('a redirected payee leaves the write unresolved', async t => {
  const { Ledger } = await import('../src/ledger.js');
  const { Demo } = await import('../src/demo.js');
  const store = new Store(':memory:', 'demo');
  class Redirect extends Demo {
    async insert(d: Draft, ref: string) {
      await super.insert({ ...d, merchant: 'Different shop' }, ref);
    }
  }
  const ledger = new Ledger(new Redirect(store.db), store, false);
  t.after(() => ledger.close());
  await ledger.refresh();
  const p = ledger.propose({ ...expense, kind: 'expense' });
  await assert.rejects(ledger.commit(p.proposalId, 'app'), /match/i);
  assert.equal(store.get(p.proposalId)?.state, 'writing');
});

test('a second capture cannot reuse a transaction after restart', async t => {
  const { ok, request, book, restart } = await fixture(t);
  const draft = { ...expense, accountId: 'everyday' };
  await book(draft);
  const capture = async () => 'inbox/' + (await ok('capture', draft)).id + '/confirm';
  await ok(await capture(), { matchExisting: true });
  await restart();
  const second = await capture();
  const reserved = (await ok('overview')).reserved;
  assert.equal((await request(second, { matchExisting: true })).statusCode, 409);
  assert.equal((await ok('overview')).reserved, reserved);
});

test('partial budget failure records verified months and identifies the uncertain month', async t => {
  const { Ledger } = await import('../src/ledger.js');
  const { Demo } = await import('../src/demo.js');
  const store = new Store(':memory:', 'demo');
  class Interrupted extends Demo {
    async setBudget(month: string, id: string, amount: number) {
      if (month === '2027-01') throw Error('unavailable');
      return super.setBudget(month, id, amount);
    }
  }
  const ledger = new Ledger(new Interrupted(store.db), store, true);
  t.after(() => ledger.close());
  await assert.rejects(ledger.setBudget('2026-12', 'groceries', 12345, 12), /2026-12.*2027-01/);
  assert.deepEqual(store.db.prepare("SELECT ref FROM audit WHERE event='budget'").pluck().all(), ['groceries:2026-12']);
  assert.equal(ledger.view.s.budgets['2026-12'].groceries, 12345);
  assert.notEqual(ledger.view.s.budgets['2027-02']?.groceries, 12345);
});

test('edited draft previews retire stale confirmations and consume the draft only on booking', async t => {
  const { ok, request } = await fixture(t);
  const { id } = await ok('drafts', expense);
  const path = 'drafts/' + id + '/resume';
  const first = await ok(path, {});
  const next = await ok(path, { ...expense, amount: 731 });
  assert.equal((await request('commit', { proposalId: first.proposalId })).statusCode, 404);
  assert.equal((await ok('drafts')).items.length, 1);
  assert.equal((await ok('commit', { proposalId: next.proposalId })).row.amount, 731);
  assert.equal((await ok('drafts')).items.length, 0);
});

test('weekly reservation excludes Sunday, fixed bills, transfers and income', t => {
  const store = new Store(':memory:', 'test');
  t.after(() => store.close());
  const s = seed();
  for (const d of [{ ...expense, kind: 'expense' }, { ...expense, kind: 'expense', date: '2026-12-13' },
    { ...transfer, kind: 'transfer' },
    { ...expense, kind: 'expense', categoryId: s.categories.find(c => c.fixed)!.id },
    { ...expense, kind: 'income' }] satisfies Draft[])
    store.create('applepay', 'inbox', d);
  assert.equal(new View(s, store, true).report('week', '2026-12-14').reserved, 2000);
});

test('merchant fallback cannot take a later bill’s linked payment', t => {
  const store = new Store(':memory:', 'test');
  t.after(() => store.close());
  const s = seed();
  const bill = s.schedules.find(x => x.date.startsWith('2026-12') && x.categoryId && !x.income)!;
  s.schedules = [{ ...bill, id: 'other' }, bill];
  s.rows = [{ ...expense, kind: 'expense', id: 'linked', scheduled: bill.id,
    categoryId: bill.categoryId, merchant: bill.name, accountId: 'everyday', amount: bill.amount }];
  const items = new View(s, store, true).bills().items;
  assert.equal(items.find(i => i.id === bill.id)?.paid, bill.amount);
  assert.equal(items.find(i => i.id === 'other')?.paid, 0);
  s.schedules.push({ ...bill, date: '2026-12-23' });
  const repeated = new View(s, store, true).bills().items;
  assert.equal(repeated.filter(i => i.paid).length, 1);
});
