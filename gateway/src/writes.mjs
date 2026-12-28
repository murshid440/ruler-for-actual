// Optional socket adapter. The user reviews a proposal before the app sends its ID
// to the commit socket. Merchant rules use the separate import socket.
import { call } from './pots.mjs'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'

class Fail extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code } }
const fold = (s) => String(s ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
const gbp = (pence) => '£' + (Math.abs(pence) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const TTL = 30 * 60 * 1000
const WIDGET_TTL = 30 * 24 * 60 * 60 * 1000 // widget entries wait for the person, so they are kept on disk

export function writes({ sockets, todayOf, load, rowOf, now = Date.now, caller = call, keepFile }) {
  const proposals = new Map()   // id -> { duplicate, entry, at }
  const keep = () => { if (!keepFile) return
    writeFileSync(keepFile + '.tmp', JSON.stringify([...proposals].filter(([, p]) => p.widget)), { mode: 0o600 })
    renameSync(keepFile + '.tmp', keepFile) }
  if (keepFile) try { for (const [id, p] of JSON.parse(readFileSync(keepFile, 'utf8'))) proposals.set(id, p) }
  catch (e) { if (e.code !== 'ENOENT') console.error('Saved widget entries could not be read.') }
  const sweep = () => { for (const [id, p] of proposals) if (now() - p.at > (p.widget ? WIDGET_TTL : TTL)) proposals.delete(id) }

  const ask = async (socket, path, body) => {
    let status, data
    try { [status, data] = await caller(socket, path, body, { timeout: 30_000 }) }
    catch { throw new Fail(503, 'unavailable', 'Ledger unavailable. Nothing was saved. Check Activity before retrying.') }
    if (status === 200) return data
    if (status >= 500) throw new Fail(502, 'unavailable', 'Ledger could not confirm this. Check Activity before retrying.')
    throw new Fail(status === 404 || status === 410 ? status : 400, 'refused', data?.error ?? 'The ledger refused this.')
  }

  // The app's draft -> the ledger's entry. Money out is negative. The ledger has no note field, so notes are not sent.
  function entryOf(d) {
    if (!d || typeof d !== 'object') throw new Fail(400, 'invalid', 'Invalid entry.')
    const amount = Number(d.amount)
    if (!Number.isInteger(amount) || amount <= 0) throw new Fail(400, 'invalid', 'Enter an amount above zero.')
    if (!['expense', 'income', 'transfer'].includes(d.kind)) throw new Fail(400, 'invalid', 'Invalid entry type.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '')) throw new Fail(400, 'invalid', 'Invalid date.')
    if (typeof d.merchant !== 'string' || !d.merchant.trim() || typeof d.accountId !== 'string') throw new Fail(400, 'invalid', 'Add a merchant and an account.')
    const entry = { date: d.date, amount: d.kind === 'income' ? amount : -amount, payee: d.merchant.trim().slice(0, 120), account: d.accountId }
    if (d.kind === 'transfer') {
      if (!d.toAccountId || d.toAccountId === d.accountId) throw new Fail(400, 'invalid', 'Choose a different account to transfer to.')
      return { ...entry, category: null, transferTo: d.toAccountId }
    }
    if (!d.categoryId) throw new Fail(400, 'invalid', 'Choose a category.')
    return { ...entry, category: d.categoryId, transferTo: null }
  }
  const describe = (e) => e.transferTo ? `Move ${gbp(e.amount)} from ${e.account} to ${e.transferTo}`
    : e.amount < 0 ? `Spend ${gbp(e.amount)} at ${e.payee} from ${e.account} (${e.category})` : `Receive ${gbp(e.amount)} from ${e.payee} into ${e.account} (${e.category})`

  async function isDuplicate(e) {
    const rows = [...(await load(e.date.slice(0, 7)))?.entries ?? []]
    return rows.some((r) => r.date === e.date && r.amount === e.amount && fold(r.payee) === fold(e.payee) && r.account === e.account && !r.reversed)
  }

  async function propose(draft) {
    sweep()
    const out = await ask(sockets.proposal, '/propose', entryOf(draft))
    const entry = out.entry ?? entryOf(draft)
    const duplicate = await isDuplicate(entry)
    proposals.set(out.id, { duplicate, entry, at: now() })
    return { proposalId: out.id, preview: describe(entry), duplicate, draft }
  }

  // A quick entry from a widget is only a proposal. It waits in the app's Review list until it is confirmed there.
  async function widgetPropose(draft) {
    const out = await propose(draft)
    proposals.get(out.proposalId).widget = true
    keep()
    return { id: out.proposalId, status: 'proposed' }
  }
  const waiting = () => { sweep(); return [...proposals].filter(([, p]) => p.widget).map(([id, p]) => rowOf({ ...p.entry, id, key: id,
    kind: p.entry.transferTo ? 'transfer' : p.entry.amount > 0 ? 'income' : 'expense', source: 'widget', pending: true })).map((r) => ({ ...r, pending: true })) }

  async function commit({ proposalId, allowDuplicate }) {
    sweep()
    if (typeof proposalId !== 'string' || !/^[a-f0-9]{12}$/.test(proposalId)) throw new Fail(400, 'invalid', 'Invalid proposal.')
    const p = proposals.get(proposalId)
    if (p?.duplicate && allowDuplicate !== true) throw new Fail(409, 'duplicate', 'This looks like a duplicate of an entry already booked. Confirm to book it anyway.')
    const out = await ask(sockets.app, '/commit', { id: proposalId })
    proposals.delete(proposalId)
    if (p?.widget) keep()
    const entry = out.entry ?? p?.entry
    return { row: rowOf({ ...entry, id: out.id, key: out.id, kind: entry.transferTo ? 'transfer' : entry.amount > 0 ? 'income' : 'expense', source: 'ruler', canUndo: true }) }
  }

  async function undo({ id }) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Fail(400, 'invalid', 'Invalid ID.')
    await ask(sockets.app, '/undo', { id })
    return { ok: true }
  }

  // Find a booked entry by its ledger id or list key in the last three months.
  async function find(id) {
    for (let i = 0; i < 3; i++) {
      const d = new Date(todayOf() + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - i)
      const e = ((await load(d.toISOString().slice(0, 7)))?.entries ?? []).find((x) => (x.id === id || x.key === id) && !x.reversed)
      if (e) return e
    }
    throw new Fail(404, 'missing', 'That entry was not found in the last three months, or it was already undone.')
  }

  // Change an entry's category: propose the corrected entry, undo the original, then commit the new one.
  // If the last step fails the original stays undone, and the message says so.
  async function recategorise(id, category, found) {
    const old = found ?? await find(id)
    if (!category || category === old.category) throw new Fail(400, 'invalid', 'Choose a different category.')
    const draft = { date: old.date, amount: old.amount, payee: old.payee, account: old.account, category, transferTo: old.transferTo ?? null }
    const out = await ask(sockets.proposal, '/propose', draft)
    await ask(sockets.app, '/undo', { id })
    try {
      const done = await ask(sockets.app, '/commit', { id: out.id })
      return { row: rowOf({ ...draft, id: done.id, key: done.id, kind: old.amount > 0 ? 'income' : 'expense', source: 'ruler', canUndo: true }) }
    } catch {
      throw new Fail(502, 'partial', 'The original entry was undone but the corrected one was not saved. Add it again from Activity.')
    }
  }

  async function edit(body) {
    if (!body || typeof body.id !== 'string') throw new Fail(400, 'invalid', 'Invalid ID.')
    if (body.categoryId === undefined) throw new Fail(400, 'invalid', 'Notes cannot be saved through this adapter. Change the category, or add a rule.')
    return recategorise(body.id, body.categoryId)
  }

  async function learn(merchant, category) {
    if (typeof merchant !== 'string' || !merchant.trim() || merchant.length > 120 || typeof category !== 'string' || !category || category.length > 60)
      throw new Fail(400, 'invalid', 'Choose a merchant and a category.')
    await ask(sockets.import, '/learn', { rules: [{ merchant: merchant.trim(), category }] })
    return { ok: true }
  }
  // Set a category's budget for a month, and optionally the months after it. The ledger checks the category and dates.
  async function budget({ month, categoryId, amount, months = 1 } = {}) {
    if (typeof month !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw new Fail(400, 'invalid', 'Choose a month.')
    if (typeof categoryId !== 'string' || !/^[\x20-\x7e]{1,60}$/.test(categoryId)) throw new Fail(400, 'invalid', 'Choose a category.')
    if (!Number.isInteger(amount) || amount < 0 || amount > 5_000_000) throw new Fail(400, 'invalid', 'Enter an amount from £0 to £50,000.')
    if (!Number.isInteger(months) || months < 1 || months > 12) throw new Fail(400, 'invalid', 'Choose between 1 and 12 months.')
    // A timeout or a 5xx may have happened after the ledger saved it. Saving the same figure twice is harmless.
    let out
    try { out = await ask(sockets.import, '/budget', { month, category: categoryId, amount, months }) }
    catch (e) {
      if (e instanceof Fail && e.status >= 500) throw new Fail(e.status, 'unconfirmed', 'Could not confirm this was saved. Check the budget, then save it again if it is not there. Saving the same figure twice is safe.')
      throw e
    }
    return { ok: true, id: out.id ?? null, month: out.month ?? month, months: out.months ?? months, amount: out.amount ?? amount, previous: out.previous ?? null }
  }
  const rules = async () => (await ask(sockets.import, '/rules', {})).rules ?? []

  // Review: confirm an entry booked as "Other" with a category. Saves a rule for next time, then fixes the booked entry.
  // An entry typed straight into Actual has no ledger id, so only the rule is saved for it.
  async function confirmReview(id, { categoryId } = {}) {
    if (!categoryId) throw new Fail(400, 'invalid', 'Choose a category.')
    const old = await find(id)
    await learn(old.payee, categoryId)
    if (!old.id) return { row: rowOf({ ...old, category: old.category }) }
    return recategorise(old.id, categoryId, old)
  }

  const confirmInbox = (id, body = {}) => proposals.get(id)?.widget
    ? commit({ proposalId: id, allowDuplicate: body.allowDuplicate })
    : confirmReview(id, body)
  return { widgetPropose, waiting, confirmInbox, propose, commit, undo, edit, learn, rules, budget, confirmReview, Fail }
}
export { Fail }
