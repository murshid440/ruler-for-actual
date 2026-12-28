import type { Report } from './types';
export type Compare = 'previous' | 'lastYear';
export const cumulative = (values: number[]) => {
  let sum = 0;
  return [0, ...values.map((v) => (sum += v))];
};
export function linePath(values: number[], max: number, min: number, width = 300, top = 8, bottom = 112) {
  const span = max - min || 1;
  return values
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        ((i * width) / Math.max(1, values.length - 1)).toFixed(1) +
        ' ' +
        (bottom - ((v - min) * (bottom - top)) / span).toFixed(1),
    )
    .join(' ');
}
export function lines(report: Report, compare: Compare) {
  const s = report.series;
  const incomeKey = compare === 'previous' ? 'incomePrevious' : 'incomeLastYear';
  return {
    income: cumulative(s.map((p) => p.income ?? 0)),
    spend: cumulative(s.map((p) => p.amount)),
    incomeThen: cumulative(s.map((p) => p[incomeKey] ?? 0)),
    spendThen: cumulative(s.map((p) => p[compare])),
    hasIncome: report.income !== undefined,
  };
}
export function bars(report: Report, compare: Compare) {
  return report.series.map((p) => ({ date: p.date, amount: p.amount, then: p[compare] }));
}

export type Tile = { id: string; value: number; x: number; y: number; w: number; h: number };
/** Block map: tile area follows value. Coordinates are percentages of a w x h box. */
export function treemap(items: { id: string; value: number }[], w = 100, h = 100): Tile[] {
  const list = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const out: Tile[] = [];
  const place = (set: typeof list, x: number, y: number, bw: number, bh: number) => {
    if (!set.length) return;
    if (set.length === 1) return void out.push({ id: set[0].id, value: set[0].value, x, y, w: bw, h: bh });
    const total = set.reduce((n, i) => n + i.value, 0);
    let acc = 0,
      cut = 1;
    for (let i = 0; i < set.length - 1; i++) {
      acc += set[i].value;
      cut = i + 1;
      if (acc >= total / 2) break;
    }
    const first = set.slice(0, cut),
      rest = set.slice(cut);
    const share = first.reduce((n, i) => n + i.value, 0) / total;
    if (bw >= bh) {
      place(first, x, y, bw * share, bh);
      place(rest, x + bw * share, y, bw * (1 - share), bh);
    } else {
      place(first, x, y, bw, bh * share);
      place(rest, x, y + bh * share, bw, bh * (1 - share));
    }
  };
  place(list, 0, 0, w, h);
  return out;
}
