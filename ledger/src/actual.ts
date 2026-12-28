import * as api from '@actual-app/api';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  byMonth,
  fold,
  insist,
  last,
  london,
  type Adapter,
  type Draft,
  type Raw,
  type Snapshot,
  type Source,
} from './domain.js';

interface Labels {
  fixedGroups?: string[];
  fixedCategories?: string[];
  giftAccounts?: string[];
  cashAccounts?: string[];
  subscriptions?: string[];
  savingsGoalPercent?: number;
}
type TX = Awaited<ReturnType<typeof api.getTransactions>>[number];
const nameIn = (list: string[] | undefined, id: string, name: string) =>
  !!list?.some((v) => v === id || fold(v) === fold(name));

function labels(path: string): Labels {
  const cfg: Labels = JSON.parse(readFileSync(path, 'utf8'));
  insist(cfg && typeof cfg === 'object' && !Array.isArray(cfg), 'Invalid configuration.');
  for (const [k, v] of Object.entries(cfg)) {
    if (k === 'savingsGoalPercent') insist(Number.isInteger(v) && v >= 0 && v <= 100, 'Invalid goal.');
    else
      insist(
        ['fixedGroups', 'fixedCategories', 'giftAccounts', 'cashAccounts', 'subscriptions'].includes(
          k,
        ) &&
          Array.isArray(v) &&
          v.every((x) => typeof x === 'string' && x.trim()),
        'Invalid name list.',
      );
  }
  return cfg;
}

const tags = /(?:^|\s)#(?:ruler|curve|src-(?:app|external|applepay|curve|demo|actual))(?=\s|$)/gi;
const clean = (note: string) => note.replace(tags, '').trim();
function marked(d: Draft, source: Source) {
  return [clean(d.note ?? ''), '#ruler', '#src-' + source, d.curve ? '#curve' : '']
    .filter(Boolean)
    .join(' ');
}

