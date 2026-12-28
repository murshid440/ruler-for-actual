import type { Category } from './types';
export const money = (value: number, exact = false) =>
  (value < 0 ? '−' : '') +
  '£' +
  (Math.abs(value) / 100).toLocaleString('en-GB', {
    minimumFractionDigits: exact ? 2 : 0,
    maximumFractionDigits: exact ? 2 : 0,
  });
export function pence(raw: string) {
  const parts = raw
    .trim()
    .replace(',', '.')
    .match(/^(\d{1,8})(?:\.(\d{0,2}))?$/);
  if (!parts) return 0;
  return Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
}
export const fmtDate = (
  iso: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) =>
  iso
    ? new Date(iso.slice(0, 10) + (iso.length === 7 ? '-01' : '') + 'T12:00:00Z').toLocaleDateString(
        'en-GB',
        { timeZone: 'UTC', ...options },
      )
    : 'Not scheduled';
export const monthName = (iso: string, year = false) =>
  fmtDate(iso, { month: 'long', year: year ? 'numeric' : undefined });
export function shift(iso: string, unit: 'month' | 'week' | 'year', amount: number) {
  const d = new Date(iso.slice(0, 10) + (iso.length === 7 ? '-01' : '') + 'T12:00:00Z');
  if (unit === 'week') d.setUTCDate(d.getUTCDate() + 7 * amount);
  else {
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + (unit === 'year' ? 12 : 1) * amount);
  }
  return d.toISOString().slice(0, iso.length);
}
export const ratio = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(a / b, 1)) : 0);
export function delta(current: number, prior: number) {
  const d = current - prior;
  if (!d) return 'No change';
  const pct = prior >= 10000 ? Math.round(Math.abs(d / prior) * 100) : 0;
  return (
    money(Math.abs(d), Math.abs(d) < 100) +
    (d > 0 ? ' more' : ' less') +
    (pct ? ' (' + (d > 0 ? '+' : '−') + pct + '%)' : '')
  );
}
export function pace(c: Category) {
  if (c.fixed) return c.spent - c.budget >= 100 ? 'Over' : c.budget - c.spent >= 100 ? 'Due' : 'Paid';
  return c.left < 0 ? 'Over budget' : c.pace > 0 ? 'Over pace' : c.pace < 0 ? 'Under pace' : 'On pace';
}
export const days = (n: number) => n + (n === 1 ? ' day' : ' days');
export const categoryIcons: [RegExp, string, string][] = [
  [/grocer|supermark/i, 'basket', 'var(--groceries)'],
  [/takeaway|delivery/i, 'bag', 'var(--takeaway)'],
  [/restaurant|dining|eating/i, 'food', 'var(--dining)'],
  [/shopping|clothing/i, 'shop', 'var(--shopping)'],
  [/office|coffee/i, 'cup', 'var(--coffee)'],
  [/train|public|transport|travel/i, 'train', 'var(--travel)'],
  [/house|rent/i, 'home', 'var(--rent)'],
  [/income|salary/i, 'income', 'var(--income)'],
  [/bills|tax/i, 'bill', 'var(--bills)'],
  [/gym|fit/i, 'flame', 'var(--fitness)'],
  [/subscr/i, 'repeat', 'var(--subscriptions)'],
  [/charity/i, 'heart', 'var(--charity)'],
];
export function categoryStyle(name: string) {
  const match = categoryIcons.find(([re]) => re.test(name));
  return { icon: match?.[1] ?? 'tag', color: match?.[2] ?? 'var(--other)' };
}
export const categoryName = (name: string) => name.replace(/ gift card$/i, '');
