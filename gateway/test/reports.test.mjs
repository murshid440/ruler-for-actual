import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReport, buildHistory, kitLoader } from '../src/reports.mjs'

// Fictional ledger months in the kit summary shape. Spending is positive in `daily`; entries use negative money out.
const months = {
  '2026-11': { daily: { '2026-11-03': { Groceries: 4000, Rent: 90000 }, '2026-11-20': { 'Eating out': 2500 } },
    entries: [{ date: '2026-11-25', amount: 200000, category: 'Salary', payee: 'Acme' }, { date: '2026-11-26', amount: 5000, category: null, transferTo: 'Savings', payee: 'Move' }],
    budgets: [{ category: 'Groceries', budget: 30000 }] },
  '2026-12': { daily: { '2026-12-01': { Groceries: 3000, 'Council Tax': 15000 }, '2026-12-02': { 'Eating out': 4000 }, '2026-12-10': { Groceries: 1000 } },
    entries: [{ date: '2026-12-01', amount: 210000, category: 'Salary', payee: 'Acme' }, { date: '2026-12-05', amount: 1500, category: 'Groceries', payee: 'Refund' }],
    budgets: [{ category: 'Groceries', budget: 40000 }, { category: 'Eating out', budget: 10000 }] },
  '2025-12': { daily: { '2025-12-02': { Groceries: 9000 } }, entries: [{ date: '2025-12-20', amount: 180000, category: 'Salary', payee: 'Acme' }], budgets: [] },
}
const load = async (m) => months[m] ?? { daily: {}, entries: [], budgets: [] }

test('month report totals leave out fixed bills and transfers', async () => {
  const r = await buildReport({ period: 'month', today: '2026-12-23', load })
  assert.equal(r.start, '2026-12-01'); assert.equal(r.end, '2026-12-23')
  assert.equal(r.total, 8000)            // 3000 + 4000 + 1000, Council Tax left out
  assert.equal(r.previous, 6500)         // Nov: 4000 + 2500, Rent left out
  assert.equal(r.lastYear, 9000)
  assert.equal(r.income, 210000); assert.equal(r.incomePrevious, 0); assert.equal(r.incomeLastYear, 180000)  // like for like: Nov 25 is after today's day-of-month, Dec 20 2025 is not
})

test('series lines up each day with the same day last month and last year', async () => {
  const r = await buildReport({ period: 'month', today: '2026-12-23', load })
  assert.equal(r.series.length, 23)  // runs to today
  assert.deepEqual(r.series[0], { date: '2026-12-01', amount: 3000, previous: 0, lastYear: 0, income: 210000, incomePrevious: 0, incomeLastYear: 0 })
  assert.equal(r.series[1].lastYear, 9000)
  assert.equal(r.series[2].previous, 4000)
  assert.equal(r.series[19].previous, 2500)
})

test('categories carry budget, spent, left, previous; movers sort by change', async () => {
  const r = await buildReport({ period: 'month', today: '2026-12-23', load })
  assert.deepEqual(r.categories.map((c) => [c.name, c.spent, c.budget, c.left, c.previous]),
    [['Eating out', 4000, 10000, 6000, 2500], ['Groceries', 4000, 40000, 36000, 4000]])
  assert.deepEqual(r.movers.map((m) => [m.name, m.delta]), [['Eating out', 1500], ['Groceries', 0]])
})

test('year report buckets by month and week uses the previous week early in the week', async () => {
  const y = await buildReport({ period: 'year', today: '2026-12-23', load })
  assert.equal(y.series.length, 12); assert.equal(y.series[11].amount, 8000); assert.equal(y.series[10].amount, 6500)
  const w = await buildReport({ period: 'week', today: '2026-12-22', load })   // Tuesday
  assert.equal(w.start, '2026-12-14')
  const w2 = await buildReport({ period: 'week', today: '2026-12-23', load })  // Wednesday
  assert.equal(w2.start, '2026-12-21')
})

