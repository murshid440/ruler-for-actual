import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  money,
  pence,
  shift,
  delta,
  ratio,
  pace,
  fmtDate,
  monthName,
  categoryStyle,
} from '../src/format.ts';
import type { Category } from '../src/types.ts';

test('pence parsing does not rely on floating point multiplication or round invalid amounts', () => {
  for (const [input, expected] of [
    ['0.29', 29],
    ['1.5', 150],
    ['10.', 1000],
    ['19,99', 1999],
    [' 20 ', 2000],
    ['99999999.99', 9999999999],
  ] as const) {
    assert.equal(pence(input), expected);
  }
  for (const bad of ['-1.0', '£5', '', '3.001', '1,000.23', '5e3', '100000000'])
    assert.equal(pence(bad), 0);
});

test('review and balances show signed GBP to the penny', () => {
  assert.equal(money(-345021, true), '−£3,450.21');
  assert.equal(money(5, true), '£0.05');
  assert.equal(money(145000), '£1,450');
});

test('comparisons suppress percentages on a small base', () => {
  assert.equal(delta(3500, 0), '£35 more');
  assert.equal(delta(9050, 9000), '£0.50 more');
  assert.equal(delta(7500, 10000), '£25 less (−25%)');
  assert.equal(delta(0, 0), 'No change');
});

test('period controls handle the year boundary, leap years and the UK time change', () => {
  assert.equal(shift('2026-12', 'month', 1), '2027-01');
  assert.equal(shift('2026-01', 'year', -1), '2025-01');
  assert.equal(shift('2024-02-22', 'week', 1), '2024-02-29');
  assert.equal(shift('2026-03-27', 'week', 1), '2026-04-03');
  assert.equal(monthName('2026-12', true), 'December 2026');
  assert.equal(fmtDate('2026-12-14'), '14 Dec');
});

test('ring geometry is finite and never paints a second lap', () => {
  assert.equal(ratio(400, 0), 0);
  assert.equal(ratio(600, 300), 1);
  assert.equal(ratio(-100, 300), 0);
  assert.equal(ratio(72, 100), 0.72);
});

test('fixed bills get a one pound tolerance; everyday budgets flag overspend immediately', () => {
  const bill: Category = {
    id: 'one',
    name: 'Rent',
    group: 'Fixed',
    fixed: true,
    income: false,
    budget: 10000,
    spent: 9901,
    left: 99,
    pace: 100,
  };
  assert.equal(pace(bill), 'Paid');
  assert.equal(pace({ ...bill, spent: 9900 }), 'Due');
  assert.equal(pace({ ...bill, spent: 10100 }), 'Over');
  assert.equal(pace({ ...bill, fixed: false, left: -1 }), 'Over budget');
  assert.equal(pace({ ...bill, fixed: false, left: 99 }), 'Over pace');
  assert.equal(categoryStyle('Custom category').icon, 'tag');
});
