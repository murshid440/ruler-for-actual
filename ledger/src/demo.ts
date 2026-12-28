import { randomUUID } from 'node:crypto';
import {
  byMonth,
  fold,
  inMonth,
  last,
  type Adapter,
  type Draft,
  type Snapshot,
  type Raw,
  type Planned,
} from './domain.js';
import type Database from 'better-sqlite3';

export const demoDate = '2026-12-14';
type Definition = [string, string, string, number, number, string[]];
const everyday: Definition[] = [
  ['groceries', 'Groceries', 'Food', 48000, 35850, ['Fern', 'Meadow', 'Willow', 'Fern', 'Grove']],
  ['takeaway', 'Takeaway', 'Food', 18000, 29071, ['Swift Eats', 'Dashmeal', 'Swift Eats', 'Hot Kitchen']],
  ['restaurants', 'Restaurants', 'Food', 18000, 12402, ['Grill Room', 'Spice Bowl', 'Noodle Bar']],
  ['shopping', 'Shopping', 'Lifestyle', 16000, 10802, ['Linen Loft', 'Maple', 'Pine Shop']],
  ['office-food', 'Office food', 'Food', 14000, 6300, ['Bean Cup', 'Oven Lane', 'Crumb Bar']],
  ['public-transport', 'Trains & Metro', 'Travel', 12000, 5700, ['Metro', 'Rail Pass']],
  ['fuel', 'Fuel', 'Travel', 10000, 2800, ['Fuel Stop', 'Pump']],
  ['home', 'Household', 'Lifestyle', 9000, 1175, ['Oak Home', 'Soft Goods']],
];
const fixed: [string, string, number, number, string, boolean][] = [
  ['rent', 'Rent', 90000, 1, 'Rent', false],
  ['council', 'Council tax', 18000, 2, 'Local council', false],
  ['tax', 'Tax', 55000, 3, 'Revenue office', false],
  ['utilities', 'Utilities', 13800, 6, 'Bright Energy', false],
  ['gym', 'Gym', 3000, 9, 'Gym club', true],
  ['broadband', 'Broadband', 3300, 10, 'Fibre service', true],
  ['charity', 'Charity', 3000, 15, 'Community fund', true],
  ['mobile', 'Mobile', 4000, 17, 'Phone plan', true],
  ['subscriptions', 'Subscriptions', 1200, 19, 'Streambox', true],
  ['insurance', 'Insurance', 4400, 22, 'Cover plan', false],
];
export function seed(): Snapshot {
  const accounts = (
    [
      ['everyday', 'Everyday', 296053],
      ['credit', 'Credit', -72156],
      ['cash', 'Cash', 4850],
      ['fern', 'Fern gift card', 3593],
      ['swift', 'Swift gift card', 3565],
      ['dashmeal', 'Dashmeal gift card', 519],
    ] as const
  ).map(([id, name, balance], i) => ({ id, name, balance, gift: i >= 3, cash: id === 'cash' }));
  const categories = [
    ...everyday.map(([id, name, group]) => ({ id, name, group, fixed: false, income: false })),
    ...fixed.map(([id, name]) => ({ id, name, group: 'Bills & tax', fixed: true, income: false })),
    { id: 'salary', name: 'Salary', group: 'Income', income: true, fixed: false },
  ];
  const budgets: Snapshot['budgets'] = {},
    rows: Raw[] = [],
    schedules: Planned[] = [];
  let x = 120226;
  const random = () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return x / 4294967296;
  };
  const push = (d: Draft, scheduled?: string) =>
    rows.push({ ...d, id: 'd' + (rows.length + 1), scheduled });
  for (let i = -23; i <= 0; i++) {
    const m = byMonth(demoDate, i),
      days = Number(last(m).slice(-2));
    budgets[m] = {};
    for (const [k, [id, , , budget, actual, merchants]] of everyday.entries()) {
      budgets[m][id] = budget;
      for (const [from, to] of i === 0
        ? [[1, 14]]
        : [
            [1, 14],
            [15, days],
          ]) {
        const count = k <= 1 ? 10 : k <= 4 ? 5 : 3;
        const initial =
          i === 0
            ? actual
            : i === -1 && from === 1
              ? [28000, 15000, 10000, 8000, 5100, 4500, 2400, 1100][k]
              : Math.round(budget * (0.27 + random() * 0.34));
        let remaining = initial;
        for (let j = 0; j < count; j++) {
          const merchant = merchants[j % merchants.length],
            amount =
              j === count - 1
                ? remaining
                : Math.floor((remaining / (count - j)) * (0.35 + random() * 0.9));
          remaining -= amount;
          const n =
            i === 0 && id === 'takeaway' && j === 0
              ? 12
              : from + Math.floor(random() * ((i === 0 && id === 'takeaway' ? 12 : to) - from + 1));
          const giftId =
            merchant === 'Fern'
              ? 'fern'
              : merchant === 'Swift Eats'
                ? 'swift'
                : merchant === 'Dashmeal'
                  ? 'dashmeal'
                  : '';
          const accountId = giftId && j % 2 === 0 ? giftId : random() < 0.6 ? 'credit' : 'everyday';
          push({
            date: inMonth(m, i === 0 && n === 14 ? 13 : n),
            kind: 'expense',
            amount,
            categoryId: id,
            merchant,
            accountId,
            curve: !giftId && random() < 0.2,
          });
        }
      }
    }
    for (const [id, , amount, n, name, subscription] of fixed) {
      budgets[m][id] = amount;
      const date = inMonth(m, n);
      schedules.push({
        id,
        name,
        date,
        categoryId: id,
        amount,
        monthly: amount,
        yearly: amount * 12,
        subscription,
        note: '',
        account: 'Everyday',
        recurring: true,
      });
      if (date <= demoDate)
        push({ date, amount, merchant: name, accountId: 'everyday', kind: 'expense', categoryId: id }, id);
    }
    for (const [n, amount, merchant] of [
      [1, 310000, 'Salary'],
      [12, 108000, 'Consulting'],
    ] as const) {
      push({
        date: inMonth(m, n),
        amount,
        merchant,
        accountId: 'everyday',
        kind: 'income',
        categoryId: 'salary',
      });
    }
    for (const [accountId, name] of [
      ['fern', 'Fern'],
      ['swift', 'Swift'],
      ['dashmeal', 'Dashmeal'],
    ]) {
      push({
        date: inMonth(m, 5),
        amount: 5000,
        merchant: name,
        accountId: 'everyday',
        toAccountId: accountId,
        kind: 'transfer',
      });
    }
  }
  schedules.push(
    {
      id: 'payday',
      name: 'Salary',
      date: '2026-12-19',
      amount: 310000,
      account: 'Everyday',
      categoryId: 'salary',
      monthly: 310000,
      yearly: 3720000,
      note: '',
      subscription: false,
      income: true,
    },
    {
      id: 'tax-jan',
      name: 'Self Assessment',
      amount: 152000,
      date: '2027-01-31',
      account: 'Everyday',
      categoryId: 'tax',
      monthly: 0,
      yearly: 0,
      note: '',
      subscription: false,
    },
  );
  return { today: demoDate, accounts, categories, budgets, rows, schedules, rules: {}, goalPercent: 20 };
}
export class Demo implements Adapter {
  private data: Snapshot;
  constructor(private db: Database.Database) {
    db.exec('CREATE TABLE IF NOT EXISTS demo (id INTEGER PRIMARY KEY CHECK (id=1),data TEXT NOT NULL)');
    const existing = db.prepare('SELECT data FROM demo WHERE id=1').pluck().get() as string | undefined;
    this.data = existing ? JSON.parse(existing) : seed();
    if (!existing) this.save();
  }
  private save() {
    this.db.prepare('INSERT OR REPLACE INTO demo VALUES(1,?)').run(JSON.stringify(this.data));
  }
  async load() {
    return structuredClone(this.data);
  }
  async insert(d: Draft, ref: string) {
    const delta = d.kind === 'income' ? d.amount : -d.amount;
    this.data.accounts.find((a) => a.id === d.accountId)!.balance += delta;
    if (d.toAccountId) this.data.accounts.find((a) => a.id === d.toAccountId)!.balance -= delta;
    this.data.rows.push({ ...d, id: randomUUID(), ref });
    this.save();
  }
  async edit(row: Raw, change: Partial<Draft>) {
    Object.assign(
      this.data.rows.find((i) => i.id === row.id)!,
      change,
    );
    this.save();
  }
  async rule(merchant: string, categoryId: string) {
    this.data.rules[fold(merchant)] = categoryId;
    this.save();
  }
  async setBudget(month: string, categoryId: string, amount: number) {
    const previous = this.data.budgets[month]?.[categoryId] ?? 0;
    (this.data.budgets[month] ??= {})[categoryId] = amount;
    this.save();
    return previous;
  }
  async close() {}
}
