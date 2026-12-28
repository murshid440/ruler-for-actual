import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { writes } from '../src/writes.mjs'
import { gateway } from '../src/app.mjs'
import { settings } from '../src/config.mjs'

const S = { proposal: '/b.sock', app: '/a.sock', import: '/i.sock' }
const month = { entries: [
  { key: 'k1', id: 'h1', date: '2026-12-20', payee: 'Cafe', amount: -350, account: 'Current', category: 'Other', source: 'ruler' },
  { key: 'k2', id: null, date: '2026-12-21', payee: 'Typed', amount: -900, account: 'Current', category: 'Other' },
] }
const rowOf = (e) => ({ id: e.id, merchant: e.payee, amount: Math.abs(e.amount), category: e.category, pending: e.pending, source: e.source })
function make(script = {}) {
  const calls = []
  const caller = async (socket, path, body) => {
    calls.push([socket, path, body])
    const r = script[socket + path]
    if (typeof r === 'function') return r(body)
    return r ?? [200, { ok: true }]
  }
  const w = writes({ sockets: S, todayOf: () => '2026-12-23', load: async () => month, rowOf, caller })
  return { w, calls }
}
const draft = { kind: 'expense', amount: 350, accountId: 'Current', categoryId: 'Coffee', merchant: ' Cafe ', date: '2026-12-23' }

test('propose turns a draft into a ledger entry (money out is negative) and describes it', async () => {
  const { w, calls } = make({ '/b.sock/propose': (b) => [200, { id: 'a1b2c3d4e5f6', entry: b, committed: false }] })
  const p = await w.propose(draft)
  assert.deepEqual(calls[0], ['/b.sock', '/propose', { date: '2026-12-23', amount: -350, payee: 'Cafe', account: 'Current', category: 'Coffee', transferTo: null }])
  assert.equal(p.proposalId, 'a1b2c3d4e5f6'); assert.equal(p.duplicate, false)
  assert.equal(p.preview, 'Spend £3.50 at Cafe from Current (Coffee)')
  const t = await w.propose({ kind: 'transfer', amount: 5000, accountId: 'Current', toAccountId: 'Savings', merchant: 'Move', date: '2026-12-23' })
  assert.match(t.preview, /Move £50.00 from Current to Savings/)
  assert.equal(calls[1][2].transferTo, 'Savings'); assert.equal(calls[1][2].category, null)
})

test('bad drafts are refused before the ledger is asked', async () => {
  const { w, calls } = make()
  for (const bad of [{ ...draft, amount: 0 }, { ...draft, amount: 1.5 }, { ...draft, kind: 'gift' }, { ...draft, date: '23/12' }, { ...draft, categoryId: '' },
    { ...draft, merchant: ' ' }, { kind: 'transfer', amount: 1, accountId: 'A', toAccountId: 'A', merchant: 'x', date: '2026-12-23' }, null])
    await assert.rejects(w.propose(bad), { status: 400 })
  assert.equal(calls.length, 0)
})

test('a likely duplicate needs an explicit confirm; commit goes to app.sock with only the id', async () => {
  const { w, calls } = make({ '/b.sock/propose': (b) => [200, { id: 'aaaaaaaaaaaa', entry: b }], '/a.sock/commit': [200, { id: 'aaaaaaaaaaaa', committed: true }] })
  month.entries.push({ key: 'k9', id: 'h9', date: '2026-12-23', payee: 'cafe', amount: -350, account: 'Current', category: 'Coffee' })
  const p = await w.propose(draft)
  month.entries.pop()
  assert.equal(p.duplicate, true)
  await assert.rejects(w.commit({ proposalId: p.proposalId }), { status: 409, code: 'duplicate' })
  const done = await w.commit({ proposalId: p.proposalId, allowDuplicate: true })
  assert.deepEqual(calls.at(-1), ['/a.sock', '/commit', { id: 'aaaaaaaaaaaa' }])
  assert.equal(done.row.id, 'aaaaaaaaaaaa')
  await assert.rejects(w.commit({ proposalId: '../x' }), { status: 400 })
})

test('ledger errors are shown plainly, and a dead socket says nothing was saved', async () => {
  const { w } = make({ '/b.sock/propose': [400, { error: 'Unknown or non-unique category' }] })
  await assert.rejects(w.propose(draft), { status: 400, message: 'Unknown or non-unique category' })
  const dead = writes({ sockets: S, todayOf: () => '2026-12-23', load: async () => month, rowOf, caller: async () => { throw new Error('ENOENT') } })
  await assert.rejects(dead.propose(draft), (e) => e.status === 503 && /Nothing was saved/.test(e.message))
})

test('undo sends the ledger id only', async () => {
  const { w, calls } = make()
  await w.undo({ id: 'h1' })
  assert.deepEqual(calls[0], ['/a.sock', '/undo', { id: 'h1' }])
  await assert.rejects(w.undo({ id: '../x' }), { status: 400 })
})

