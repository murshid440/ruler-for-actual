// Only build-demo.mjs resolves ./api and ./offline here. All amounts are pence.
import type { Draft, Row, Report, Overview, Category } from './types';
import { shift, money } from './format';
import type { Pot, View } from './pots';
import { weekStart } from './ruler';

export class ApiError extends Error {
  status = 404;
}
export const errorText = (e: unknown) => String(e);
export const authStatus = async () => ({ authenticated: true, registered: true, demo: true, csrf: '' });
export const localCount = async () => 0;
export const uploadDrafts = async () => {};
export const authenticate = uploadDrafts;
export const logout = uploadDrafts;
export const hold = uploadDrafts;
export const peek = () => undefined;

const today = '2026-11-18';
const month = today.slice(0, 7);
const accounts = [
  { id: 'daily', name: 'Everyday', balance: 218450, cash: false, gift: false },
  { id: 'cash', name: 'Pocket cash', balance: 6250, cash: true, gift: false },
  { id: 'gift', name: 'Fern Market', balance: 3800, cash: false, gift: true },
];
function pot(name: string, target: number, amounts: number[], place: string, deadline: string | null): Pot {
  const saved = amounts.reduce((n, amount) => n + amount, 0);
  const months = amounts.map((amount, i) => ({ month: shift(month, 'month', i + 1 - amounts.length), amount }));
  return {
    id: name, name, target, deadline, saved, held: [{ place, amount: saved }],
    protected: false, percent: Math.round(100 * saved / target), status: deadline ? 'behind' : 'saving',
    added_this_month: amounts.at(-1)!, needed_monthly: deadline ? 15000 : null,
    still_needed_this_month: deadline ? 5000 : null, expected_by: deadline ? '2027-05' : null, months,
    recent: months.map(({ month, amount }) => ({
      id: name + month, date: month + '-05', amount, opening: false, note: null,
    })),
  };
}
const pots = [
  pot('Island trip', 120000, [12000, 8000, 10000, 11000, 9000, 10000], 'Everyday', '2027-03-31'),
  pot('Rainy day', 160000, [15000, 12000, 14000, 20000, 15000, 20000], 'Everyday', null),
  pot('Camera', 15000, [500, 1000, 500, 500, 1500, 1000], 'Pocket cash', null),
];
function samplePots(): View {
  return {
    today, pots, total_saved: pots.reduce((n, p) => n + p.saved, 0),
    places: accounts.filter(a => !a.gift).map(({ name, balance }) => {
      const in_pots = pots.filter(p => p.held[0].place === name).reduce((n, p) => n + p.saved, 0);
      return { place: name, in_actual: false, balance, in_pots, unallocated: balance - in_pots };
    }),
    suggestions: [{ kind: 'pace', pot: 'Island trip', amount: 5000,
      text: 'Save another £50 each month to reach your Island trip goal by March.' }],
  };
}

const plan: [string, string, number, string][] = [
  ['food', 'Groceries', 32000, 'Fern Market'],
  ['rail', 'Transport', 14000, 'Skyline Rail'],
  ['table', 'Dining', 15000, 'Copper Spoon'],
  ['cup', 'Coffee', 4500, 'Dawn Roast'],
  ['shop', 'Shopping', 8500, 'Cedar Goods'],
  ['rent', 'Rent', 95000, 'Maple Court'],
  ['pay', 'Salary', 0, 'Sunbird Studio'],
];
const merchants = plan.map(([categoryId, , , name]) => ({ name, categoryId, accountId: 'daily' }));
const budgets = new Map<string, number>();
const drafts = new Map<string, Draft>();
const rows: Row[] = [];
let serial = 0;

function makeRow(d: Draft): Row {
  return { ...d, id: String(++serial), source: 'demo', undone: false, pending: false, canUndo: true,
    account: accounts.find(a => a.id === d.accountId)!.name,
    toAccount: accounts.find(a => a.id === d.toAccountId)?.name,
    category: plan.find(([id]) => id === d.categoryId)?.[1] ?? 'Transfer' };
}
for (let back = 0; back < 24; back++) {
  const m = shift(month, 'month', -back);
  const visits = [0, 1, 3, 2, 0, 4, 1, 3, 0, 2, 3, 1, 4, 0, 3, 2, 1, 0, 4, 3, 1, 0, 2, 3, 0, 1, 4, 0];
  for (const [i, index] of [6, 5, ...visits].entries()) {
    const day = Math.max(1, i - 1);
    const date = m + '-' + String(day).padStart(2, '0');
    if (date > today) break;
    const { name, ...merchant } = merchants[index];
    const amount = [3310, 1640, 2360, 510, 1760, 95000, 273000][index];
    rows.push({ ...makeRow({ ...merchant, date, merchant: name, kind: index === 6 ? 'income' : 'expense',
      amount: amount + (index < 5 ? (day * 97 + back * 73) % 350 : 0) }), canUndo: false });
  }
}
const sum = (list: Row[]) => list.reduce((n, r) => n + r.amount, 0);
const booked = () => rows.filter(r => !r.pending && !r.undone);
const everyday = (r: Row) => r.kind === 'expense' && r.categoryId !== 'rent';
const income = (r: Row) => r.kind === 'income';
const offset = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

