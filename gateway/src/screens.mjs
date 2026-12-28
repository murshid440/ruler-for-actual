// Build read-only screen data from one socket summary per month.
import { FIXED, INCOME_CATEGORIES, buildReport, catalogFrom } from './reports.mjs'

const day = (d) => new Date(d + 'T00:00:00Z')
const iso = (d) => d.toISOString().slice(0, 10)
const offset = (d, n) => iso(new Date(+day(d) + n * 86400000))
const byMonth = (d, n) => { const t = day(d.slice(0, 7) + '-01'); t.setUTCMonth(t.getUTCMonth() + n); return iso(t).slice(0, 7) }
const last = (m) => offset(byMonth(m, 1) + '-01', -1)
const inMonth = (m, n) => m + '-' + String(Math.min(n, Number(last(m).slice(8)))).padStart(2, '0')
const shifted = (d, n) => inMonth(byMonth(d, n), Number(d.slice(8)))
const fold = (s) => String(s ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0)
const group = (rows, key) => {
  const m = new Map()
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + r.amount)
  return [...m].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
}
class Bad extends Error { constructor(m) { super(m); this.status = 400 } }

export function screens({ load, today, fixed: fixedDefault = FIXED, incomeCategories: incomeDefault = INCOME_CATEGORIES, giftAccounts = [], goalPercent = 20, writable = false, rules = null, extra = null }) {
  let fixed = fixedDefault, incomeCategories = incomeDefault, groups = new Map(), ready = null
  // Learn the catalog once per instance from the current month's summary.
  const prepare = () => ready ??= Promise.resolve(load(today.slice(0, 7))).then((s) => {
    ;({ fixed, income: incomeCategories } = catalogFrom(s, fixedDefault, incomeDefault))
    groups = new Map((s?.categories ?? []).map((c) => [c.name, c.group ?? '']))
  })
  const isFixed = (c) => fixed.includes(c)
  const isIncomeCat = (c) => incomeCategories.includes(c)
  const month = (m) => { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m ?? '') || m > today.slice(0, 7)) throw new Bad('Invalid month.'); return m }

  const accountsOf = (s) => {
    const balances = s.balances ?? {}
    const list = Array.isArray(s.accounts) ? s.accounts : Object.keys(balances).map((name) => ({ name, kind: /\bcash\b/i.test(name) ? 'cash' : 'current' }))
    return list.map((a) => ({ id: a.name, name: a.name, balance: balances[a.name] ?? 0,
      gift: a.kind === 'gift' || giftAccounts.includes(a.name), cash: a.kind === 'cash' }))
  }

  // Entry from the summary -> the app's Row. Summary amounts are negative for money out.
  const rowOf = (e) => {
    const kind = e.kind === 'opening' ? 'transfer' : e.kind ?? (e.transferTo ? 'transfer' : e.amount > 0 && isIncomeCat(e.category) ? 'income' : 'expense')
    const id = e.id ?? e.key ?? 'x-' + fold([e.date, e.payee, e.amount, e.account].join('-')).replace(/[^a-z0-9]+/g, '-').slice(0, 90)
    return { id, kind, amount: kind === 'expense' ? -e.amount : Math.abs(e.amount), accountId: e.account, account: e.account,
      toAccountId: e.transferTo ?? undefined, toAccount: e.transferTo ?? undefined, categoryId: e.category ?? undefined,
      category: e.category ?? (kind === 'transfer' ? 'Transfer' : 'Uncategorised'), merchant: e.payee, date: e.date,
      ledgerId: e.id ?? null, note: e.note ?? undefined, curve: e.source === 'curve', source: e.source ?? 'ledger', undone: e.reversed === true,
      canUndo: e.canUndo === true, pending: false, opening: e.kind === 'opening' }
  }
  const rowsOf = async (m) => ((await load(m))?.entries ?? []).map(rowOf).filter((r) => !r.opening)
  const everyday = (r) => r.kind === 'expense' && !r.undone && !isFixed(r.category)

  async function categories(m) {
    const s = await load(m)
    const names = new Set([...(s?.categories ?? []).map((c) => c.name), ...(s?.budgets ?? []).map((b) => b.category), ...Object.keys(s?.byCategory ?? {})])
    const budgets = new Map((s?.budgets ?? []).map((b) => [b.category, b.budget]))
    const end = m === today.slice(0, 7) ? today : last(m)
    const fraction = Number(end.slice(8)) / Number(last(m).slice(8))
    return [...names].sort().map((name) => {
      const budget = budgets.get(name) ?? 0, spent = s?.byCategory?.[name] ?? 0
      const fx = isFixed(name), inc = isIncomeCat(name)
      return { id: name, name, group: groups.get(name) ?? '', fixed: fx, income: inc, budget, spent, left: budget - spent,
        pace: fx || inc ? 0 : spent - Math.round(budget * fraction) }
    })
  }

  async function bootstrap() {
    await prepare()
    const s = await load(today.slice(0, 7))
    return { today, demo: false, accounts: accountsOf(s ?? {}), categories: await categories(today.slice(0, 7)),
      inboxCount: (await inbox().catch(() => [])).length, merchants: [], readOnly: !writable,
      notLive: writable ? ['drafts'] : ['inbox', 'drafts'] }
  }

  async function overview(m = today.slice(0, 7)) {
    month(m)
    await prepare()
    const s = (await load(m)) ?? {}, cats = await categories(m)
    const every = cats.filter((c) => !c.income && !c.fixed)
    const end = m === today.slice(0, 7) ? today : last(m), n = Number(end.slice(8)), days = Number(last(m).slice(8))
    const budget = sum(every, (c) => c.budget), spent = sum(every, (c) => c.spent)
    const reserved = 0
    const left = budget - spent - reserved, daysLeft = m < today.slice(0, 7) ? 0 : days - n + 1
    const bills = s.bills ?? []
    const billsPaid = sum(bills, (b) => b.paid ?? 0)
    const billsDue = sum(bills.filter((b) => b.status === 'Due'), (b) => Math.max(0, b.amount - (b.paid ?? 0)))
    const income = (await rowsOf(m)).filter((r) => r.kind === 'income' && !r.undone).reduce((a, r) => a + r.amount, 0)
    const saved = income - billsPaid - (daysLeft ? billsDue + Math.max(budget, spent + reserved) : spent)
    const prior = await load(byMonth(m, -1))
    const priorEnd = m === today.slice(0, 7) ? shifted(end, -1) : last(byMonth(m, -1))
    const previous = sum(Object.entries(prior?.daily ?? {}).filter(([d]) => d <= priorEnd), ([, c]) => sum(Object.entries(c).filter(([k]) => !isFixed(k) && !isIncomeCat(k)), ([, v]) => v))
    return { month: m, spent, budget, left, reserved, safeToday: daysLeft ? Math.max(0, Math.floor(left / daysLeft)) : 0, daysLeft,
      pace: spent - Math.round((budget * n) / days), income, billsPaid, billsDue, saved, goal: Math.round((income * goalPercent) / 100),
      previous, streaks: await streaks(end), categories: cats, accounts: accountsOf(s), inboxCount: (await inbox().catch(() => [])).length, recapMonth: byMonth(m, -1) }
  }

  // Review list: entries booked as "Other" in the last 60 days whose merchant has no saved rule, plus widget proposals.
  async function inbox() {
    if (!writable || !rules) return []
    await prepare()
    const known = (await rules()).map((r) => fold(r.merchant)).filter(Boolean)
    const from = offset(today, -60), out = []
    for (const m of [byMonth(today, -2), byMonth(today, -1), today.slice(0, 7)])
      for (const r of await rowsOf(m)) if (r.category === 'Other' && r.kind === 'expense' && !r.undone && r.date >= from && !known.some((k) => fold(r.merchant).includes(k))) out.push({ ...r, pending: true, source: 'review' })
    return [...out, ...(extra ? extra() : [])].sort((a, b) => b.date.localeCompare(a.date))
  }

  // Streaks look back over at most the current and two earlier months.
  async function streaks(end) {
    const ms = [end.slice(0, 7), byMonth(end, -1), byMonth(end, -2)], daily = new Map(), takeaway = new Set(), limits = new Map()
    for (const m of ms) {
      const s = (await load(m)) ?? {}
      limits.set(m, sum((s.budgets ?? []).filter((b) => !isFixed(b.category) && !isIncomeCat(b.category)), (b) => b.budget))
      for (const [d, cats] of Object.entries(s.daily ?? {})) {
        for (const [c, v] of Object.entries(cats)) {
          if (isFixed(c) || isIncomeCat(c)) continue
          daily.set(d, (daily.get(d) ?? 0) + v)
          if (/take.?away|take.?out/i.test(c) && v > 0) takeaway.add(d)
        }
      }
    }
    const known = [...daily.keys()].sort()[0]
    const out = { noTakeaway: 0, underSafe: 0 }
    let a = true, b = true
    for (let d = end; known && d >= known && (a || b); d = offset(d, -1)) {
      if (takeaway.has(d)) a = false
      if (a) out.noTakeaway++
      const limit = limits.get(d.slice(0, 7)) ?? 0
      if (!limit || (daily.get(d) ?? 0) > Math.floor(limit / Number(last(d.slice(0, 7)).slice(8)))) b = false
      if (b) out.underSafe++
    }
    return out
  }

  async function budgets(m = today.slice(0, 7)) { month(m); await prepare(); return { categories: await categories(m) } }

  // Activity. With no month it looks back over the last 12 months (the summary is per month).
  async function transactions(query = {}, search = false) {
    await prepare()
    const { accountId, categoryId, kind, q = '', limit = 50 } = query
    const offsetBy = Math.max(0, Number(query.offset) || 0)
    const m = query.month ? month(query.month) : search ? today.slice(0, 7) : undefined
    const from = m ? m + '-01' : byMonth(today, -11) + '-01'
    const to = m ? (m === today.slice(0, 7) ? today : last(m)) : today
    const first = m ?? byMonth(today, -11)
    const terms = fold(q).split(' ').filter(Boolean)
    const all = []
    for (let x = byMonth(first + '-01', -1); x <= (m ?? today.slice(0, 7)); x = byMonth(x + '-01', 1)) all.push(...(await rowsOf(x)))
    const matching = all.filter((r) => (!kind || r.kind === kind) && (!accountId || r.accountId === accountId || r.toAccountId === accountId) &&
      (!categoryId || r.categoryId === categoryId) &&
      terms.every((t) => fold([r.merchant, r.note, r.account, r.toAccount, r.category].join(' ')).includes(t)))
    const within = (r, a, b) => r.date >= a && r.date <= b
    const current = matching.filter((r) => within(r, from, to)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    const total = (xs) => sum(xs.filter((r) => !r.undone && r.kind === (kind === 'income' ? 'income' : 'expense')), (r) => r.amount)
    const previous = m ? total(matching.filter((r) => within(r, shifted(from, -1), m === today.slice(0, 7) ? shifted(to, -1) : last(byMonth(m, -1))))) : 0
    return { rows: current.slice(offsetBy, offsetBy + Math.min(200, Number(limit) || 50)), total: total(current), count: current.length, previous, offset: offsetBy, limit: Number(limit) || 50 }
  }

  async function recap(m = byMonth(today, -1)) {
    month(m)
    await prepare()
    const o = await overview(m)
    const rows = (await rowsOf(m)).filter(everyday)
    const report = await buildReport({ period: 'month', date: m + '-01', today, load, fixed, incomeCategories })
    return { month: m, spent: o.spent, income: o.income, saved: o.saved, billsPaid: o.billsPaid,
      savingsRate: o.income ? Math.round((o.saved * 100) / o.income) : 0, merchants: group(rows, (r) => r.merchant).slice(0, 10), movers: report.movers }
  }
  // Bills for a month: the summary lists each bill with its latest account, category and usual day of the month.
  async function bills(m = today.slice(0, 7)) {
    month(m); await prepare()
    const s = (await load(m)) ?? {}
    const items = (s.bills ?? []).map((b) => {
      const dayOfMonth = Math.min(Number(b.due_day) || 1, Number(last(m).slice(8)))
      return { id: b.payee, name: b.payee, account: b.account ?? '', categoryId: b.category ?? '', amount: b.amount,
        date: m + '-' + String(dayOfMonth).padStart(2, '0'), monthly: b.amount, yearly: b.amount * 12, note: '', status: b.status,
        paid: b.paid ?? 0, owed: b.status === 'Due' ? Math.max(0, b.amount - (b.paid ?? 0)) : 0, subscription: false }
    }).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
    return { paid: sum(items, (i) => i.paid), due: sum(items, (i) => i.owed), monthly: sum(items, (i) => i.monthly), yearly: sum(items, (i) => i.yearly), items }
  }

  // Subscriptions: payees paid in the category named Subscription over the last 12 months, newest payment first.
  async function subscriptions() {
    await prepare()
    const latest = new Map()
    for (let i = 11; i >= 0; i--) for (const r of await rowsOf(byMonth(today, -i))) {
      if (r.category === 'Subscription' && r.kind === 'expense' && !r.undone && r.amount > 0) latest.set(r.merchant, r)
    }
    const items = [...latest.values()].map((r) => ({ id: r.merchant, name: r.merchant, account: r.account, categoryId: 'Subscription', amount: r.amount,
      date: r.date, monthly: r.amount, yearly: r.amount * 12, note: '', status: 'Paid', paid: r.amount, owed: 0, subscription: true }))
      .sort((a, b) => b.date.localeCompare(a.date))
    return { paid: sum(items, (i) => i.paid), due: 0, monthly: sum(items, (i) => i.monthly), yearly: sum(items, (i) => i.yearly), items }
  }

  // Income for a month. Next payday is the latest income date plus a month, since the ledger stores no pay schedule.
  async function income(m = today.slice(0, 7)) {
    month(m)
    const o = await overview(m)
    const rows = (await rowsOf(m)).filter((r) => r.kind === 'income').sort((a, b) => b.date.localeCompare(a.date))
    const recent = [...(await rowsOf(m)), ...(await rowsOf(byMonth(m, -1)))].filter((r) => r.kind === 'income' && !r.undone).map((r) => r.date).sort().at(-1)
    let next = recent ? shifted(recent, 1) : null
    if (next && next < today) next = shifted(next, 1)
    return { income: o.income, saved: o.saved, goal: o.goal, nextPayday: m === today.slice(0, 7) ? next : null, rows }
  }

  // One category: this month's merchants and payment methods, 12 months of history, and the rows.
  async function category(id, m = today.slice(0, 7)) {
    month(m); await prepare()
    if (typeof id !== 'string' || !id || id.length > 60) throw new Bad('Invalid category.')
    const cat = (await categories(m)).find((c) => c.id === id)
    if (!cat) throw Object.assign(new Bad('Category not found.'), { status: 404 })
    const rows = (await rowsOf(m)).filter((r) => r.categoryId === id && !r.undone).sort((a, b) => b.date.localeCompare(a.date))
    const history = []
    for (let i = 11; i >= 0; i--) { const mm = byMonth(m + '-01', -i); history.push({ month: mm, amount: (await load(mm))?.byCategory?.[id] ?? 0 }) }
    return { category: cat, merchants: group(rows, (r) => r.merchant).slice(0, 8),
      methods: group(rows, (r) => (r.curve ? 'Curve · ' : '') + r.account), history, rows: rows.slice(0, 200) }
  }
  return { rowOf, inbox, bootstrap, overview, budgets, transactions, recap, categories, bills, subscriptions, income, category }
}
export { Bad }
