import test from 'node:test'
import assert from 'node:assert/strict'
import { screens } from '../src/screens.mjs'

// Fictional months in the summary shape. Entry amounts are negative for money out; daily/byCategory are positive spend.
const data = {
  '2026-11': { balances: { Main: 100000 }, budgets: [{ category: 'Groceries', budget: 30000 }], byCategory: { Groceries: 4000, 'Eating out': 2500, Rent: 90000 },
    daily: { '2026-11-03': { Groceries: 4000, Rent: 90000 }, '2026-11-20': { 'Eating out': 2500 } }, bills: [],
    entries: [{ id: 'n1', date: '2026-11-03', payee: 'Fern', amount: -4000, account: 'Main', category: 'Groceries', kind: 'expense' },
      { id: 'n2', date: '2026-11-25', payee: 'Acme', amount: 200000, account: 'Main', category: 'Pay', kind: 'income' }] },
  '2026-12': { balances: { Main: 230000, Cash: 5000, 'Cedar Gift': 2000 },
    budgets: [{ category: 'Groceries', budget: 40000 }, { category: 'Eating out', budget: 10000 }],
    byCategory: { Groceries: 4000, 'Eating out': 4000, 'Council Tax': 15000 },
    daily: { '2026-12-01': { Groceries: 3000, 'Council Tax': 15000 }, '2026-12-02': { 'Eating out': 4000 }, '2026-12-10': { Groceries: 1000 } },
    bills: [{ payee: 'Council Tax', amount: 15000, paid: 15000, status: 'Paid' }, { payee: 'Water', amount: 3000, paid: 0, status: 'Due' }],
    entries: [
      { id: 'a1', date: '2026-12-01', payee: 'Acme', amount: 210000, account: 'Main', category: 'Pay', kind: 'income' },
      { id: 'a2', date: '2026-12-01', payee: 'Fern', amount: -3000, account: 'Main', category: 'Groceries', kind: 'expense', source: 'curve', canUndo: true },
      { id: null, date: '2026-12-02', payee: 'Pizza Place', amount: -4000, account: 'Main', category: 'Eating out', kind: 'expense' },
      { id: 'a4', date: '2026-12-05', payee: 'Move', amount: -5000, account: 'Main', transferTo: 'Cash', category: null, kind: 'transfer' },
      { id: 'a5', date: '2026-12-06', payee: 'Start', amount: 99999, account: 'Main', category: null, kind: 'opening' },
      { id: 'a6', date: '2026-12-10', payee: 'Fern', amount: -1000, account: 'Main', category: 'Groceries', kind: 'expense', reversed: true },
    ] },
}
const load = async (m) => data[m] ?? { balances: {}, budgets: [], byCategory: {}, daily: {}, bills: [], entries: [] }
const make = () => screens({ load, today: '2026-12-23', giftAccounts: ['Cedar Gift'] })

test('bootstrap lists accounts, categories and what is not live', async () => {
  const b = await make().bootstrap()
  assert.equal(b.today, '2026-12-23'); assert.equal(b.readOnly, true)
  assert.deepEqual(b.accounts.map((a) => [a.name, a.gift, a.cash]), [['Main', false, false], ['Cash', false, true], ['Cedar Gift', true, false]])
  assert.deepEqual(b.categories.filter((c) => c.fixed).map((c) => c.name), ['Council Tax'])
  assert.ok(b.notLive.includes('inbox'))
})

test('overview: everyday spend leaves out fixed bills; bills, safe-to-spend and saved follow the app rules', async () => {
  const o = await make().overview()
  assert.equal(o.spent, 8000); assert.equal(o.budget, 50000); assert.equal(o.left, 42000)
  assert.equal(o.daysLeft, 9); assert.equal(o.safeToday, Math.floor(42000 / 9))
  assert.equal(o.income, 210000); assert.equal(o.billsPaid, 15000); assert.equal(o.billsDue, 3000)
  assert.equal(o.saved, 210000 - 15000 - (3000 + 50000))
  assert.equal(o.goal, 42000)
  assert.equal(o.previous, 6500)     // Nov like for like to the 22nd: 4000 + 2500
  assert.equal(o.recapMonth, '2026-11')
  assert.equal(o.pace, 8000 - Math.round((50000 * 23) / 31))
})