function categories(m: string, list = booked().filter(r => r.date.startsWith(m))): Category[] {
  return plan.map(([id, name, limit]) => {
    const spent = sum(list.filter(r => r.categoryId === id));
    const budget = budgets.get(m + id) ?? limit;
    return { id, name, group: 'Sample', fixed: id === 'rent', income: id === 'pay', budget, spent,
      left: budget - spent, pace: spent - Math.round(budget * (m === month ? 18 / 30 : 1)) };
  });
}
function report(date: string, period: 'week' | 'month' | 'year'): Report {
  const start = period === 'week' ? weekStart(date) :
    period === 'month' ? date.slice(0, 7) + '-01' : date.slice(0, 4) + '-01-01';
  const previousStart = shift(start, period, -1);
  const lastYearStart = period === 'week' ? shift(start, 'week', -52) : shift(start, 'year', -1);
  const entries = booked();
  function range(from: string) {
    const until = shift(from, period, 1);
    const list = entries.filter(r => r.date >= from && r.date < until);
    const days = new Map<string, { amount: number; income: number }>();
    for (let d = from; d < until; d = offset(d, 1)) days.set(d, { amount: 0, income: 0 });
    for (const r of list) {
      const point = days.get(r.date)!;
      if (everyday(r)) point.amount += r.amount;
      if (income(r)) point.income += r.amount;
    }
    return { end: offset(until, -1), days: [...days.values()], total: sum(list.filter(everyday)),
      income: sum(list.filter(income)), categories: categories(from.slice(0, 7), list) };
  }
  const a = range(start), b = range(previousStart), c = range(lastYearStart);
  return { start, end: a.end, previousStart, previousEnd: b.end, lastYearStart, lastYearEnd: c.end,
    reserved: sum(rows.filter(r => r.pending && everyday(r) && r.date >= start && r.date <= a.end)),
    total: a.total, previous: b.total, lastYear: c.total, income: a.income,
    incomePrevious: b.income, incomeLastYear: c.income, categories: a.categories,
    series: a.days.map((point, i) => ({ ...point, date: offset(start, i),
      previous: b.days[i]?.amount ?? 0, lastYear: c.days[i]?.amount ?? 0,
      incomePrevious: b.days[i]?.income ?? 0, incomeLastYear: c.days[i]?.income ?? 0 })),
    movers: a.categories.map(({ id, name, spent }, i) => ({ id, name, amount: spent,
      previous: b.categories[i].spent, delta: spent - b.categories[i].spent }))
      .filter(m => !['rent', 'pay'].includes(m.id)).sort((x, y) => y.delta - x.delta) };
}

type Query = { month?: string; date?: string; period?: 'week' | 'month' | 'year'; end?: string;
  categoryId?: string; accountId?: string; kind?: string; q?: string; offset?: number; limit?: number };
