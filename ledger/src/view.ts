import {
  byMonth,
  day,
  fold,
  last,
  offset,
  shifted,
  sum,
  valid,
  type Draft,
  type Raw,
  type Row,
  type Snapshot,
  type Source,
  insist,
} from './domain.js';
import { type Job, type Store } from './store.js';
export const WEEK = 7 * 86400 * 1000;
type Filters = {
  month?: string;
  q?: string;
  accountId?: string;
  categoryId?: string;
  kind?: string;
  offset?: number;
  limit?: number;
  from?: string;
  to?: string;
};
const within = (r: Row, from: string, to: string) => r.date >= from && r.date <= to;
const group = (rows: Row[], key: (r: Row) => string) => {
  const entries = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    entries.set(k, (entries.get(k) ?? 0) + r.amount);
  }
  return [...entries].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
};
const todayMonth = (s: Snapshot) => s.today.slice(0, 7);
const start = (m: string) => m + '-01';
export class View {
  all: Row[] = [];
  active: Row[] = [];
  inbox: Row[] = [];
  everyday: Row[] = [];
  byId = new Map<string, Raw>();
  booked = new Map<string, Job>();
  hasReversal = new Set<string>();
  reversed = new Set<string>();
  category: Map<string, Snapshot['categories'][number]>;
  account: Map<string, Snapshot['accounts'][number]>;
  constructor(
    public s: Snapshot,
    private store: Store,
    public demo: boolean,
  ) {
    this.category = new Map(s.categories.map((c) => [c.id, c]));
    this.account = new Map(s.accounts.map((a) => [a.id, a]));
    this.byId = new Map(s.rows.map((r) => [r.id, r]));
    const reversedIds = new Set<string>();
    for (const j of store.list('booked')) {
      this.booked.set(j.rowId!, j);
      if (!j.undoOf) continue;
      this.hasReversal.add(j.undoOf);
      const original = this.byId.get(j.undoOf), reversal = this.byId.get(j.rowId!);
      if (original && reversal && original.kind === reversal.kind && original.date === reversal.date &&
          (original.kind === 'transfer'
            ? original.accountId === reversal.toAccountId && original.toAccountId === reversal.accountId &&
              original.amount === reversal.amount
            : original.accountId === reversal.accountId && original.categoryId === reversal.categoryId &&
              original.amount === -reversal.amount)) {
        this.reversed.add(j.undoOf);
        reversedIds.add(j.rowId!);
      }
    }
    this.inbox = store.list('inbox').map((j) => this.row(j.draft, j.id, j.source, true));
    this.all = [
      ...this.inbox,
      ...s.rows
        .filter((r) => !reversedIds.has(r.id))
        .reverse()
        .map((r) =>
          this.row(r, r.id, this.booked.get(r.id)?.source ?? (demo ? 'demo' : 'actual'), false),
        ),
    ].sort((a, b) => b.date.localeCompare(a.date));
    this.active = this.all.filter((r) => !r.pending && !r.undone);
    this.everyday = this.active.filter(
      (r) => r.kind === 'expense' && !this.category.get(r.categoryId!)?.fixed,
    );
  }
  row(d: Draft, id: string, source: Source, pending: boolean): Row {
    const j = this.booked.get(id),
      undone = this.reversed.has(id),
      r = this.byId.get(id);
    const canUndo =
      !!j &&
      !pending &&
      !j.undoOf &&
      !this.hasReversal.has(id) &&
      !r?.locked &&
      !r?.split &&
      Date.now() - j.booked! <= WEEK;
    return {
      id,
      kind: d.kind,
      merchant: d.merchant,
      date: d.date,
      amount: d.amount,
      categoryId: d.categoryId ?? '',
      category:
        this.category.get(d.categoryId!)?.name ?? (d.kind === 'transfer' ? 'Transfer' : 'Uncategorised'),
      accountId: d.accountId,
      account: this.account.get(d.accountId)?.name ?? 'Closed account',
      ...(d.toAccountId
        ? {
            toAccountId: d.toAccountId,
            toAccount: this.account.get(d.toAccountId)?.name ?? 'Closed account',
          }
        : {}),
      note: d.note ?? '',
      curve: !!d.curve,
      source,
      pending,
      undone,
      canUndo,
    };
  }
  getRow(id: string) {
    const row = this.all.find((r) => r.id === id);
    insist(row, 'Transaction not found.', 'not_found', 404);
    return row;
  }
  categories(m = todayMonth(this.s)) {
    const current = todayMonth(this.s),
      end = m === current ? this.s.today : last(m),
      fraction = Number(end.slice(8)) / Number(last(m).slice(8));
    const totals = new Map(
      group(
        this.active.filter((r) => r.date.startsWith(m) && r.kind !== 'transfer'),
        (r) => r.categoryId!,
      ).map((r) => [r.name, r.amount]),
    );
    return this.s.categories.map((c) => {
      const budget = this.s.budgets[m]?.[c.id] ?? 0,
        spent = totals.get(c.id) ?? 0;
      return {
        ...c,
        budget,
        spent,
        left: budget - spent,
        pace: c.fixed || c.income ? 0 : spent - Math.round(budget * fraction),
      };
    });
  }
  bootstrap() {
    const merchants = new Map<
      string,
      { name: string; categoryId: string; accountId: string; count: number }
    >();
    for (const r of this.active.filter((r) => r.kind === 'expense' && r.categoryId && r.amount > 0)) {
      const key = fold(r.merchant),
        entry = merchants.get(key) ?? {
          name: r.merchant,
          categoryId: Object.hasOwn(this.s.rules, key) ? this.s.rules[key] : r.categoryId!,
          accountId: r.accountId,
          count: 0,
        };
      entry.count++;
      merchants.set(key, entry);
    }
    return {
      today: this.s.today,
      demo: this.demo,
      accounts: this.s.accounts,
      categories: this.categories(),
      inboxCount: this.inbox.length,
      merchants: [...merchants.values()].sort((a, b) => b.count - a.count).slice(0, 100),
    };
  }
  bills(m = todayMonth(this.s)) {
    const paidRows = this.active.filter(
      (r) => r.date.startsWith(m) && r.kind === 'expense' && this.category.get(r.categoryId!)?.fixed,
    );
    const seen = new Set<string>();
    const schedules = this.s.schedules.filter(
      (x) =>
        !x.income && x.date.startsWith(m) && (!x.categoryId || this.category.get(x.categoryId)?.fixed),
    );
    // Recurring schedules may have multiple occurrences with the same id.
    const linked = schedules.map((x) => {
      const row = paidRows.find((r) => !seen.has(r.id) && this.byId.get(r.id)?.scheduled === x.id);
      if (row) seen.add(row.id);
      return row;
    });
    const items = schedules.map((x, i) => {
      const match = linked[i] ?? paidRows.find(
        (r) =>
          !seen.has(r.id) &&
          fold(r.merchant) === fold(x.name) &&
          (!x.account || x.account === r.account),
      );
      if (match) seen.add(match.id);
      const diff = (match?.amount ?? 0) - x.amount;
      const status = match ? (diff >= 100 ? 'Over' : diff <= -100 ? 'Due' : 'Paid') : 'Due';
      return { ...x, status, paid: match?.amount ?? 0, owed: status === 'Due' ? -diff : 0 };
    });
    for (const r of paidRows.filter((r) => !seen.has(r.id)))
      items.push({
        id: r.id,
        name: r.merchant,
        account: r.account,
        categoryId: r.categoryId!,
        amount: r.amount,
        date: r.date,
        monthly: 0,
        yearly: 0,
        note: r.note,
        status: 'Paid',
        paid: r.amount,
        owed: 0,
        subscription: false,
      });
    return {
      paid: sum(paidRows, (r) => r.amount),
      due: sum(items, (i) => i.owed),
      items: items.sort((a, b) => a.date.localeCompare(b.date)),
    };
  }
  subscriptions() {
    const current = todayMonth(this.s);
    const scheduleItems = this.bills().items.filter((x) => x.recurring || x.subscription);
    // Repeated payments may produce many dates. Show just the closest unpaid
    // occurrence of each schedule. Never add a heuristic on top of a schedule.
    const upcoming = this.s.schedules
      .filter(
        (x) =>
          x.recurring &&
          !x.income &&
          x.date > this.s.today &&
          (!x.categoryId || this.category.get(x.categoryId)?.fixed),
      )
      .map((x) => ({ ...x, status: 'Due', paid: 0, owed: x.amount }));
    const items: typeof scheduleItems = [];
    for (const x of [...scheduleItems, ...upcoming].sort(
      (a, b) => Number(a.status !== 'Due') - Number(b.status !== 'Due') || a.date.localeCompare(b.date),
    )) {
      if (!items.some((item) => item.id === x.id)) items.push(x);
    }
    const recent = new Map<string, Row[]>();
    const earliest = byMonth(current, -3) + '-01';
    for (const r of this.active) {
      if (
        r.kind !== 'expense' ||
        r.amount <= 0 ||
        r.date < earliest ||
        !this.category.get(r.categoryId!)?.fixed
      )
        continue;
      const key = fold(r.merchant) + '|' + r.accountId;
      const rows = recent.get(key) ?? [];
      rows.push(r);
      recent.set(key, rows);
    }
    for (const rows of recent.values()) {
      const [a, b, c] = rows;
      if (!c || items.some((i) => fold(i.name) === fold(a.merchant))) continue;
      const similar = (first: Row, second: Row) =>
        first.amount === second.amount &&
        first.categoryId === second.categoryId &&
        Math.abs(+day(first.date) - +day(shifted(second.date, 1))) <= 3 * 86400000;
      if (!similar(a, b) || !similar(b, c) || a.date.slice(0, 7) < byMonth(current, -1)) continue;
      items.push({
        id: a.id,
        name: a.merchant,
        amount: a.amount,
        categoryId: a.categoryId!,
        account: a.account,
        monthly: a.amount,
        yearly: a.amount * 12,
        date: shifted(a.date, 1),
        paid: 0,
        owed: a.amount,
        status: 'Due',
        subscription: true,
        recurring: true,
        note: 'Estimated from three consecutive monthly payments. Not included as a scheduled bill.',
      });
    }
    return {
      items: items.sort((a, b) => a.date.localeCompare(b.date)),
      monthly: sum(items, (x) => x.monthly),
      yearly: sum(items, (x) => x.yearly),
    };
  }
  overview(m = todayMonth(this.s)) {
    const categories = this.categories(m),
      everyday = categories.filter((c) => !c.income && !c.fixed),
      bills = this.bills(m);
    const end = m === todayMonth(this.s) ? this.s.today : last(m),
      n = Number(end.slice(8)),
      days = Number(last(m).slice(8));
    const budget = sum(everyday, (c) => c.budget),
      spent = sum(
        this.everyday.filter((r) => r.date.startsWith(m)),
        (r) => r.amount,
      );
    const reserved = sum(
      this.inbox.filter(
        (r) => r.kind === 'expense' && r.date.startsWith(m) && !this.category.get(r.categoryId!)?.fixed,
      ),
      (r) => r.amount,
    );
    const left = budget - spent - reserved,
      daysLeft = m < todayMonth(this.s) ? 0 : days - n + 1;
    const income = sum(
      this.active.filter((r) => r.kind === 'income' && r.date.startsWith(m)),
      (r) => r.amount,
    );
    const saved =
      income - bills.paid - (daysLeft ? bills.due + Math.max(budget, spent + reserved) : spent);
    const prior = byMonth(m, -1),
      priorStart = start(prior),
      priorEnd = m === todayMonth(this.s) ? shifted(end, -1) : last(prior);
    const previous = sum(
      this.everyday.filter((r) => within(r, priorStart, priorEnd)),
      (r) => r.amount,
    );
    const streaks = { noTakeaway: 0, underSafe: 0 };
    let noTakeaway = true,
      underSafe = true;
    const byDay = new Map(group(this.everyday, (r) => r.date).map((r) => [r.name, r.amount]));
    const takeaways = new Set(
      this.everyday
        .filter((r) => /take.?away|take.?out/i.test(r.category) && r.amount > 0)
        .map((r) => r.date),
    );
    const firstKnown = this.everyday.at(-1)?.date;
    let covered = 0;
    for (
      let d = end;
      firstKnown && d >= firstKnown && (noTakeaway || underSafe) && covered < 3660;
      d = offset(d, -1), covered++
    ) {
      if (takeaways.has(d)) noTakeaway = false;
      if (noTakeaway) streaks.noTakeaway++;
      const dm = d.slice(0, 7),
        limit = sum(
          this.s.categories.filter((c) => !c.income && !c.fixed),
          (c) => this.s.budgets[dm]?.[c.id] ?? 0,
        );
      if (!limit || (byDay.get(d) ?? 0) > Math.floor(limit / Number(last(dm).slice(8))))
        underSafe = false;
      if (underSafe) streaks.underSafe++;
    }
    return {
      month: m,
      spent,
      budget,
      left,
      reserved,
      safeToday: daysLeft ? Math.max(0, Math.floor(left / daysLeft)) : 0,
      daysLeft,
      pace: spent - Math.round((budget * n) / days),
      income,
      billsPaid: bills.paid,
      billsDue: bills.due,
      saved,
      goal: Math.round((income * this.s.goalPercent) / 100),
      previous,
      streaks,
      categories,
      accounts: this.s.accounts,
      inboxCount: this.inbox.length,
      recapMonth: byMonth(m, -1),
    };
  }
  income(m = todayMonth(this.s)) {
    const { income, saved, goal } = this.overview(m);
    const rows = this.active.filter((r) => r.date.startsWith(m) && r.kind === 'income');
    const nextPayday =
      this.s.schedules
        .filter((s) => s.income && s.date >= this.s.today)
        .map((s) => s.date)
        .sort()[0] ?? null;
    return { income, saved, goal, rows, nextPayday };
  }
  transactions(query: Filters, search = false) {
    const { accountId, categoryId, kind, q = '', offset = 0, limit = 50 } = query;
    const m = query.month ?? (search ? todayMonth(this.s) : undefined);
    const from = query.from ? valid(query.from) : m ? start(m) : '0001-01-01';
    const to = query.to
      ? valid(query.to)
      : m
        ? m === todayMonth(this.s)
          ? this.s.today
          : last(m)
        : this.s.today;
    insist(from <= to, 'Invalid date range.');
    const terms = fold(q).split(' ').filter(Boolean);
    const matching = this.all.filter(
      (r) =>
        (!kind || (kind === 'pending' ? r.pending : r.kind === kind)) &&
        (!accountId || r.accountId === accountId || r.toAccountId === accountId) &&
        (!categoryId || r.categoryId === categoryId) &&
        terms.every((t) =>
          fold([r.merchant, r.note, r.account, r.toAccount, r.category].join(' ')).includes(t),
        ),
    );
    const current = matching.filter((r) => within(r, from, to));
    const total = (xs: Row[]) =>
      sum(
        xs.filter(
          (r) => !r.pending && !r.undone && r.kind === (kind === 'income' ? 'income' : 'expense'),
        ),
        (r) => r.amount,
      );
    const priorStart = m ? shifted(from, -1) : '',
      priorEnd = m
        ? m === todayMonth(this.s) || query.to
          ? shifted(to, -1)
          : last(byMonth(m, -1))
        : '';
    const previous = m ? total(matching.filter((r) => within(r, priorStart, priorEnd))) : 0;
    return {
      rows: current.slice(offset, offset + limit),
      total: total(current),
      count: current.length,
      previous,
      offset,
      limit,
    };
  }
  detail(id: string, m = todayMonth(this.s)) {
    const category = this.categories(m).find((x) => x.id === id);
    insist(category, 'Category not found.', 'not_found', 404);
    const matches = this.active.filter((r) => r.categoryId === id),
      rows = matches.filter((r) => r.date.startsWith(m));
    const history = Array.from({ length: 6 }, (_, i) => byMonth(m, i - 5)).map((month) => ({
      month,
      amount: sum(
        matches.filter((r) => r.date.startsWith(month)),
        (r) => r.amount,
      ),
    }));
    return {
      category,
      merchants: group(rows, (r) => r.merchant),
      methods: group(rows, (r) => (r.curve ? 'Curve · ' + r.account : r.account)),
      rows: rows.slice(0, 200),
      history,
    };
  }
  /** Money in and out per calendar month, oldest first. Out includes bills; transfers are not counted. */
  history(end?: string, count = 12) {
    const lastMonth = end ?? todayMonth(this.s);
    insist(/^\d{4}-(0[1-9]|1[0-2])$/.test(lastMonth), 'Invalid month.');
    insist(lastMonth <= todayMonth(this.s), 'This month has not begun.');
    insist(lastMonth >= '2000-01', 'Too far back.');
    insist(Number.isInteger(count) && count >= 1 && count <= 24, 'Ask for 1 to 24 months.');
    const months = Array.from({ length: count }, (_, i) => byMonth(start(lastMonth), i - count + 1).slice(0, 7));
    return {
      end: lastMonth,
      months: months.map((m) => {
        const rows = this.active.filter((r) => r.date.startsWith(m) && r.date <= this.s.today);
        const spend = rows.filter((r) => r.kind === 'expense').reduce((n, r) => n + r.amount, 0);
        const everyday = rows
          .filter((r) => r.kind === 'expense' && !this.category.get(r.categoryId!)?.fixed)
          .reduce((n, r) => n + r.amount, 0);
        const income = rows.filter((r) => r.kind === 'income').reduce((n, r) => n + r.amount, 0);
        return { month: m, income, spend, everyday };
      }),
    };
  }
  report(period = 'month', date?: string) {
    const current = this.s.today;
    let focus = date ? valid(date) : current;
    insist(focus <= current, 'This period has not begun.');
    const dow = (day(focus).getUTCDay() + 6) % 7;
    if (period === 'week' && !date && dow < 2) focus = offset(focus, -7);
    const first =
      period === 'week'
        ? offset(focus, -dow)
        : period === 'month'
          ? start(focus.slice(0, 7))
          : focus.slice(0, 4) + '-01-01';
    const fullEnd =
      period === 'week'
        ? offset(first, 6)
        : period === 'month'
          ? last(focus.slice(0, 7))
          : focus.slice(0, 4) + '-12-31';
    const end = current < fullEnd ? current : fullEnd;
    const transform = (d: string, priorYear: boolean) =>
      period === 'week'
        ? offset(d, priorYear ? -364 : -7)
        : shifted(d, period === 'month' && !priorYear ? -1 : -12);
    const previousStart = transform(first, false),
      lastYearStart = transform(first, true);
    const comparisonEnd = (y: boolean) =>
      end === fullEnd && period === 'month' ? last(transform(first, y).slice(0, 7)) : transform(end, y);
    const previousEnd = comparisonEnd(false),
      lastYearEnd = comparisonEnd(true);
    const slice = (a: string, b: string) => this.everyday.filter((r) => within(r, a, b));
    const now = slice(first, end),
      prev = slice(previousStart, previousEnd),
      prevYear = slice(lastYearStart, lastYearEnd);
    const total = (xs: Row[]) => sum(xs, (r) => r.amount);
    const earned = this.active.filter((r) => r.kind === 'income');
    const gain = (a: string, b: string) => earned.filter((r) => within(r, a, b));
    const inNow = gain(first, end),
      inPrev = gain(previousStart, previousEnd),
      inYear = gain(lastYearStart, lastYearEnd);
    const categories = this.categories(focus.slice(0, 7))
      .filter((c) => !c.fixed && !c.income)
      .map((c) => {
        const spent = total(now.filter((r) => r.categoryId === c.id)),
          previous = total(prev.filter((r) => r.categoryId === c.id));
        return { ...c, spent, previous, left: c.budget - spent };
      })
      .sort((a, b) => b.spent - a.spent);
    const movers = categories
      .map((c) => ({
        id: c.id,
        name: c.name,
        amount: c.spent,
        previous: c.previous,
        delta: c.spent - c.previous,
      }))
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const bucket = (xs: Row[], origin: string) => {
      const map = new Map<number, number>();
      for (const r of xs) {
        const i =
          period === 'year' ? Number(r.date.slice(5, 7)) - 1 : (+day(r.date) - +day(origin)) / 86400000;
        map.set(i, (map.get(i) ?? 0) + r.amount);
      }
      return map;
    };
    const actual = bucket(now, first),
      before = bucket(prev, previousStart),
      year = bucket(prevYear, lastYearStart),
      earnedNow = bucket(inNow, first),
      earnedBefore = bucket(inPrev, previousStart),
      earnedYear = bucket(inYear, lastYearStart);
    const count =
      period === 'year'
        ? Number(end.slice(5, 7))
        : 1 +
          Math.max(
            ...[
              [first, end],
              [previousStart, previousEnd],
              [lastYearStart, lastYearEnd],
            ].map(([a, b]) => (+day(b) - +day(a)) / 86400000),
          );
    const series = Array.from({ length: count }, (_, i) => ({
      date: period === 'year' ? start(byMonth(first, i)) : offset(first, i),
      amount: actual.get(i) ?? 0,
      previous: before.get(i) ?? 0,
      lastYear: year.get(i) ?? 0,
      income: earnedNow.get(i) ?? 0,
      incomePrevious: earnedBefore.get(i) ?? 0,
      incomeLastYear: earnedYear.get(i) ?? 0,
    }));
    return {
      start: first,
      end,
      previousStart,
      previousEnd,
      lastYearStart,
      lastYearEnd,
      reserved: total(this.inbox.filter(r => within(r, first, end) &&
        r.kind === 'expense' && !this.category.get(r.categoryId!)?.fixed)),
      total: total(now),
      previous: total(prev),
      lastYear: total(prevYear),
      income: total(inNow),
      incomePrevious: total(inPrev),
      incomeLastYear: total(inYear),
      series,
      movers,
      categories,
    };
  }
  recap(m = byMonth(this.s.today, -1)) {
    const { spent, income, saved, billsPaid } = this.overview(m);
    return {
      month: m,
      spent,
      income,
      saved,
      billsPaid,
      savingsRate: income ? Math.round((saved * 100) / income) : 0,
      merchants: group(
        this.everyday.filter((r) => r.date.startsWith(m)),
        (r) => r.merchant,
      ).slice(0, 10),
      movers: this.report('month', start(m)).movers,
    };
  }
}