test('streaks count back day by day until a takeaway or an over-budget day', async () => {
  const o = await make().overview()
  assert.equal(o.streaks.noTakeaway, 51)   // 23 Dec back to 3 Nov, the first day with data, no takeaway category
  assert.equal(o.streaks.underSafe, 21)    // 23 Dec back to 3 Dec; 2 Dec spent 4000 against a 1612 day limit
})

test('budgets for a month and a bad month is refused', async () => {
  const b = await make().budgets('2026-12')
  assert.deepEqual(b.categories.filter((c) => !c.fixed).map((c) => [c.name, c.budget, c.spent, c.left]), [['Eating out', 10000, 4000, 6000], ['Groceries', 40000, 4000, 36000]])
  await assert.rejects(make().budgets('2027-01'), { status: 400 })
  await assert.rejects(make().budgets('nope'), { status: 400 })
})

test('activity: rows, opening balances hidden, missing ids made stable, totals and previous', async () => {
  const t = await make().transactions({ month: '2026-12' })
  assert.deepEqual(t.rows.map((r) => r.merchant), ['Fern', 'Move', 'Pizza Place', 'Acme', 'Fern'])
  assert.equal(t.rows.some((r) => r.merchant === 'Start'), false)
  assert.equal(t.count, 5)
  const pizza = t.rows.find((r) => r.merchant === 'Pizza Place')
  assert.match(pizza.id, /^x-/); assert.equal(pizza.amount, 4000); assert.equal(pizza.canUndo, false)
  assert.equal(t.rows.find((r) => r.id === 'a2').curve, true)
  assert.equal(t.rows.find((r) => r.id === 'a6').undone, true)
  assert.equal(t.total, 3000 + 4000)       // undone Fern excluded
  assert.equal(t.previous, 4000)           // Nov 1 to 22
})

test('search matches text, account and category; limits and offset apply', async () => {
  const s = make()
  assert.deepEqual((await s.transactions({ q: 'pizza' }, true)).rows.map((r) => r.merchant), ['Pizza Place'])
  assert.equal((await s.transactions({ q: 'cash' }, true)).count, 1)
  assert.equal((await s.transactions({ month: '2026-12', kind: 'income' })).total, 210000)
  const page = await s.transactions({ month: '2026-12', limit: 2, offset: 2 })
  assert.equal(page.rows.length, 2); assert.equal(page.count, 5)
})

test('recap for last month', async () => {
  const r = await make().recap()
  assert.equal(r.month, '2026-11'); assert.equal(r.income, 200000); assert.equal(r.spent, 6500)
  assert.deepEqual(r.merchants, [{ name: 'Fern', amount: 4000 }])
})

// The summary now carries a catalog, entry keys, and bill details.
const rich = {
  '2026-12': { accounts: [{ name: 'Current', kind: 'current', on_budget: true }, { name: 'Cedar', kind: 'gift', on_budget: false }, { name: 'Wallet', kind: 'cash', on_budget: true }],
    categories: [{ name: 'Groceries', group: 'Food', fixed: false, income: false }, { name: 'Mortgage', group: 'Fixed costs', fixed: true, income: false },
      { name: 'Pay', group: 'Income', fixed: false, income: true }, { name: 'Subscription', group: 'Bills', fixed: false, income: false }],
    balances: { Current: 100000, Cedar: 2500, Wallet: 4000 }, budgets: [{ category: 'Groceries', budget: 20000 }, { category: 'Mortgage', budget: 80000 }],
    byCategory: { Groceries: 5000, Mortgage: 80000, Subscription: 999 }, daily: { '2026-12-02': { Groceries: 5000, Mortgage: 80000 } },
    bills: [{ payee: 'Mortgage Co', amount: 80000, paid: 80000, status: 'Paid', due_day: 2, account: 'Current', category: 'Mortgage' },
      { payee: 'Water', amount: 3000, paid: 0, status: 'Due', due_day: 31, account: 'Current', category: 'Utilities' }],
    entries: [{ key: 'k1', id: null, date: '2026-12-01', payee: 'Typed in Actual', amount: -5000, account: 'Current', category: 'Groceries', kind: 'expense', source: 'actual' },
      { key: 'k2', id: 'u2', date: '2026-12-03', payee: 'Streamy', amount: -999, account: 'Current', category: 'Subscription', kind: 'expense', source: 'ruler', canUndo: true },
      { key: 'k3', id: 'u3', date: '2026-12-10', payee: 'Acme', amount: 150000, account: 'Current', category: 'Pay', kind: 'income', source: 'ruler' }] },
}
const loadRich = async (m) => rich[m] ?? { balances: {}, budgets: [], byCategory: {}, daily: {}, bills: [], entries: [] }
const makeRich = () => screens({ load: loadRich, today: '2026-12-23' })

