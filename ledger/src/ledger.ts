import { type Adapter, type Draft, type Source, Fault, fold, gbp, insist, valid } from './domain.js';
import { type Job, Store } from './store.js';
import { View, WEEK } from './view.js';

export class Ledger {
  view!: View;
  private tail: Promise<unknown> = Promise.resolve();
  available = false;
  private pending = 0;
  constructor(
    private adapter: Adapter,
    readonly store: Store,
    private demo: boolean,
  ) {}
  // Every interaction with the one-budget SDK is serialized, including background sync.
  queue<T>(fn: () => Promise<T>): Promise<T> {
    insist(this.pending < 64, 'Ledger is busy, please retry.', 'busy', 503);
    this.pending++;
    const work = this.tail.then(fn).finally(() => {
      this.pending--;
    });
    this.tail = work.catch(() => {});
    return work;
  }
  async refresh() {
    try {
      const s = await this.adapter.load();
      for (const job of this.store.list('writing')) {
        const matches = s.rows.filter((r) => r.ref === job.id);
        if (matches.length !== 1) continue;
        const r = matches[0],
          d = job.draft;
        if (
          r.accountId === d.accountId &&
          r.amount === d.amount &&
          r.kind === d.kind &&
          r.date === d.date &&
          (d.kind === 'transfer' ? d.toAccountId === r.toAccountId :
            d.categoryId === r.categoryId && fold(d.merchant) === fold(r.merchant))
        ) {
          this.store.booked(job, r.id);
        }
      }
      const catalogue = JSON.stringify({
        today: s.today,
        accounts: s.accounts.filter((a) => !a.gift && !a.cash).map(({ id, name }) => ({ id, name })),
        categories: s.categories.filter((c) => !c.income).map(({ id, name }) => ({ id, name })),
      });
      this.store.db.prepare('INSERT OR REPLACE INTO catalogue VALUES(1,?)').run(catalogue);
      this.view = new View(s, this.store, this.demo);
      this.available = true;
    } catch (e) {
      this.available = false;
      throw e;
    }
  }
  private rebuild() {
    this.view = new View(this.view.s, this.store, this.demo);
  }
  validate(d: Draft) {
    const v = this.view;
    insist(valid(d.date) <= v.s.today, 'Choose today or an earlier day.');
    const a = v.account.get(d.accountId);
    insist(a, 'Account unavailable.');
    insist(fold(d.merchant).length > 0 && !/[\u0000-\u001f]/.test(d.merchant), 'Choose a merchant.');
    if (d.kind === 'transfer') {
      insist(
        d.toAccountId && v.account.has(d.toAccountId) && d.toAccountId !== d.accountId && !d.categoryId,
        'Choose two different accounts and no category.',
      );
    } else {
      const c = v.category.get(d.categoryId!);
      insist(!d.toAccountId && c && c.income === (d.kind === 'income'), 'Choose a matching category.');
      insist(!(a.gift && d.kind === 'income'), 'Top up gift cards by transfer.');
    }
    if (a.gift && d.kind !== 'income')
      insist(a.balance >= d.amount, 'Not enough on this gift card.', 'balance', 409);
  }
  private duplicate(d: Draft) {
    return this.view.active.some(
      (r) =>
        r.date === d.date &&
        r.kind === d.kind &&
        r.amount === d.amount &&
        (d.kind === 'transfer'
          ? r.accountId === d.accountId && r.toAccountId === d.toAccountId
          : fold(r.merchant) === fold(d.merchant)),
    );
  }
  private preview(job: Job) {
    const d = job.draft,
      v = this.view,
      a = v.account.get(d.accountId)!;
    const other = d.toAccountId ? v.account.get(d.toAccountId) : undefined;
    const c = v.categories(d.date.slice(0, 7)).find((x) => x.id === d.categoryId);
    const pieces = [
      d.merchant + ' · ' + gbp(d.amount),
      a.name +
        ' ' +
        gbp(a.balance) +
        ' → ' +
        gbp(a.balance + (d.kind === 'income' ? d.amount : -d.amount)),
    ];
    if (other)
      pieces.push(
        other.name + ' ' + gbp(other.balance) + ' → ' + gbp(other.balance + d.amount),
        '£0.00 spending',
      );
    if (c && d.kind === 'expense')
      pieces.push(c.name + ' left ' + gbp(c.left) + ' → ' + gbp(c.left - d.amount));
    return { proposalId: job.id, preview: pieces.join(' · '), duplicate: this.duplicate(d), draft: d };
  }
  propose(d: Draft, source: Source = 'app') {
    this.validate(d);
    const app = source === 'app';
    const j = this.store.create(source, app ? 'proposal' : 'inbox', d);
    if (!app) this.rebuild();
    const result = this.preview(j);
    if (source === 'external')
      return { proposalId: j.id, preview: d.merchant + ' · ' + gbp(d.amount) + ' · ' + d.date };
    return result;
  }
  save(d: Draft) {
    valid(d.date);
    const existing = this.store.list('draft').find((x) => JSON.stringify(x.draft) === JSON.stringify(d));
    const j = existing ?? this.store.create('app', 'draft', d);
    return { id: j.id };
  }
  resume(id: string, edited?: Draft) {
    const d = this.store.get(id);
    insist(d && d.state === 'draft', 'Draft not found.', 'not_found', 404);
    const draft = edited ?? d.draft;
    this.validate(draft);
    const origin = 'draft:' + id;
    const existing = this.store.byOrigin(origin);
    if (existing) {
      const j = this.store.get(existing)!;
      insist(j.state === 'proposal', 'Check the original booking first.', 'sync', 409);
      if (edited) {
        // A confirmation from an older preview must never book the edited amount.
        return this.store.db.transaction(() => {
          this.store.db.prepare("UPDATE jobs SET origin=NULL,state='resumed' WHERE id=?").run(j.id);
          return this.preview(this.store.create('app', 'proposal', draft, null, origin));
        })();
      }
      this.store.db
        .prepare("UPDATE jobs SET created=? WHERE id=? AND state='proposal'")
        .run(Date.now(), j.id);
      return this.preview(j);
    }
    return this.preview(this.store.create('app', 'proposal', draft, null, origin));
  }
  private async write(j: Job, d: Draft) {
    this.store.claim(j, d);
    try {
      await this.adapter.insert(d, j.id, j.source);
      await this.refresh();
    } catch {
      this.available = false;
      throw new Fault(503, 'sync', 'Booking unverified. Retry the same confirmation, not a new entry.');
    }
    const booked = this.store.get(j.id)!;
    insist(
      booked.state === 'booked',
      'Could not match this booking. Check Actual before trying anything else.',
      'ambiguous',
      409,
    );
    return this.view.getRow(booked.rowId!);
  }
  private noUncertainWrites() {
    insist(
      !this.store.list('writing').length,
      'A booking is unresolved. Check Actual before continuing.',
      'ambiguous',
      409,
    );
  }
  async commit(
    id: string,
    by: 'app' | 'confirm' | 'inbox',
    allowDuplicate = false,
    categoryId?: string,
    matchExisting = false,
  ) {
    await this.refresh();
    const j = this.store.get(id);
    insist(
      j &&
        !j.undoOf &&
        (by === 'confirm'
          ? j.source === 'external'
          : by === 'inbox'
            ? ['applepay', 'curve'].includes(j.source)
            : j.source === 'app' && !['draft', 'resumed'].includes(j.state)),
      'No matching proposal.',
      'not_found',
      404,
    );
    if (j.state === 'booked') return { row: this.view.getRow(j.rowId!) };
    if (j.state === 'matched') return { row: this.view.getRow(this.store.matchId(j.id)) };
    if (matchExisting) {
      insist(
        by === 'inbox' && j.state === 'inbox' && !allowDuplicate && !categoryId,
        'Only an unmodified capture may be matched.',
      );
      const d = j.draft;
      const matches = this.view.active.filter(
        (r) =>
          r.accountId === d.accountId &&
          r.kind === d.kind &&
          r.amount === d.amount &&
          r.date === d.date &&
          (d.kind === 'transfer'
            ? r.toAccountId === d.toAccountId
            : fold(r.merchant) === fold(d.merchant)),
      );
      insist(
        matches.length === 1,
        'No single exact match. Compare date, account, merchant and amount in Activity.',
        'match',
        409,
      );
      this.store.match(j.id, matches[0].id);
      this.rebuild();
      return { row: matches[0] };
    }
    this.noUncertainWrites();
    insist(
      j.state === (by === 'app' ? 'proposal' : 'inbox'),
      'This proposal is not pending.',
      'state',
      409,
    );
    if (by === 'app')
      insist(
        Date.now() - j.created <= 15 * 60 * 1000,
        'Preview expired. Please preview again.',
        'expired',
        409,
      );
    const d = { ...j.draft, ...(categoryId ? { categoryId } : {}) };
    this.validate(d);
    if (!this.demo && d.kind === 'expense') {
      const rules = this.view.s.rules,
        key = fold(d.merchant);
      insist(
        !Object.hasOwn(rules, key) || rules[key] === d.categoryId,
        'An existing Actual merchant rule would change the category. Preview with its category or check the rule in Actual.',
        'rule_conflict',
        409,
      );
    }
    insist(
      allowDuplicate || !this.duplicate(d),
      'Possible duplicate. Check the matching entry before confirming.',
      'duplicate',
      409,
    );
    return { row: await this.write(j, d) };
  }
  async undo(id: string) {
    await this.refresh();
    this.noUncertainWrites();
    const j = this.view.booked.get(id),
      r = this.view.byId.get(id);
    insist(j && r && !j.undoOf, 'Only Ruler bookings can be undone.', 'not_owned', 403);
    if (this.view.reversed.has(id)) return { row: this.view.getRow(id) };
    insist(!this.view.hasReversal.has(id), 'The reversal changed in Actual.', 'changed', 409);
    insist(
      Date.now() - j.booked! <= WEEK && !r.locked && !r.split,
      'Undo is limited to unreconciled Ruler entries in the last seven days.',
      'expired',
      409,
    );
    insist(
      r.kind === j.draft.kind &&
        r.accountId === j.draft.accountId &&
        r.amount === j.draft.amount &&
        r.toAccountId === j.draft.toAccountId &&
        r.date === j.draft.date,
      'This booking was changed in Actual.',
      'changed',
      409,
    );
    const d: Draft = {
      kind: r.kind,
      accountId: r.accountId,
      categoryId: r.categoryId,
      merchant: r.merchant,
      date: r.date,
      amount: -r.amount,
      note: 'Reversal of ' + id,
      curve: r.curve,
    };
    if (r.kind === 'transfer') {
      d.accountId = r.toAccountId!;
      d.toAccountId = r.accountId;
      d.amount = r.amount;
      delete d.categoryId;
    }
    this.validate(d);
    if (!this.demo && d.kind === 'expense') {
      const rules = this.view.s.rules,
        key = fold(d.merchant);
      insist(
        !Object.hasOwn(rules, key) || rules[key] === d.categoryId,
        'An Actual rule conflicts with the reversal category. Review it in Actual.',
        'rule_conflict',
        409,
      );
    }
    const job = this.store.create('app', 'proposal', d, id);
    // Upon reconciliation reversal rows are intentionally hidden, not removed.
    this.store.claim(job, d);
    try {
      await this.adapter.insert(d, job.id, 'app');
      await this.refresh();
    } catch {
      this.available = false;
      throw new Fault(503, 'sync', 'Reversal unverified. Retry Undo on the same entry.');
    }
    insist(this.view.reversed.has(id), 'Could not verify reversal. Check Actual.', 'ambiguous', 409);
    return { row: this.view.getRow(id) };
  }
  async edit(id: string, change: { note?: string; categoryId?: string }) {
    await this.refresh();
    this.noUncertainWrites();
    const r = this.view.byId.get(id);
    insist(
      r && !r.locked && !r.split && !this.view.reversed.has(id) && !this.view.booked.get(id)?.undoOf,
      'This entry cannot be edited here.',
      'locked',
      409,
    );
    insist(change.note !== undefined || change.categoryId, 'Specify a note or category.');
    if (change.categoryId)
      insist(
        r.kind !== 'transfer' &&
          this.view.category.get(change.categoryId)?.income === (r.kind === 'income'),
        'Category mismatch.',
      );
    await this.adapter.edit(r, change);
    await this.refresh();
    this.store.audit('edit', id);
    return { row: this.view.getRow(id) };
  }
  async rule(merchant: string, categoryId: string) {
    await this.refresh();
    this.noUncertainWrites();
    const c = this.view.category.get(categoryId);
    insist(c && !c.income, 'Choose an expense category.');
    const existing = Object.hasOwn(this.view.s.rules, fold(merchant))
      ? this.view.s.rules[fold(merchant)]
      : undefined;
    if (existing) {
      insist(existing === categoryId, 'Another rule already exists.', 'conflict', 409);
      return { ok: true };
    }
    await this.adapter.rule(merchant, categoryId);
    await this.refresh();
    this.store.audit('rule', categoryId);
    return { ok: true };
  }
  async setBudget(month: string, categoryId: string, amount: number, count = 1) {
    await this.refresh();
    this.noUncertainWrites();
    const c = this.view.category.get(categoryId);
    insist(c && !c.income, 'Choose an expense category.');
    const shift = (m: string, n: number) => {
      const d = new Date(m + '-01T12:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + n);
      return d.toISOString().slice(0, 7);
    };
    const now = this.view.s.today.slice(0, 7);
    const months = Array.from({ length: count }, (_, i) => shift(month, i));
    insist(month >= now && months[count - 1] <= shift(now, 24), 'Budgets can be set for this month and the next two years.');
    const verified: string[] = [];
    let previous = 0;
    try {
      for (const m of months) {
        const prior = await this.adapter.setBudget(m, categoryId, amount);
        if (m === month) previous = prior;
        this.store.audit('budget', categoryId + ':' + m);
        verified.push(m);
      }
    } catch {
      await this.refresh().catch(() => {});
      throw new Fault(409, 'budget_partial',
        'Verified months: ' + (verified.join(', ') || 'none') +
        '. Check ' + months[verified.length] + ' in Actual. Later months were not attempted.');
    }
    try {
      await this.refresh();
    } catch {
      throw new Fault(409, 'budget_refresh', 'Verified months: ' + verified.join(', ') +
        '. Refresh failed. Check Actual before retrying.');
    }
    return { ok: true, month, months: count, amount, previous };
  }
  async close() {
    await this.tail;
    try {
      await this.adapter.close();
    } finally {
      this.store.close();
    }
  }
}
