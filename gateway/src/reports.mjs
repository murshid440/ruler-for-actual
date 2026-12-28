import { call } from './pots.mjs'
// Build /api/reports from monthly summaries returned by the optional socket adapter.
// Amounts are integer pence. In the summary, spending is positive in `daily` and `byCategory`,
// and entry amounts are negative for money out.
export const FIXED = ['Rent', 'Council Tax', 'Utilities', 'Bills']
export const INCOME_CATEGORIES = ['Salary', 'Income', 'Interest', 'Dividends']

class Bad extends Error { constructor(message) { super(message); this.status = 400 } }
const day = (d) => new Date(d + 'T00:00:00Z')
const iso = (d) => d.toISOString().slice(0, 10)
const offset = (d, n) => iso(new Date(+day(d) + n * 86400000))
const byMonth = (d, n) => { const t = day(d.slice(0, 7) + '-01'); t.setUTCMonth(t.getUTCMonth() + n); return iso(t).slice(0, 7) }
const last = (m) => offset(byMonth(m, 1) + '-01', -1)
const inMonth = (m, n) => m + '-' + String(Math.min(n, Number(last(m).slice(8)))).padStart(2, '0')
const shifted = (d, n) => inMonth(byMonth(d, n), Number(d.slice(8)))
const start = (m) => m + '-01'
const valid = (d) => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(+day(d)) || iso(day(d)) !== d) throw new Bad('Invalid date.')
  return d
}
const months = (from, to) => {
  const out = []
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = byMonth(m, 1)) out.push(m)
  return out
}

// Fixed and income categories come from the summary's catalog when it has one (fixed = group named "Fixed…").
export function catalogFrom(s, fixed = FIXED, income = INCOME_CATEGORIES) {
  if (!Array.isArray(s?.categories)) return { fixed, income }
  return { fixed: s.categories.filter((c) => c.fixed).map((c) => c.name), income: s.categories.filter((c) => c.income).map((c) => c.name) }
}

export async function buildReport({ period = 'month', date, today, load, fixed = FIXED, incomeCategories = INCOME_CATEGORIES }) {
  if (!['week', 'month', 'year'].includes(period)) throw new Bad('Unknown period.')
  valid(today)
  let focus = date ? valid(date) : today
  if (focus > today) throw new Bad('This period has not begun.')
  const dow = (day(focus).getUTCDay() + 6) % 7
  if (period === 'week' && !date && dow < 2) focus = offset(focus, -7)
  const first = period === 'week' ? offset(focus, -dow) : period === 'month' ? start(focus.slice(0, 7)) : focus.slice(0, 4) + '-01-01'
  const fullEnd = period === 'week' ? offset(first, 6) : period === 'month' ? last(focus.slice(0, 7)) : focus.slice(0, 4) + '-12-31'
  const end = today < fullEnd ? today : fullEnd
  const transform = (d, priorYear) => period === 'week' ? offset(d, priorYear ? -364 : -7) : shifted(d, period === 'month' && !priorYear ? -1 : -12)
  const previousStart = transform(first, false), lastYearStart = transform(first, true)
  const comparisonEnd = (y) => end === fullEnd && period === 'month' ? last(transform(first, y).slice(0, 7)) : transform(end, y)
  const previousEnd = comparisonEnd(false), lastYearEnd = comparisonEnd(true)

  const cache = new Map()
  const summary = async (m) => {
    if (!cache.has(m)) cache.set(m, Promise.resolve(load(m)))
    return cache.get(m)
  }
  ;({ fixed, income: incomeCategories } = catalogFrom(await summary(today.slice(0, 7)), fixed, incomeCategories))
  const isFixed = (c) => fixed.includes(c)
  // One pass over the months a window touches: spending per day and category, and income per day.
  async function slice(from, to) {
    const spend = new Map(), income = new Map(), byCat = new Map()
    for (const m of months(from, to)) {
      const s = await summary(m)
      for (const [d, cats] of Object.entries(s?.daily ?? {})) {
        if (d < from || d > to) continue
        for (const [c, v] of Object.entries(cats)) {
          if (isFixed(c)) continue
          spend.set(d, (spend.get(d) ?? 0) + v)
          byCat.set(c, (byCat.get(c) ?? 0) + v)
        }
      }
      for (const e of s?.entries ?? []) {
        if (e.date < from || e.date > to || e.transferTo || !(e.amount > 0)) continue
        // The summary marks every entry with kind: income, expense, transfer or opening. Older summaries
        // have no kind, so fall back to the category list.
        const isIncome = e.kind !== undefined ? e.kind === 'income' : e.income === true || incomeCategories.includes(e.category)
        if (isIncome) income.set(e.date, (income.get(e.date) ?? 0) + e.amount)
      }
    }
    return { spend, income, byCat }
  }
  const now = await slice(first, end), prev = await slice(previousStart, previousEnd), prevYear = await slice(lastYearStart, lastYearEnd)
  const total = (m) => [...m.values()].reduce((a, b) => a + b, 0)
  const focusMonth = await summary(focus.slice(0, 7))
  const budgets = new Map((focusMonth?.budgets ?? []).map((b) => [b.category, b.budget]))
  const fraction = Number(end.slice(8)) / Number(last(end.slice(0, 7)).slice(8))
  const names = new Set([...budgets.keys(), ...now.byCat.keys(), ...prev.byCat.keys()])
  const categories = [...names].filter((c) => !isFixed(c) && !incomeCategories.includes(c)).map((name) => {
    const budget = budgets.get(name) ?? 0, spent = now.byCat.get(name) ?? 0, previous = prev.byCat.get(name) ?? 0
    return { id: name, name, group: '', fixed: false, income: false, budget, spent, left: budget - spent,
      pace: spent - Math.round(budget * fraction), previous }
  }).sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name))
  const movers = categories.map((c) => ({ id: c.id, name: c.name, amount: c.spent, previous: c.previous, delta: c.spent - c.previous }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name))

  const bucket = (m, origin) => {
    const out = new Map()
    for (const [d, v] of m) {
      const i = period === 'year' ? Number(d.slice(5, 7)) - 1 : (+day(d) - +day(origin)) / 86400000
      out.set(i, (out.get(i) ?? 0) + v)
    }
    return out
  }
  const a = bucket(now.spend, first), b = bucket(prev.spend, previousStart), y = bucket(prevYear.spend, lastYearStart)
  const ia = bucket(now.income, first), ib = bucket(prev.income, previousStart), iy = bucket(prevYear.income, lastYearStart)
  const count = period === 'year' ? Number(end.slice(5, 7))
    : 1 + Math.max(...[[first, end], [previousStart, previousEnd], [lastYearStart, lastYearEnd]].map(([p, q]) => (+day(q) - +day(p)) / 86400000))
  const series = Array.from({ length: count }, (_, i) => ({
    date: period === 'year' ? start(byMonth(first, i)) : offset(first, i),
    amount: a.get(i) ?? 0, previous: b.get(i) ?? 0, lastYear: y.get(i) ?? 0,
    income: ia.get(i) ?? 0, incomePrevious: ib.get(i) ?? 0, incomeLastYear: iy.get(i) ?? 0,
  }))
  return {
    start: first, end, previousStart, previousEnd, lastYearStart, lastYearEnd,
    total: total(now.spend), previous: total(prev.spend), lastYear: total(prevYear.spend),
    income: total(now.income), incomePrevious: total(prev.income), incomeLastYear: total(prevYear.income),
    series, movers, categories,
  }
}

