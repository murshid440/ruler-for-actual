// Fictional pots service for the local demo only: the same calls as the optional pots service
// (/view /propose /commit /undo on a unix socket), with made-up numbers kept in memory.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'

const today = new Date().toISOString().slice(0, 10)
const y = Number(today.slice(0, 4))
const mon = (back) => new Date(Date.UTC(y, Number(today.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 7)
const run = (a) => a.map((amount, i) => ({ month: mon(a.length - 1 - i), amount }))
const pots = [
  { id: 'p1', name: 'Adventure', target: 450000, deadline: `${y + 1}-04-15`, protected: false, saved: 212000, held: [{ place: 'Main', amount: 180000 }, { place: 'Cash', amount: 32000 }],
    status: 'behind', added_this_month: 0, needed_monthly: 47600, still_needed_this_month: 47600, expected_by: `${y + 1}-09`, months: run([25000, 30000, 25000, 30000, 25000, 30000]), recent: [
      { id: 'r1', date: `${mon(6)}-01`, amount: 112000, opening: true, note: null },
      { id: 'r2', date: `${mon(5)}-01`, amount: 25000, opening: false, note: null },
      { id: 'r3', date: `${mon(4)}-01`, amount: 30000, opening: false, note: null },
      { id: 'r4', date: `${mon(3)}-01`, amount: 25000, opening: false, note: null },
      { id: 'r5', date: `${mon(2)}-12`, amount: -10000, opening: false, note: 'ticket deposit' },
      { id: 'r6', date: `${mon(1)}-01`, amount: 30000, opening: false, note: null },
    ] },
  { id: 'p2', name: 'Emergency fund', target: 600000, deadline: null, protected: true, saved: 410000, held: [{ place: 'Reserve', amount: 410000 }],
    status: 'saving', added_this_month: 0, needed_monthly: null, still_needed_this_month: null, expected_by: null, months: run([15000, 15000, 20000, 15000, 15000, 15000]), recent: [] },
  { id: 'p3', name: 'Family trip', target: 250000, deadline: `${y + 1}-08-01`, protected: false, saved: 40000, held: [{ place: 'Main', amount: 40000 }],
    status: 'on track', added_this_month: 5000, needed_monthly: 17500, still_needed_this_month: 12500, expected_by: `${y + 1}-07`, months: run([5000, 0, 5000, 5000, 0, 5000]), recent: [
      { id: 't1', date: `${mon(5)}-01`, amount: 15000, opening: true, note: null }, { id: 't2', date: `${mon(2)}-01`, amount: 5000, opening: false, note: null }, { id: 't3', date: `${mon(0)}-01`, amount: 5000, opening: false, note: null }] },
  { id: 'p4', name: 'Cash float', target: 30000, deadline: null, protected: false, saved: 21000, held: [{ place: 'Cash', amount: 21000 }],
    status: 'saving', added_this_month: 0, needed_monthly: null, still_needed_this_month: null, expected_by: null, months: run([0, 5000, 0, 0, 0, 0]), recent: [] },
  { id: 'p5', name: 'New car', target: null, deadline: null, protected: false, saved: 40000, held: [{ place: 'Main', amount: 25000 }, { place: 'Reserve', amount: 15000 }],
    status: 'saving', added_this_month: 0, needed_monthly: null, still_needed_this_month: null, expected_by: null, months: run([0, 0, 0, 0, 0, 0]), recent: [] },
]
const place = (name, balance) => {
  const inPots = pots.reduce((s, p) => s + (p.held.find((h) => h.place === name)?.amount ?? 0), 0)
  return { place: name, in_actual: balance !== null, balance, in_pots: inPots, unallocated: balance === null ? null : balance - inPots }
}
const view = () => {
  for (const p of pots) { p.saved = p.held.reduce((s, h) => s + h.amount, 0); p.percent = p.target ? Math.round((p.saved / p.target) * 100) : null }
  return { today, currency: 'GBP', total_saved: pots.reduce((s, p) => s + p.saved, 0), ledger_available: true, pots,
    places: [place('Main', 230000), place('Cash', null), place('Reserve', 400000), place('Travel', 15000)],
    suggestions: [{ kind: 'pace', text: 'Adventure needs £476 a month; the last three months averaged £283.', amount: 19300, pot: 'Adventure' }] }
}
const pending = new Map(), done = new Map()
const money = (n) => '£' + (n / 100).toFixed(2)
const find = (name) => pots.find((p) => p.name.toLowerCase() === String(name).toLowerCase())
function apply(body, sign = 1) {
  const p = find(body.pot ?? body.from)
  if (body.action === 'add' || body.action === 'take') {
    const h = p.held.find((x) => x.place === body.place) ?? (p.held.push({ place: body.place, amount: 0 }), p.held.at(-1))
    h.amount += sign * (body.action === 'add' ? body.amount : -body.amount)
  }
}
const server = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => (raw += c))
  req.on('end', () => {
    const send = (status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)) }
    const body = JSON.parse(raw || '{}')
    if (req.url === '/view') return send(200, view())
    if (req.url === '/propose') {
      const id = randomBytes(6).toString('hex')
      const preview = [`${body.action} ${body.amount ? money(body.amount) : ''} ${body.pot ?? body.name ?? body.from ?? ''}`.replace(/\s+/g, ' ').trim() + ' (sample)']
      const real_transfers = body.action === 'move' && body.from === body.to ? [{ from: body.place, to: body.to_place, amount: body.amount, in_actual: null }] : []
      pending.set(id, body)
      return send(200, { id, action: body.action, preview, real_transfers, committed: false })
    }
    if (req.url === '/commit') { const b = pending.get(body.id); if (!b) return send(400, { error: 'Unknown or expired change' }); apply(b); done.set(body.id, b); pending.delete(body.id); return send(200, { id: body.id, committed: true }) }
    if (req.url === '/undo') { const b = done.get(body.id); if (!b) return send(400, { error: 'Nothing to undo' }); apply(b, -1); done.delete(body.id); return send(200, { id: body.id, undone: true }) }
    send(404, { error: 'Not found' })
  })
})
export const listen = (path) => new Promise((resolve) => server.listen(path, () => resolve(server)))
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv[2]) await listen(process.argv[2])
