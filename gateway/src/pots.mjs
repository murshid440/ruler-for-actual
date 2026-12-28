import { request } from 'node:http'

// Savings pots live in a separate service on a Unix socket.
// This gateway only passes a fixed set of calls through. It never talks to Actual and never moves money.
export const ACTIONS = ['create', 'edit', 'add', 'take', 'move', 'close', 'relocate', 'rename_place']
const ID = /^[A-Za-z0-9_-]{1,64}$/

export class Refused extends Error { constructor(message, status = 400) { super(message); this.status = status } }

// POST a JSON body to the pots service and return [status, parsed body].
export function call(socketPath, path, body, { timeout = 15_000, send = request } = {}) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body)
    const req = send({ socketPath, path, method: 'POST', timeout,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), accept: 'application/json' } }, (res) => {
      const chunks = []
      let size = 0
      res.on('data', (c) => { size += c.length; if (size > 1_000_000) { req.destroy(); reject(new Error('too large')) } else chunks.push(c) })
      res.on('end', () => {
        try { resolve([res.statusCode, JSON.parse(Buffer.concat(chunks).toString('utf8'))]) } catch { reject(new Error('bad response')) }
      })
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end(payload)
  })
}

// Checks what the browser may send. The service does its own validation; this keeps the surface small.
export function checkPropose(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refused('Send a pot change as an object.')
  if (!ACTIONS.includes(body.action)) throw new Refused('Unknown pot change.')
  if (JSON.stringify(body).length > 4000) throw new Refused('That change is too large.')
  return body
}
export function checkId(body) {
  if (!body || typeof body.id !== 'string' || !ID.test(body.id) || Object.keys(body).length !== 1) throw new Refused('Invalid ID.')
  return { id: body.id }
}

// Fastify routes: GET /api/pots, POST /api/pots/propose|commit|undo.
export function registerPots(app, { socket, authed, fail, send }) {
  const run = async (reply, path, body) => {
    try {
      const [status, data] = await call(socket, path, body, { send })
      return reply.code(status === 200 ? 200 : status >= 500 ? 502 : 400).send(status === 200 ? data : { error: data?.error ?? 'Pots service refused this.', message: data?.error ?? 'Pots service refused this.' })
    } catch {
      return fail(reply, 503, 'Savings pots are unavailable. Nothing was changed; check before retrying.')
    }
  }
  app.get('/api/pots', async (req, reply) => authed(req) ? run(reply, '/view', {}) : fail(reply, 401, 'Sign in with your passkey.'))
  for (const [name, check] of [['propose', checkPropose], ['commit', checkId], ['undo', checkId]]) {
    app.post('/api/pots/' + name, async (req, reply) => {
      if (!authed(req)) return fail(reply, 401, 'Sign in with your passkey.')
      let body
      try { body = check(req.body) } catch (e) { return fail(reply, e.status ?? 400, e.message) }
      return run(reply, '/' + name, body)
    })
  }
}
