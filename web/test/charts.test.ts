import test from 'node:test';
import assert from 'node:assert/strict';
import { cumulative, linePath, lines, bars } from '../src/charts.ts';
import type { Report } from '../src/types.ts';

const report = {
  total: 300,
  previous: 250,
  lastYear: 200,
  income: 1000,
  series: [
    { date: '2026-12-01', amount: 100, previous: 50, lastYear: 40, income: 0, incomePrevious: 0, incomeLastYear: 0 },
    { date: '2026-12-02', amount: 200, previous: 200, lastYear: 160, income: 1000, incomePrevious: 900, incomeLastYear: 800 },
  ],
} as unknown as Report;

test('cumulative starts at zero and sums', () => {
  assert.deepEqual(cumulative([1, 2, 3]), [0, 1, 3, 6]);
  assert.deepEqual(cumulative([]), [0]);
});
test('lines gives income, spend and their comparison', () => {
  const l = lines(report, 'previous');
  assert.deepEqual(l.income, [0, 0, 1000]);
  assert.deepEqual(l.spend, [0, 100, 300]);
  assert.deepEqual(l.incomeThen, [0, 0, 900]);
  assert.deepEqual(l.spendThen, [0, 50, 250]);
  assert.equal(l.hasIncome, true);
  assert.deepEqual(lines(report, 'lastYear').incomeThen, [0, 0, 800]);
});
test('lines reports missing income instead of inventing it', () => {
  const l = lines({ ...report, income: undefined, series: report.series.map(({ amount, previous, lastYear, date }) => ({ date, amount, previous, lastYear })) } as Report, 'previous');
  assert.equal(l.hasIncome, false);
  assert.deepEqual(l.income, [0, 0, 0]);
});
test('bars pair each point with its comparison', () => {
  assert.deepEqual(bars(report, 'previous').map((b) => b.then), [50, 200]);
});
test('linePath spans the width and stays inside the box', () => {
  assert.equal(linePath([0, 10], 10, 0), 'M0.0 112.0 L300.0 8.0');
  assert.equal(linePath([5], 5, 5), 'M0.0 112.0');
});

import { treemap } from '../src/charts.ts';
test('treemap tiles fill the box and area follows value', () => {
  const t = treemap([{ id: 'a', value: 50 }, { id: 'b', value: 30 }, { id: 'c', value: 20 }, { id: 'z', value: 0 }]);
  assert.equal(t.length, 3);
  const area = (x: (typeof t)[number]) => x.w * x.h;
  assert.equal(Math.round(t.reduce((n, x) => n + area(x), 0)), 10000);
  const a = t.find((x) => x.id === 'a')!, b = t.find((x) => x.id === 'b')!;
  assert.ok(Math.abs(area(a) / area(b) - 50 / 30) < 0.01);
});
