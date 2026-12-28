import Fastify from 'fastify';
import Database from 'better-sqlite3';
import { Type as T, type TSchema, type Static } from '@sinclair/typebox';
import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { date, draftSchema, Fault, id, insist, merchant, month, note } from './domain.js';
import { Store } from './store.js';
import { Demo } from './demo.js';
import { Ledger } from './ledger.js';

const obj = <P extends Record<string, TSchema>>(p: P) => T.Object(p, { additionalProperties: false });
const empty = obj({}),
  periodQuery = obj({ month: T.Optional(month) });
const txQ = obj({
  month: T.Optional(month),
  q: T.Optional(T.String({ maxLength: 150 })),
  kind: T.Optional(T.Union(['expense', 'income', 'transfer', 'pending'].map((v) => T.Literal(v)))),
  from: T.Optional(date),
  to: T.Optional(date),
  categoryId: T.Optional(id),
  accountId: T.Optional(id),
  offset: T.Optional(T.String({ pattern: '^[0-9]{1,8}$' })),
  limit: T.Optional(T.String({ pattern: '^[0-9]{1,3}$' })),
});
const confirm = obj({ proposalId: id, allowDuplicate: T.Optional(T.Boolean()) });
const digest = (s: string) => createHash('sha256').update(s).digest();
type Role = 'app' | 'proposal' | 'confirm';
export async function server(env: NodeJS.ProcessEnv) {
  const mode = env.LEDGER_MODE;
  insist(mode === 'actual' || mode === 'demo', 'LEDGER_MODE must explicitly select demo or actual.');
  const demo = mode === 'demo',
    dir = resolve(env.DATA_DIR || './data');
  const tokens = { app: env.APP_TOKEN!, proposal: env.PROPOSAL_TOKEN!, confirm: env.CONFIRM_TOKEN! };
  insist(
    Object.values(tokens).every((x) => x && /^[A-Za-z0-9_-]{32,256}$/.test(x)) &&
      new Set(Object.values(tokens)).size === 3,
    'Use three independent high-entropy tokens.',
  );
  if (!demo) insist(env.ACTUAL_SYNC_ID && env.ACTUAL_SERVER_URL, 'Missing Actual configuration.');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // A kernel-held SQLite transaction on a separate file is released
  // automatically after crashes. It does not block a local Curve import.
  const lock = new Database(join(dir, 'single-writer.db'), { timeout: 0 });
  lock.exec('BEGIN IMMEDIATE');
  const store = new Store(
    join(dir, 'side.db'),
    demo ? 'demo' : digest(env.ACTUAL_SERVER_URL + '#' + env.ACTUAL_SYNC_ID).toString('hex'),
  );
  const adapter = demo
    ? new Demo(store.db)
    : await (await import('./actual.js')).Actual.connect(dir, env);
  const l = new Ledger(adapter, store, demo);
  await l.refresh();
  const app = Fastify({
    logger: false,
    bodyLimit: 12288,
    exposeHeadRoutes: false,
    requestTimeout: 15000,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: false } },
  });
  let syncing = false;
  const timer = setInterval(async () => {
    if (syncing) return;
    syncing = true;
    try {
      await l.queue(() => l.refresh());
    } catch {
      console.warn('Ledger sync failed; no booking acknowledged.');
    } finally {
      syncing = false;
    }
  }, 60000);
  timer.unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    try {
      await l.close();
    } finally {
      lock.close();
    }
  });
  app.addHook('onRequest', async (req, reply) => {
    reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff');
    if (req.routeOptions.url === '/healthz') return;
    const scope = (req.routeOptions.config as { scope?: Role })?.scope;
    if (
      !scope ||
      !timingSafeEqual(digest(req.headers.authorization || ''), digest('Bearer ' + tokens[scope]))
    )
      throw new Fault(401, 'unauthorised', 'Invalid ledger credentials.');
    if (req.headers['x-ruler-mode'] !== undefined && req.headers['x-ruler-mode'] !== mode)
      throw new Fault(403, 'mode', 'Mode mismatch.');
    if (!l.available && req.method === 'GET')
      throw new Fault(503, 'sync', 'Actual is unavailable. Wait for a successful sync.');
  });
  app.setErrorHandler((e: unknown, req, reply) => {
    if (e instanceof Fault) return reply.status(e.status).send({ error: e.message, code: e.code });
    const err = e as { statusCode?: number };
    if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500)
      return reply
        .status(err.statusCode)
        .send({ error: 'Check the entry and try again.', code: 'invalid' });
    return reply
      .status(503)
      .send({
        error: 'Could not verify the operation. Check sync and retry the same request.',
        code: 'unavailable',
      });
  });
  app.setNotFoundHandler((_req, reply) =>
    reply.status(404).send({ error: 'Not found.', code: 'not_found' }),
  );
  app.get('/healthz', async (_req, reply) => {
    if (!l.available) reply.status(503);
    return { ok: l.available, demo };
  });
  const get = <S extends TSchema>(
    path: string,
    q: S,
    fn: (query: Static<S>, id: string) => unknown,
    scope: Role = 'app',
  ) => {
    app.get(
      '/api/' + path,
      {
        config: { scope },
        schema: { querystring: q, ...(path.includes(':id') ? { params: obj({ id }) } : {}) },
      },
      async (req, reply) => {
        const body = fn(req.query as Static<S>, (req.params as { id: string }).id);
        const tag = '"' + digest(JSON.stringify(body)).toString('base64url') + '"';
        reply.header('etag', tag);
        if (req.headers['if-none-match'] === tag) return reply.status(304).send();
        return body;
      },
    );
  };
  const post = <S extends TSchema>(
    path: string,
    s: S,
    fn: (body: Static<S>, id: string) => unknown,
    scope: Role = 'app',
  ) => {
    app.post(
      '/api/' + path,
      {
        config: { scope },
        schema: {
          body: s,
          querystring: empty,
          ...(path.includes(':id') ? { params: obj({ id }) } : {}),
        },
      },
      async (req) => l.queue(async () => fn(req.body as Static<S>, (req.params as { id: string }).id)),
    );
  };
  get('bootstrap', empty, () => l.view.bootstrap());
  get('overview', periodQuery, (q) => l.view.overview(q.month));
  for (const route of ['transactions', 'search'])
    get(route, txQ, (q) => {
      const limit = Number(q.limit ?? 50);
      insist(limit > 0 && limit <= 200, 'Limit must be 1 to 200.');
      return l.view.transactions({ ...q, limit, offset: Number(q.offset ?? 0) }, route === 'search');
    });
  get('transactions/:id', empty, (_, id) => l.view.getRow(id));
  get('budgets', periodQuery, (q) => ({
    month: q.month ?? l.view.s.today.slice(0, 7),
    categories: l.view.categories(q.month),
  }));
  get('categories/:id', periodQuery, (q, id) => l.view.detail(id, q.month));
  get(
    'reports',
    obj({
      period: T.Optional(T.Union([T.Literal('week'), T.Literal('month'), T.Literal('year')])),
      date: T.Optional(date),
    }),
    (q) => l.view.report(q.period, q.date),
  );
  get(
    'history',
    obj({ end: T.Optional(T.String({ pattern: '^\\d{4}-(0[1-9]|1[0-2])$' })), count: T.Optional(T.String({ pattern: '^\\d{1,2}$' })) }),
    (q) => l.view.history(q.end, q.count === undefined ? 12 : Number(q.count)),
  );
  get('income', periodQuery, (q) => l.view.income(q.month));
  get('bills', periodQuery, (q) => l.view.bills(q.month));
  get('subscriptions', empty, () => l.view.subscriptions());
  get('accounts', empty, () => ({ accounts: l.view.s.accounts }));
  get('inbox', empty, () => ({ items: l.view.inbox }));
  get('recap', periodQuery, (q) => l.view.recap(q.month));
  get('drafts', empty, () => ({ items: store.list('draft').map((j) => ({ ...j.draft, id: j.id })) }));
  post('propose', draftSchema, (d) => l.propose(d));
  post('commit', confirm, (b) => l.commit(b.proposalId, 'app', b.allowDuplicate));
  post('undo', obj({ id }), (b) => l.undo(b.id));
  post('edit', obj({ id, note: T.Optional(note), categoryId: T.Optional(id) }), ({ id, ...change }) =>
    l.edit(id, change),
  );
  post(
    'inbox/:id/confirm',
    obj({
      categoryId: T.Optional(id),
      allowDuplicate: T.Optional(T.Boolean()),
      matchExisting: T.Optional(T.Boolean()),
    }),
    (b, id) => l.commit(id, 'inbox', b.allowDuplicate, b.categoryId, b.matchExisting),
  );
  post('rules', obj({ merchant, categoryId: id }), (b) => l.rule(b.merchant, b.categoryId));
  post(
    'budget',
    obj({ month, categoryId: id, amount: T.Integer({ minimum: 0, maximum: 5000000 }), months: T.Optional(T.Integer({ minimum: 1, maximum: 12 })) }),
    (b) => l.setBudget(b.month, b.categoryId, b.amount, b.months),
  );
  post('drafts', draftSchema, (d) => l.save(d));
  post('drafts/:id/resume', T.Union([empty, draftSchema]), (body, id) =>
    l.resume(id, 'kind' in body ? body : undefined));
  post('capture', draftSchema, (d) => ({ id: l.propose(d, 'applepay').proposalId }));
  post('proposal/propose', draftSchema, (d) => l.propose(d, 'external'), 'proposal');
  get(
    'proposal/summary',
    empty,
    () => {
      const { spent, budget, left, safeToday } = l.view.overview();
      return { spent, budget, left, safeToday };
    },
    'proposal',
  );
  post(
    'confirm',
    confirm,
    async (b) => {
      await l.commit(b.proposalId, 'confirm', b.allowDuplicate);
      return { ok: true };
    },
    'confirm',
  );
  return app;
}
