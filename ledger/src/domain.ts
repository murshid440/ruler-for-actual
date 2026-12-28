import { Type as T, type Static } from '@sinclair/typebox';

export const id = T.String({ pattern: '^[a-zA-Z0-9_-]{1,100}$' });
export const date = T.String({ pattern: '^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' });
export const month = T.String({ pattern: '^20[0-9]{2}-(0[1-9]|1[0-2])$' });
export const merchant = T.String({ minLength: 1, maxLength: 120, pattern: '\\S' });
export const note = T.String({ maxLength: 500 });
export const draftSchema = T.Object(
  {
    kind: T.Union([T.Literal('expense'), T.Literal('income'), T.Literal('transfer')]),
    amount: T.Integer({ minimum: 1, maximum: 9999999999 }),
    accountId: id,
    toAccountId: T.Optional(id),
    categoryId: T.Optional(id),
    merchant,
    date,
    note: T.Optional(note),
    curve: T.Optional(T.Boolean()),
  },
  { additionalProperties: false },
);
export type Draft = Static<typeof draftSchema>;
export type Source = 'app' | 'external' | 'applepay' | 'curve' | 'actual' | 'demo';
export type Account = { id: string; name: string; balance: number; gift: boolean; cash: boolean };
export type Cat = { id: string; name: string; group: string; fixed: boolean; income: boolean };
export type Row = Draft & {
  id: string;
  source: Source;
  pending: boolean;
  undone: boolean;
  canUndo: boolean;
  account: string;
  category: string;
  toAccount?: string;
  note: string;
  curve: boolean;
};
export type Raw = Draft & {
  id: string;
  ref?: string;
  locked?: boolean;
  split?: boolean;
  scheduled?: string;
};
export type Planned = {
  id: string;
  name: string;
  amount: number;
  date: string;
  account: string;
  categoryId: string;
  monthly: number;
  yearly: number;
  note: string;
  subscription: boolean;
  income?: boolean;
  recurring?: boolean;
};
export type Snapshot = {
  today: string;
  accounts: Account[];
  categories: Cat[];
  rows: Raw[];
  budgets: Record<string, Record<string, number>>;
  schedules: Planned[];
  rules: Record<string, string>;
  goalPercent: number;
};
export interface Adapter {
  load(): Promise<Snapshot>;
  insert(d: Draft, ref: string, source: Source): Promise<void>;
  edit(row: Raw, change: { categoryId?: string; note?: string }): Promise<void>;
  rule(merchant: string, categoryId: string): Promise<void>;
  setBudget(month: string, categoryId: string, amount: number): Promise<number>;
  close(): Promise<void>;
}
export class Fault extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function insist(ok: unknown, msg: string, code = 'invalid', status = 400): asserts ok {
  if (!ok) throw new Fault(status, code, msg);
}
export const london = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(new Date());
export const day = (iso: string) => new Date(iso + 'T00:00:00Z');
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export function valid(when: string) {
  insist(!Number.isNaN(+day(when)) && iso(day(when)) === when, 'Invalid date.');
  return when;
}
export const offset = (when: string, n: number) => iso(new Date(+day(when) + n * 86400000));
export function byMonth(when: string, delta: number) {
  const dt = day(when.slice(0, 7) + '-01');
  dt.setUTCMonth(dt.getUTCMonth() + delta);
  return iso(dt).slice(0, 7);
}
export const last = (m: string) => offset(byMonth(m, 1) + '-01', -1);
export const inMonth = (m: string, n: number) =>
  m + '-' + String(Math.min(n, Number(last(m).slice(8)))).padStart(2, '0');
export const shifted = (date: string, n: number) => inMonth(byMonth(date, n), Number(date.slice(8)));
export const sum = <A>(xs: A[], f: (x: A) => number) => xs.reduce((s, x) => s + f(x), 0);
export const fold = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
export const gbp = (pence: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);
