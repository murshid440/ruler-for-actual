import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { insist, type Draft, type Source } from './domain.js';
export type State = 'draft' | 'inbox' | 'proposal' | 'writing' | 'booked' | 'resumed' | 'matched';
export type Job = {
  id: string;
  source: Source;
  state: State;
  draft: Draft;
  created: number;
  booked: number | null;
  rowId: string | null;
  undoOf: string | null;
  origin: string | null;
};
type Stored = Omit<Job, 'draft'> & { draft: string };
const expand = (j: Stored): Job => ({ ...j, draft: JSON.parse(j.draft) });

export class Store {
  db: Database.Database;
  constructor(file: string, identity: string) {
    this.db = new Database(file, { timeout: 5000 });
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = FULL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK (id=1), identity TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, source TEXT NOT NULL, state TEXT NOT NULL, draft TEXT NOT NULL,
        created INTEGER NOT NULL, booked INTEGER, rowId TEXT UNIQUE, undoOf TEXT UNIQUE, origin TEXT UNIQUE
      );
      CREATE INDEX IF NOT EXISTS by_state ON jobs(state,created);
      CREATE TABLE IF NOT EXISTS matches (job TEXT PRIMARY KEY REFERENCES jobs(id), existing TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS by_existing ON matches(existing);
      -- Enforce new links even on databases containing historic duplicate matches.
      CREATE TRIGGER IF NOT EXISTS single_capture BEFORE INSERT ON matches
        WHEN EXISTS (SELECT 1 FROM matches WHERE existing=NEW.existing)
        BEGIN SELECT RAISE(IGNORE); END;
      CREATE TABLE IF NOT EXISTS catalogue (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS audit (at INTEGER NOT NULL,event TEXT NOT NULL,ref TEXT NOT NULL);
    `);
    this.db.prepare('INSERT OR IGNORE INTO meta VALUES (1,?)').run(identity);
    insist(
      this.db.prepare('SELECT identity FROM meta').pluck().get() === identity,
      'Use a separate data directory for each budget and mode.',
    );
    if (identity === 'demo' && !this.db.prepare('SELECT id FROM jobs LIMIT 1').get()) {
      for (const [i, [merchant, categoryId, amount, source]] of (
        [
          ['Fern', 'groceries', 2075, 'applepay'],
          ['Dashmeal', 'takeaway', 2400, 'applepay'],
          ['Bean Cup', 'office-food', 725, 'curve'],
          ['Maple', 'shopping', 1500, 'applepay'],
        ] as const
      ).entries())
        this.create(source, 'inbox', {
          merchant,
          accountId: 'credit',
          kind: 'expense',
          categoryId,
          amount,
          date: i === 3 ? '2026-12-13' : '2026-12-14',
          curve: source === 'curve',
        });
    }
  }
  audit(event: string, ref: string) {
    this.db.prepare('INSERT INTO audit VALUES(?,?,?)').run(Date.now(), event, ref);
  }
  create(
    source: Source,
    state: State,
    draft: Draft,
    undoOf: string | null = null,
    origin: string | null = null,
  ) {
    const id = randomUUID();
    this.db.transaction(() => {
      this.db
        .prepare('INSERT INTO jobs (id,source,state,draft,created,undoOf,origin) VALUES(?,?,?,?,?,?,?)')
        .run(id, source, state, JSON.stringify(draft), Date.now(), undoOf, origin);
      this.audit(state, id);
    })();
    return this.get(id)!;
  }
  get(id: string) {
    const item = this.db.prepare('SELECT * FROM jobs WHERE id=?').get(id) as Stored | undefined;
    return item ? expand(item) : undefined;
  }
  byOrigin(key: string) {
    return this.db.prepare('SELECT id FROM jobs WHERE origin=?').pluck().get(key) as string | undefined;
  }
  list(state: State) {
    return (
      this.db.prepare('SELECT * FROM jobs WHERE state=? ORDER BY created DESC').all(state) as Stored[]
    ).map(expand);
  }
  claim(j: Job, d: Draft) {
    this.db.transaction(() => {
      const r = this.db
        .prepare("UPDATE jobs SET state='writing',draft=? WHERE id=? AND state=?")
        .run(JSON.stringify(d), j.id, j.state);
      insist(r.changes === 1, 'Proposal already in progress.', 'busy', 409);
      this.audit('writing', j.id);
    })();
  }
  booked(j: Job, rowId: string) {
    this.db.transaction(() => {
      this.db
        .prepare("UPDATE jobs SET state='booked',rowId=?,booked=? WHERE id=?")
        .run(rowId, Date.now(), j.id);
      if (j.origin?.startsWith('draft:'))
        this.db
          .prepare("UPDATE jobs SET state='resumed' WHERE id=? AND state='draft'")
          .run(j.origin.slice(6));
      this.audit('booked', j.id);
    })();
  }
  match(id: string, existing: string) {
    this.db.transaction(() => {
      const r = this.db.prepare("UPDATE jobs SET state='matched' WHERE id=? AND state='inbox'").run(id);
      insist(r.changes === 1, 'Review item has already changed.', 'busy', 409);
      const link = this.db.prepare('INSERT INTO matches VALUES(?,?)').run(id, existing);
      insist(link.changes === 1, 'This transaction already matches another capture.', 'match', 409);
      this.audit('matched', id);
    })();
  }
  matchId(id: string) {
    return this.db.prepare('SELECT existing FROM matches WHERE job=?').pluck().get(id) as string;
  }
  close() {
    this.db.close();
  }
}