/** Only public SDK calls; the loaded budget is the single source of truth. */
export class Actual implements Adapter {
  private transfers = new Map<string, string>();
  private payees = new Map<string, string>();
  private rawNotes = new Map<string, string>();
  private otherBudgets: Snapshot['budgets'] = {};
  private constructor(private cfg: Labels) {}
  static async connect(dir: string, env: NodeJS.ProcessEnv) {
    const {
      ACTUAL_SERVER_URL: serverURL,
      ACTUAL_SYNC_ID: syncId,
      ACTUAL_API_KEY: key,
      ACTUAL_PASSWORD: password,
      RULER_CONFIG: config,
      ACTUAL_ENCRYPTION_PASSWORD: secret,
    } = env;
    insist(
      serverURL && syncId && config && !!key !== !!password,
      'Supply URL, sync ID, config and exactly one Actual credential.',
    );
    const u = new URL(serverURL);
    insist(
      !u.username && !u.password && !u.search && !u.hash && ['http:', 'https:'].includes(u.protocol),
      'Invalid server URL.',
    );
    // Never send credentials over cleartext beyond a trusted private network.
    if (u.protocol === 'http:')
      insist(
        ['127.0.0.1', 'localhost', '[::1]', 'actual', 'actual-server', 'host.docker.internal'].includes(
          u.hostname,
        ) ||
          (/^10\.|^192\.168\.|^172\.(1[6-9]|2[0-9]|3[01])\./.test(u.hostname) &&
            /^\d+(?:\.\d+){3}$/.test(u.hostname)),
        'Use HTTPS for non-local Actual servers.',
      );
    const cfg = labels(config);
    const dataDir = join(dir, 'actual');
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    await api.init({
      dataDir,
      serverURL,
      verbose: false,
      ...(key ? { sessionToken: key } : { password: password! }),
    });
    await api.downloadBudget(syncId, secret ? { password: secret } : {});
    return new Actual(cfg);
  }
  async load(): Promise<Snapshot> {
    await api.sync();
    const today = london(),
      m = today.slice(0, 7);
    const [accounts, groups, cats, payees, scheduled, ruleList] = await Promise.all([
      api.getAccounts(),
      api.getCategoryGroups(),
      api.getCategories(),
      api.getPayees(),
      api.getSchedules(),
      api.getRules(),
    ]);
    const byPayee = new Map(payees.map((p) => [p.id, p]));
    this.payees = new Map(payees.filter((p) => !p.transfer_acct).map((p) => [fold(p.name), p.id]));
    this.transfers = new Map(payees.filter((p) => p.transfer_acct).map((p) => [p.transfer_acct!, p.id]));
    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const s: Snapshot = {
      today,
      accounts: [],
      categories: [],
      budgets: {},
      rows: [],
      schedules: [],
      rules: Object.create(null),
      goalPercent: this.cfg.savingsGoalPercent ?? 20,
    };
    for (const a of accounts.filter((a) => !a.offbudget && !a.closed)) {
      s.accounts.push({
        id: a.id,
        name: a.name,
        balance: await api.getAccountBalance(a.id),
        gift: nameIn(this.cfg.giftAccounts, a.id, a.name),
        cash: nameIn(this.cfg.cashAccounts, a.id, a.name),
      });
    }
    for (const c of cats) {
      const group = groups.find((g) => g.id === c.group_id),
        income = !!(c.is_income || group?.is_income);
      s.categories.push({
        id: c.id,
        name: c.name,
        group: group?.name ?? 'Other',
        income,
        fixed:
          !income &&
          (nameIn(this.cfg.fixedGroups, c.group_id, group?.name ?? '') ||
            nameIn(this.cfg.fixedCategories, c.id, c.name)),
      });
    }
    const incomeIds = new Set(s.categories.filter((c) => c.income).map((c) => c.id));
    for (const r of ruleList) {
      if (r.conditions.length !== 1 || r.actions.length !== 1) continue;
      const c = r.conditions[0],
        a = r.actions[0];
      if (
        c.field === 'payee' &&
        c.op === 'is' &&
        a.op === 'set' &&
        a.field === 'category' &&
        typeof a.value === 'string'
      ) {
        const name = byPayee.get(String(c.value))?.name;
        if (name) s.rules[fold(name)] = a.value;
      }
    }
    const months = await api.getBudgetMonths();
    for (const mo of months.filter((x) => x >= byMonth(m, -24) && x <= m)) {
      if (!this.otherBudgets[mo] || mo >= byMonth(m, -1)) {
        const budget = await api.getBudgetMonth(mo);
        this.otherBudgets[mo] = Object.fromEntries(
          budget.categoryGroups.flatMap((g) =>
            (g.categories ?? []).map((c) => [String(c.id), Number(c.budgeted) || 0]),
          ),
        );
      }
      s.budgets[mo] = this.otherBudgets[mo];
    }
    this.rawNotes.clear();
    for (const a of accounts.filter((a) => !a.offbudget)) {
      const tx = await api.getTransactions(a.id, '2000-01-01', today);
      for (const parent of tx) {
        if (parent.starting_balance_flag) continue;
        const split = !!parent.subtransactions?.length;
        const children: TX[] = split ? parent.subtransactions! : [parent];
        for (const t of children) {
          if (t.tombstone || t.starting_balance_flag || !Number.isSafeInteger(t.amount)) continue;
          const p = byPayee.get(t.payee || parent.payee || ''),
            dest = p?.transfer_acct;
          const internal = !!dest && accountMap.has(dest) && !accountMap.get(dest)?.offbudget;
          if (internal && t.amount >= 0) continue; // the linked debit already represents both sides
          const kind = internal ? 'transfer' : incomeIds.has(t.category ?? '') ? 'income' : 'expense';
          const note = t.notes ?? parent.notes ?? '';
          this.rawNotes.set(t.id, note);
          const row: Raw = {
            id: t.id,
            kind,
            date: t.date || parent.date,
            accountId: a.id,
            categoryId: t.category || undefined,
            amount: kind === 'income' ? t.amount : -t.amount,
            merchant: p?.name || t.imported_payee || parent.imported_payee || 'Unspecified',
            note: clean(note),
            curve: /(?:^|\s)#curve(?:\s|$)/i.test(note),
            locked: !!(t.reconciled || parent.reconciled),
            split,
            scheduled: t.schedule ?? parent.schedule,
            ref: t.imported_id?.startsWith('ruler:') ? t.imported_id.slice('ruler:'.length) : undefined,
          };
          if (internal) {
            row.toAccountId = dest!;
            row.merchant = accountMap.get(dest!)?.name ?? 'Transfer';
          }
          // A transfer counterpart must have a true linked payee. A
          // partially imported row is never enough to acknowledge a transfer.
          if (internal ? !t.transfer_id : !p?.name) row.ref = undefined;
          s.rows.push(row);
        }
      }
    }
    const first = byMonth(m, -1) + '-01',
      end = last(byMonth(m, 12));
    for (const schedule of scheduled) {
      if (
        schedule.completed ||
        !schedule.date ||
        !schedule.amount ||
        (schedule.payee && byPayee.get(schedule.payee)?.transfer_acct)
      )
        continue;
      const payee = byPayee.get(schedule.payee ?? '')?.name;
      const name = payee || schedule.name || 'Scheduled payment';
      const raw =
        typeof schedule.amount === 'number'
          ? schedule.amount
          : Math.min(schedule.amount.num1, schedule.amount.num2);
      const amount = Math.abs(raw),
        income = raw > 0;
      const rule = ruleList.find((r) => r.id === schedule.rule);
      const action = rule?.actions.find((a) => a.op === 'set' && a.field === 'category');
      const categoryId =
        action?.op === 'set' && typeof action.value === 'string'
          ? action.value
          : s.rules[fold(name)] ||
            s.rows.find((r) => r.scheduled === schedule.id || fold(r.merchant) === fold(name))
              ?.categoryId ||
            '';
      const recurrence = typeof schedule.date === 'string' ? undefined : schedule.date;
      const rate = recurrence
        ? { daily: 365, weekly: 52, monthly: 12, yearly: 1 }[recurrence.frequency] /
          (recurrence.interval || 1)
        : 0;
      const yearly = Math.round(rate * amount);
      const dates = await api.getScheduleDates(schedule.date, { start: first, end });
      for (const date of dates) {
        s.schedules.push({
          id: schedule.id,
          name,
          amount,
          date,
          categoryId,
          account: accountMap.get(schedule.account ?? '')?.name ?? '',
          monthly: Math.round(yearly / 12),
          yearly,
          income,
          note: schedule.name !== name ? (schedule.name ?? '') : '',
          subscription:
            !!recurrence &&
            (nameIn(this.cfg.subscriptions, schedule.id, name) ||
              /subscription/i.test(s.categories.find((c) => c.id === categoryId)?.name ?? '')),
          recurring: !!recurrence,
        });
      }
    }
    // This is a monthly budget view, not a second scheduled-expense
    // ledger. Known everyday schedules do not also appear as fixed bills.
    return s;
  }
  async insert(d: Draft, ref: string, source: Source) {
    const transfer = d.kind === 'transfer';
    const payee = transfer ? this.transfers.get(d.toAccountId!) : this.payees.get(fold(d.merchant));
    if (transfer) insist(payee, 'No linked transfer payee for that account.');
    // addTransactions always runs Actual's configured rules. A durable, unique
    // reference lets the side store reconcile a lost sync acknowledgement.
    await api.addTransactions(
      d.accountId,
      [
        {
          date: d.date,
          amount: d.kind === 'income' ? d.amount : -d.amount,
          ...(payee ? { payee } : { payee_name: d.merchant }),
          ...(!transfer ? { category: d.categoryId } : {}),
          notes: marked(d, source),
          imported_id: 'ruler:' + ref,
          cleared: false,
        },
      ],
      { learnCategories: false, runTransfers: transfer },
    );
  }
  async edit(r: Raw, change: { categoryId?: string; note?: string }) {
    const original = this.rawNotes.get(r.id) ?? '';
    const notes =
      change.note === undefined
        ? undefined
        : [clean(change.note), ...(original.match(tags) ?? []).map((t) => t.trim())]
            .filter(Boolean)
            .join(' ');
    await api.updateTransaction(r.id, {
      ...(notes !== undefined ? { notes } : {}),
      ...(change.categoryId ? { category: change.categoryId } : {}),
    });
  }
  async rule(merchant: string, categoryId: string) {
    const payee = this.payees.get(fold(merchant));
    insist(payee, 'Book this merchant first so Actual has a payee.');
    await api.createRule({
      stage: 'default',
      conditionsOp: 'and',
      conditions: [{ field: 'payee', op: 'is', value: payee }],
      actions: [{ op: 'set', field: 'category', value: categoryId }],
    });
  }
  async setBudget(month: string, categoryId: string, amount: number) {
    const read = async () => {
      const budget = await api.getBudgetMonth(month);
      for (const group of budget.categoryGroups)
        for (const category of group.categories ?? [])
          if (String(category.id) === categoryId) return Number(category.budgeted);
      throw Error('Budget category unavailable.');
    };
    const previous = await read();
    await api.setBudgetAmount(month, categoryId, amount);
    insist(await read() === amount, 'Budget amount did not match.');
    return previous;
  }
  async close() {
    await api.shutdown();
  }
}