test('changing a category proposes the new entry, undoes the old one, then commits', async () => {
  const { w, calls } = make({ '/b.sock/propose': [200, { id: 'bbbbbbbbbbbb' }], '/a.sock/commit': [200, { id: 'bbbbbbbbbbbb' }] })
  const r = await w.edit({ id: 'h1', categoryId: 'Coffee' })
  assert.deepEqual(calls.map(([s, p]) => s + p), ['/b.sock/propose', '/a.sock/undo', '/a.sock/commit'])
  assert.deepEqual(calls[0][2], { date: '2026-12-20', amount: -350, payee: 'Cafe', account: 'Current', category: 'Coffee', transferTo: null })
  assert.equal(r.row.id, 'bbbbbbbbbbbb')
  await assert.rejects(w.edit({ id: 'h1', note: 'x' }), /Notes cannot be saved/)
})

test('if the last step fails the person is told the original is undone', async () => {
  const { w } = make({ '/b.sock/propose': [200, { id: 'cccccccccccc' }], '/a.sock/commit': [503, {}] })
  await assert.rejects(w.edit({ id: 'h1', categoryId: 'Coffee' }), (e) => e.code === 'partial' && /original entry was undone/.test(e.message))
})

test('review: save the rule, then fix the booked entry; typed-in-Actual rows get the rule only', async () => {
  const a = make({ '/b.sock/propose': [200, { id: 'dddddddddddd' }], '/a.sock/commit': [200, { id: 'dddddddddddd' }] })
  await a.w.confirmReview('h1', { categoryId: 'Coffee' })
  assert.deepEqual(a.calls[0], ['/i.sock', '/learn', { rules: [{ merchant: 'Cafe', category: 'Coffee' }] }])
  assert.equal(a.calls.length, 4)
  const b = make()
  await b.w.confirmReview('k2', { categoryId: 'Lunch' })
  assert.deepEqual(b.calls.map(([s, p]) => s + p), ['/i.sock/learn'])
  await assert.rejects(b.w.confirmReview('k2', {}), { status: 400 })
})

test('a widget proposal waits in Review and is committed only when confirmed there', async () => {
  const { w, calls } = make({ '/b.sock/propose': (b) => [200, { id: 'eeeeeeeeeeee', entry: b }], '/a.sock/commit': [200, { id: 'eeeeeeeeeeee' }] })
  const r = await w.widgetPropose({ kind: 'expense', amount: 350, accountId: 'Current', categoryId: 'Coffee', merchant: 'Coffee', date: '2026-12-23' })
  assert.deepEqual(r, { id: 'eeeeeeeeeeee', status: 'proposed' })
  assert.equal(calls.some(([s]) => s === '/a.sock'), false)
  assert.deepEqual(w.waiting().map((x) => [x.id, x.pending, x.source]), [['eeeeeeeeeeee', true, 'widget']])
  await w.confirmInbox('eeeeeeeeeeee', {})
  assert.deepEqual(calls.at(-1), ['/a.sock', '/commit', { id: 'eeeeeeeeeeee' }])
  assert.equal(w.waiting().length, 0)
})

test('a widget entry survives a restart and a day of waiting', async () => {
  const keepFile = join(mkdtempSync(join(tmpdir(), 'ruler-keep-')), 'widget.json')
  let clock = 0
  const caller = async (s, path, b) => [200, path === '/propose' ? { id: 'abababababab', entry: b } : { id: 'abababababab' }]
  const start = () => writes({ sockets: { proposal: '/b.sock', app: '/a.sock', import: '/i.sock' }, todayOf: () => '2026-12-23', load: async () => ({ entries: [] }), rowOf: (e) => e, now: () => clock, caller, keepFile })
  await start().widgetPropose({ kind: 'expense', amount: 350, accountId: 'Current', categoryId: 'Coffee', merchant: 'Coffee', date: '2026-12-23' })
  clock = 24 * 60 * 60 * 1000
  const later = start()
  assert.deepEqual(later.waiting().map((x) => x.id), ['abababababab'])
  await later.confirmInbox('abababababab', {})
  assert.equal(start().waiting().length, 0)
})

// Route level: real gateway, stub unix sockets, demo session. Kit mode is switched on after validation, as in the preview.
async function routes(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ruler-writes-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'index.html'), 'x')
  const seen = []
  const stub = (name, fn) => { const sock = join(dir, name + '.sock'); const s = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { const body = JSON.parse(b || '{}'); seen.push([name, req.url, body]); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(fn(req.url, body))) }) }).listen(sock); t.after(() => s.close()); return once(s, 'listening').then(() => sock) }
  const proposal = await stub('proposal', (u, b) => u === '/summary' ? { entries: [], balances: { Current: 1 }, budgets: [], byCategory: {}, daily: {}, bills: [] } : { id: 'ffffffffffff', entry: b })
  const app = await stub('app', (u, b) => ({ id: b.id, committed: true }))
  const imp = await stub('import', (u) => u === '/rules' ? { rules: [] } : { ok: true })
  const cfg = settings({ WEB_MODE: 'demo', APP_TOKEN: 'a'.repeat(40), DATA_DIR: dir, WEB_DIST: dir, PUBLIC_ORIGIN: 'http://127.0.0.1:3000' })
  Object.assign(cfg, { reports: 'kit', summary: proposal, app, import: imp, widgetHashes: [createHash('sha256').update('device-token').digest('hex')], quickAccount: 'Current' })
  const gw = await gateway(cfg)
  t.after(() => gw.close())
  const headers = { host: cfg.url.host, 'x-ruler-user': cfg.owner }
  const st = await gw.inject({ url: '/auth/status', headers })
  const c = st.cookies[0]
  const session = { ...headers, cookie: c.name + '=' + c.value }
  const post = (url, payload, h = {}) => gw.inject({ url, method: 'POST', payload, headers: { ...session, 'x-csrf-token': st.json().csrf, origin: cfg.url.origin, ...h } })
  return { gw, post, session, headers, seen }
}