test('bad periods and future dates are refused', async () => {
  await assert.rejects(buildReport({ period: 'decade', today: '2026-12-23', load }), { status: 400 })
  await assert.rejects(buildReport({ period: 'month', date: '2027-01-05', today: '2026-12-23', load }), { status: 400 })
  await assert.rejects(buildReport({ period: 'month', date: '2026-02-30', today: '2026-12-23', load }), { status: 400 })
})

test('kit loader asks the proposal socket for the month and caches briefly', async () => {
  const calls = []
  let t = 0
  const caller = async (socket, path, body) => { calls.push([socket, path, body]); return [200, { daily: {} }] }
  const l = kitLoader('/run/ruler-gw/proposal.sock', { ttl: 1000, now: () => t, caller })
  await l('2026-12'); await l('2026-12'); t = 2000; await l('2026-12')
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0], ['/run/ruler-gw/proposal.sock', '/summary', { month: '2026-12' }])
  l.invalidate(); await l('2026-12'); assert.equal(calls.length, 3)
  await assert.rejects(kitLoader('/x.sock', { caller: async () => [503, {}] })('2026-12'))
})

test('entry kind decides income: refunds and opening balances are not income', async () => {
  const kinds = { '2026-12': { daily: {}, budgets: [], entries: [
    { date: '2026-12-01', amount: 210000, category: 'Pay', kind: 'income' },
    { date: '2026-12-02', amount: 1500, category: 'Salary', kind: 'expense' },
    { date: '2026-12-03', amount: 99999, category: null, kind: 'opening' },
    { date: '2026-12-04', amount: 5000, category: null, kind: 'transfer' },
  ] } }
  const r = await buildReport({ period: 'month', today: '2026-12-23', load: async (m) => kinds[m] ?? { daily: {}, entries: [], budgets: [] } })
  assert.equal(r.income, 210000)
})

test('history gives income, all spending and everyday spending per month, oldest first', async () => {
  const h = await buildHistory({ end: '2026-12', count: 3, today: '2026-12-23', load })
  assert.deepEqual(h.months.map((m) => m.month), ['2026-10', '2026-11', '2026-12'])
  assert.deepEqual(h.months[1], { month: '2026-11', income: 200000, spend: 96500, everyday: 6500 })   // transfer and rent handled
  assert.deepEqual(h.months[2], { month: '2026-12', income: 210000, spend: 23000, everyday: 8000 })   // refund is not income
  assert.deepEqual(h.months[0], { month: '2026-10', income: 0, spend: 0, everyday: 0 })
})

test('history refuses bad months, future months and long blocks', async () => {
  await assert.rejects(buildHistory({ end: '2026-13', today: '2026-12-23', load }), { status: 400 })
  await assert.rejects(buildHistory({ end: '2027-01', today: '2026-12-23', load }), { status: 400 })
  await assert.rejects(buildHistory({ end: '2026-12', count: 25, today: '2026-12-23', load }), { status: 400 })
  await assert.rejects(buildHistory({ end: '2026-12', count: 0, today: '2026-12-23', load }), { status: 400 })
})

test('the kit loader shares a request in progress and never runs more than its limit at once', async () => {
  let calls = 0, live = 0, peak = 0
  const caller = async () => { calls++; live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live--; return [200, { daily: {}, entries: [] }] }
  const l = kitLoader('/x.sock', { caller, limit: 2 })
  await Promise.all([l('2026-12'), l('2026-12'), l('2026-12')])
  assert.equal(calls, 1)
  await Promise.all(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05'].map(l))
  assert.equal(peak <= 2, true)
})

test('history refuses months before 2000', async () => {
  await assert.rejects(buildHistory({ end: '1999-12', today: '2026-12-23', load }), { status: 400 })
})

test('a load that a booking outdated is not cached', async () => {
  let calls = 0, release
  const caller = async () => { calls++; if (calls === 1) await new Promise((r) => { release = r }); return [200, { daily: {}, entries: [], n: calls }] }
  const l = kitLoader('/x.sock', { caller })
  const first = l('2026-12')
  await new Promise((r) => setTimeout(r, 5))
  l.invalidate()
  release()
  await first
  const second = await l('2026-12')
  assert.equal(second.n, 2)
})
