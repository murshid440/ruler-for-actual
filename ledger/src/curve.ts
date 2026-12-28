import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parse } from 'csv-parse/sync';
import { Fault, fold, insist, valid, type Draft } from './domain.js';
import { Store } from './store.js';
type Label = { id: string; name: string };
type Catalogue = { today: string; accounts: Label[]; categories: Label[] };
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
function openStore() {
  const { LEDGER_MODE, ACTUAL_SERVER_URL, ACTUAL_SYNC_ID, DATA_DIR } = process.env;
  insist(
    LEDGER_MODE === 'demo' || (LEDGER_MODE === 'actual' && ACTUAL_SERVER_URL && ACTUAL_SYNC_ID),
    'Use your ledger environment.',
  );
  const path = join(resolve(DATA_DIR || './data'), 'side.db');
  insist(existsSync(path), 'Start the ledger once with the same DATA_DIR first.');
  return new Store(
    path,
    LEDGER_MODE === 'demo' ? 'demo' : hash(ACTUAL_SERVER_URL + '#' + ACTUAL_SYNC_ID),
  );
}
function run() {
  const args = process.argv.slice(2);
  const store = openStore();
  try {
    const data = store.db.prepare('SELECT data FROM catalogue').pluck().get() as string;
    insist(data, 'Wait for the first successful sync.');
    const catalogue = JSON.parse(data) as Catalogue;
    if (args.length === 1 && args[0] === '--list') {
      console.log(JSON.stringify(catalogue, null, 2));
      return;
    }
    const [file, accountId, categoryId, sign] = args;
    insist(
      args.length === 3 || (args.length === 4 && sign === '--negative-expenses'),
      'Usage: node dist/curve.js FILE|- ACCOUNT_ID CATEGORY_ID [--negative-expenses]',
    );
    insist(
      catalogue.accounts.some((a) => a.id === accountId) &&
        catalogue.categories.some((c) => c.id === categoryId),
      'Check account and category IDs with --list.',
    );
    const bytes = readFileSync(file === '-' ? 0 : file);
    insist(bytes.length <= 8 * 1024 * 1024, 'Use a CSV under 8 MiB.');
    const rows = parse(bytes, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
      max_record_size: 8192,
    }) as string[][];
    insist(rows.length > 1 && rows.length <= 20001, 'Supply 1 to 20,000 data rows.');
    const h = rows.shift()!.map(fold);
    const at = (...labels: string[]) => h.findIndex((s) => labels.includes(s));
    const di = at('date', 'transaction date'),
      mi = at('merchant', 'merchant name'),
      ai = at('billing amount', 'billing amount (gbp)'),
      ci = at('billing currency'),
      ri = at('transaction id', 'curve transaction id'),
      si = at('status');
    insist(
      new Set(h).size === h.length && [di, mi, ai, ci].every((i) => i >= 0),
      'Expected distinct columns: Date, Merchant, Billing Amount, Billing Currency.',
    );
    const totals = { queued: 0, alreadyQueued: 0, skipped: 0 };
    const occurrences = new Map<string, number>();
    store.db
      .transaction(() => {
        for (const row of rows) {
          const date = row[di].replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1');
          const merchant = row[mi].trim();
          const m = /^(-?)(?:£)?(\d{1,8})(?:\.(\d{1,2}))?$/.exec(row[ai]);
          if (
            !m ||
            !!m[1] !== !!sign ||
            row[ci].toUpperCase() !== 'GBP' ||
            (si >= 0 && !['settled', 'completed', 'paid', 'successful'].includes(fold(row[si])))
          ) {
            totals.skipped++;
            continue;
          }
          const amount = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
          if (
            !amount ||
            !merchant ||
            merchant.length > 120 ||
            /[\u0000-\u001f]/.test(merchant) ||
            !/^20\d\d-\d\d-\d\d$/.test(date) ||
            date > catalogue.today
          ) {
            totals.skipped++;
            continue;
          }
          valid(date);
          const draft: Draft = {
            kind: 'expense',
            accountId,
            categoryId,
            date,
            merchant,
            amount,
            curve: true,
          };
          const canonical = JSON.stringify([accountId, date, fold(merchant), amount]);
          const n = (occurrences.get(canonical) ?? 0) + 1;
          occurrences.set(canonical, n);
          const origin = 'curve:' + hash(ri >= 0 && row[ri] ? 'id:' + row[ri] : canonical + ':' + n);
          if (store.byOrigin(origin)) {
            totals.alreadyQueued++;
            continue;
          }
          store.create('curve', 'inbox', draft, null, origin);
          totals.queued++;
        }
      })
      .immediate();
    console.log(JSON.stringify({ ...totals, booked: 0 }));
  } finally {
    store.close();
  }
}
process.umask(0o077);
try {
  run();
} catch (e) {
  console.error(e instanceof Fault ? e.message : 'Import failed. Check environment and CSV formatting.');
  process.exitCode = 1;
}