export async function get(name: string, q: Query = {}) {
  const m = q.month || month;
  const cats = categories(m);
  const pending = rows.filter(r => r.pending);
  const inboxCount = pending.length;
  const items = booked().filter(r => r.date.startsWith(m));
  const spent = sum(items.filter(everyday));
  const budget = cats.filter(c => !c.fixed && !c.income).reduce((n, c) => n + c.budget, 0);
  const left = budget - spent;
  const pay = sum(items.filter(income));
  const billsPaid = sum(items.filter(r => r.categoryId === 'rent'));
  const savings = { income: pay, saved: 35000, goal: 60000 };
  switch (name) {
    case 'bootstrap': return { today, demo: true, categories: cats, accounts, merchants, inboxCount };
    case 'overview': return { month, categories: cats, accounts, inboxCount, spent, budget, left,
      reserved: 0, daysLeft: 13, safeToday: Math.max(0, Math.floor(left / 13)), pace: spent - budget * 0.6,
      ...savings, billsPaid, billsDue: 0, previous: sum(booked().filter(r => everyday(r) &&
        r.date.startsWith('2026-10') && r.date <= '2026-10-18')),
      streaks: { noTakeaway: 9, underSafe: 4 }, recapMonth: '2026-10' } satisfies Overview;
    case 'pots': return samplePots();
    case 'drafts': return { items: [...drafts].map(([id, draft]) => ({ id, ...draft })) };
    case 'inbox': return { items: pending };
    case 'budgets': return { categories: cats };
    case 'reports': return report(q.date || today, q.period ?? 'month');
    case 'history': return { months: Array.from({ length: 12 }, (_, i) => {
      const month = shift(q.end!, 'month', i - 11);
      const list = booked().filter(r => r.date.startsWith(month));
      return { month, income: sum(list.filter(income)), spend: sum(list.filter(r => r.kind === 'expense')),
        everyday: sum(list.filter(everyday)) };
    }) };
    case 'income': return { ...savings, nextPayday: null, rows: items.filter(income) };
    case 'recap': return { ...savings, month: m, spent, billsPaid, savingsRate: 13,
      merchants: [], movers: report(m + '-01', 'month').movers };
    case 'bills':
    case 'subscriptions': return { paid: 0, due: 0, monthly: 0, yearly: 0, items: [] };
    case 'transactions':
    case 'search': {
      const { offset = 0, limit = 40 } = q;
      const list = booked().filter(r => (!q.month || r.date.startsWith(q.month)) &&
        (!q.categoryId || r.categoryId === q.categoryId) && (!q.accountId || r.accountId === q.accountId) &&
        (!q.kind || r.kind === q.kind) && r.merchant.toLowerCase().includes(q.q?.toLowerCase() ?? ''))
        .sort((a, b) => b.date.localeCompare(a.date));
      return { rows: list.slice(offset, offset + limit), count: list.length, total: sum(list.filter(everyday)),
        previous: 0, offset, limit };
    }
  }
  if (name.startsWith('categories/')) {
    const id = name.split('/')[1];
    const list = items.filter(r => r.categoryId === id);
    const breakdown = (field: 'merchant' | 'account') => [...new Set(list.map(r => r[field]))]
      .map(name => ({ name, amount: sum(list.filter(r => r[field] === name)) }));
    return { category: cats.find(c => c.id === id), rows: list, merchants: breakdown('merchant'),
      methods: breakdown('account'), history: Array.from({ length: 6 }, (_, i) => {
        const month = shift(m, 'month', i - 5);
        return { month, amount: categories(month).find(c => c.id === id)!.spent };
      }) };
  }
  throw new ApiError(name);
}

let proposed: Draft | undefined;
let resumed = '';
function adjust(row: Row, direction: number) {
  const value = row.amount * direction;
  accounts.find(a => a.id === row.accountId)!.balance += income(row) ? value : -value;
  if (row.toAccountId) accounts.find(a => a.id === row.toAccountId)!.balance += value;
}
export async function post(name: string, body: Draft & { id: string; month: string; months: number; value: number }) {
  const ref = name.split('/')[1];
  if (name === 'propose' || name.endsWith('/resume')) {
    resumed = ref ?? '';
    proposed = resumed && !body.kind ? drafts.get(resumed) : body;
    return { proposalId: 'sample', draft: proposed, duplicate: false,
      preview: money(proposed!.amount, true) + ' · Sample data only. Reload to reset.' };
  }
  if (name === 'commit' && proposed) {
    const row = makeRow(proposed);
    rows.unshift(row);
    adjust(row, 1);
    drafts.delete(resumed);
    proposed = undefined;
    return { row };
  }
  if (name === 'drafts') drafts.set(String(++serial), body);
  else if (name === 'capture') rows.unshift({ ...makeRow(body), pending: true });
  else if (name === 'budget') {
    for (let i = 0; i < body.months; i++)
      budgets.set(shift(body.month, 'month', i) + body.categoryId, body.amount);
  } else if (name === 'rules') merchants.unshift({ name: body.merchant, categoryId: body.categoryId!, accountId: 'daily' });
  else {
    const row = rows.find(r => r.id === (ref || body.id))!;
    if (name === 'undo') {
      row.undone = true;
      adjust(row, -1);
    } else {
      if (body.note !== undefined) row.note = body.note;
      if (body.categoryId) {
        row.categoryId = body.categoryId;
        row.category = plan.find(([id]) => id === body.categoryId)![1];
      }
      if (row.pending) {
        row.pending = false;
        adjust(row, 1);
      }
    }
    return { row };
  }
  return {};
}