test('catalog from the summary decides fixed, income, groups, gift and cash', async () => {
  const b = await makeRich().bootstrap()
  assert.deepEqual(b.accounts.map((a) => [a.name, a.gift, a.cash, a.balance]), [['Current', false, false, 100000], ['Cedar', true, false, 2500], ['Wallet', false, true, 4000]])
  assert.deepEqual(b.categories.filter((c) => c.fixed).map((c) => c.name), ['Mortgage'])
  assert.equal(b.categories.find((c) => c.name === 'Pay').income, true)
  assert.equal(b.categories.find((c) => c.name === 'Groceries').group, 'Food')
  const o = await makeRich().overview()
  assert.equal(o.budget, 20000)   // the fixed Mortgage budget is left out
})

test('entry key is the list identity; the ledger id is kept for undo', async () => {
  const t = await makeRich().transactions({ month: '2026-12' })
  const typed = t.rows.find((r) => r.merchant === 'Typed in Actual')
  assert.equal(typed.id, 'k1'); assert.equal(typed.ledgerId, null); assert.equal(typed.canUndo, false)
  const sub = t.rows.find((r) => r.merchant === 'Streamy')
  assert.equal(sub.id, 'u2'); assert.equal(sub.ledgerId, 'u2'); assert.equal(sub.canUndo, true); assert.equal(sub.source, 'ruler')
})

test('bills use the due day (clamped to the month), account and totals', async () => {
  const b = await makeRich().bills('2026-12')
  assert.deepEqual(b.items.map((i) => [i.name, i.date, i.account, i.status]), [['Mortgage Co', '2026-12-02', 'Current', 'Paid'], ['Water', '2026-12-31', 'Current', 'Due']])
  assert.equal(b.paid, 80000); assert.equal(b.due, 3000); assert.equal(b.yearly, (80000 + 3000) * 12)
})

test('subscriptions come from the Subscription category', async () => {
  const s = await makeRich().subscriptions()
  assert.deepEqual(s.items.map((i) => [i.name, i.monthly, i.yearly]), [['Streamy', 999, 11988]])
  assert.equal(s.monthly, 999)
})

test('income lists pay rows and guesses next payday as the last pay date plus a month', async () => {
  const i = await makeRich().income()
  assert.equal(i.income, 150000); assert.deepEqual(i.rows.map((r) => r.merchant), ['Acme'])
  assert.equal(i.nextPayday, '2027-01-10')
  assert.equal((await makeRich().income('2026-11')).nextPayday, null)
})

test('category page: history, merchants, methods, rows; unknown category is a 404', async () => {
  const c = await makeRich().category('Groceries')
  assert.equal(c.category.budget, 20000); assert.equal(c.history.length, 12); assert.equal(c.history.at(-1).amount, 5000)
  assert.deepEqual(c.merchants, [{ name: 'Typed in Actual', amount: 5000 }]); assert.deepEqual(c.methods, [{ name: 'Current', amount: 5000 }])
  await assert.rejects(makeRich().category('Nope'), { status: 404 })
})