test('routes: propose then commit then undo reach the right sockets; others are still not live', async (t) => {
  const r = await routes(t)
  const p = await r.post('/api/propose', { kind: 'expense', amount: 350, accountId: 'Current', categoryId: 'Coffee', merchant: 'Cafe', date: '2026-12-23' })
  assert.equal(p.statusCode, 200); assert.equal(p.json().proposalId, 'ffffffffffff')
  assert.equal((await r.post('/api/commit', { proposalId: 'ffffffffffff' })).statusCode, 200)
  assert.equal((await r.post('/api/undo', { id: 'ffffffffffff' })).statusCode, 200)
  assert.deepEqual(r.seen.map(([n, u]) => n + u).filter((x) => !x.startsWith('proposal/summary')), ['proposal/propose', 'app/commit', 'app/undo'])
  assert.equal((await r.post('/api/capture', {})).statusCode, 404)
  assert.equal((await r.post('/api/propose', { amount: 0 })).statusCode, 400)
  const boot = await r.gw.inject({ url: '/api/bootstrap', headers: r.session })
  assert.equal(boot.json().readOnly, false); assert.deepEqual(boot.json().notLive, ['drafts'])
})

test('routes: quick entry needs a device token, only proposes, and shows up in Review', async (t) => {
  const r = await routes(t)
  const body = { amount_minor: 350, currency: 'GBP', category: 'Coffee', note: '', source: 'shortcut' }
  const noToken = await r.gw.inject({ url: '/api/quick-entry', method: 'POST', payload: body, headers: r.headers })
  assert.equal(noToken.statusCode, 401)
  const ok = await r.gw.inject({ url: '/api/quick-entry', method: 'POST', payload: body, headers: { ...r.headers, authorization: 'Bearer device-token' } })
  assert.equal(ok.statusCode, 201); assert.deepEqual(ok.json(), { id: 'ffffffffffff', status: 'proposed' })
  assert.equal(r.seen.some(([n]) => n === 'app'), false)
  const bad = await r.gw.inject({ url: '/api/quick-entry', method: 'POST', payload: { ...body, amount_minor: -5 }, headers: { ...r.headers, authorization: 'Bearer device-token' } })
  assert.equal(bad.statusCode, 400)
  const inbox = await r.gw.inject({ url: '/api/inbox', headers: r.session })
  assert.deepEqual(inbox.json().items.map((x) => [x.id, x.pending, x.source]), [['ffffffffffff', true, 'widget']])
  assert.equal((await r.post('/api/inbox/ffffffffffff/confirm', {})).statusCode, 200)
  assert.equal(r.seen.at(-1)[0], 'app')
})

test('budget: validates shape, then asks the import service to set it', async () => {
  const { w, calls } = make({ '/i.sock/budget': [200, { id: 'b0123456789ab', category: 'Groceries', month: '2026-12', months: 3, amount: 40000, previous: 5000 }] })
  const out = await w.budget({ month: '2026-12', categoryId: 'Groceries', amount: 40000, months: 3 })
  assert.deepEqual(calls[0], ['/i.sock', '/budget', { month: '2026-12', category: 'Groceries', amount: 40000, months: 3 }])
  assert.deepEqual(out, { ok: true, id: 'b0123456789ab', month: '2026-12', months: 3, amount: 40000, previous: 5000 })
  for (const bad of [{}, { month: '2026-13', categoryId: 'A', amount: 1 }, { month: '2026-12', categoryId: '', amount: 1 },
    { month: '2026-12', categoryId: 'A', amount: -1 }, { month: '2026-12', categoryId: 'A', amount: 1.5 },
    { month: '2026-12', categoryId: 'A', amount: 5000001 }, { month: '2026-12', categoryId: 'A', amount: 1, months: 13 }])
    await assert.rejects(w.budget(bad), { status: 400 })
  assert.equal(calls.length, 1)
  const refused = make({ '/i.sock/budget': [400, { error: 'Unknown or non-unique category' }] })
  await assert.rejects(refused.w.budget({ month: '2026-12', categoryId: 'Nope', amount: 1 }), { message: 'Unknown or non-unique category' })
  const down = make({ '/i.sock/budget': [503, { error: 'down' }] })
  await assert.rejects(down.w.budget({ month: '2026-12', categoryId: 'Groceries', amount: 1 }), (e) => e.status >= 500 && /safe/.test(e.message) && !/Nothing was saved/.test(e.message))
})