// Reads one month from the proposal socket (POST /summary {month}). That socket adds its own token and
// allows only /summary and /propose. Short cache: a Trends screen asks for several periods in a row.
export function kitLoader(socket, { ttl = 60_000, now = Date.now, caller = call, limit = 4, max = 120 } = {}) {
  const cache = new Map()
  let running = 0
  const waiting = []
  // At most `limit` ledger calls at once, however many screens ask.
  const slot = async (fn) => {
    if (running >= limit) await new Promise((r) => waiting.push(r))
    running++
    try { return await fn() } finally { running--; waiting.shift()?.() }
  }
  const loader = async (month) => {
    const hit = cache.get(month)
    if (hit && now() - hit.at < ttl) return hit.data
    // The answer being fetched is shared, so ten identical requests make one set of ledger calls.
    const task = slot(async () => {
      const [status, data] = await caller(socket, '/summary', { month }, { timeout: 30_000 })
      if (status !== 200) throw new Error('summary ' + status)
      return data
    }).then((data) => {
      if (cache.get(month)?.data !== task) return data   // a booking cleared the cache meanwhile: do not store the old answer
      cache.set(month, { at: now(), data })
      while (cache.size > max) cache.delete(cache.keys().next().value)
      return data
    })
    cache.set(month, { at: now(), data: task })
    try { return await task } catch (e) { if (cache.get(month)?.data === task) cache.delete(month); throw e }
  }
  loader.invalidate = () => cache.clear()   // after a booking or undo, so the next screen shows it
  return loader
}

// Money in and money out per calendar month, for the Reports history chart. `end` is the last month shown (YYYY-MM),
// `count` how many months back from it (at most 24 per request, so a cold ledger answers quickly; the app asks again for older blocks).
// "Out" is all spending including bills; "everyday" leaves the fixed categories out. Transfers and opening balances are not counted.
export async function buildHistory({ end, count = 12, today, load, fixed = FIXED, incomeCategories = INCOME_CATEGORIES }) {
  valid(today)
  const last = end ?? today.slice(0, 7)
  if (typeof last !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(last)) throw new Bad('Invalid month.')
  if (last > today.slice(0, 7)) throw new Bad('This month has not begun.')
  if (last < '2000-01') throw new Bad('Too far back.')
  const n = Number(count)
  if (!Number.isInteger(n) || n < 1 || n > 24) throw new Bad('Ask for 1 to 24 months.')
  const list = Array.from({ length: n }, (_, i) => byMonth(last, i - n + 1))
  const results = []
  for (let i = 0; i < list.length; i += 4) {
    results.push(...(await Promise.all(list.slice(i, i + 4).map(async (m) => {
      const s = await load(m)
      ;({ fixed, income: incomeCategories } = catalogFrom(s, fixed, incomeCategories))
      let spend = 0, everyday = 0, income = 0
      for (const [d, cats] of Object.entries(s?.daily ?? {})) {
        if (!d.startsWith(m) || d > today) continue
        for (const [c, v] of Object.entries(cats)) { spend += v; if (!fixed.includes(c)) everyday += v }
      }
      for (const e of s?.entries ?? []) {
        if (!String(e.date).startsWith(m) || e.date > today || e.transferTo || !(e.amount > 0)) continue
        const isIncome = e.kind !== undefined ? e.kind === 'income' : e.income === true || incomeCategories.includes(e.category)
        if (isIncome) income += e.amount
      }
      return { month: m, income, spend, everyday }
    }))))
  }
  return { end: last, months: results }
}
export { Bad }
