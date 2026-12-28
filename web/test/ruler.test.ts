import test from 'node:test';
import assert from 'node:assert/strict';
import { rulerData, weekOverview, weekStart } from '../src/ruler.ts';
import type { Overview, Category, Report } from '../src/types.ts';

const cat = (name: string, budget: number, spent: number, pace: number): Category => ({
  id: name, name, group: '', fixed: false, income: false, budget, spent, left: budget - spent, pace,
});
const overview = {
  month: '2026-12', spent: 66100, budget: 86000, left: 19900, reserved: 0, safeToday: 2200, daysLeft: 9,
  pace: 2300, previous: 59000,
  categories: [
    cat('Groceries', 40000, 28100, -1500),
    cat('Eating out', 15000, 12900, 1800),
    cat('Shopping', 12000, 13400, 4500),
    { ...cat('Rent', 90000, 90000, 0), fixed: true },
  ],
} as unknown as Overview;

test('day, fraction and headline come from days left', () => {
  const d = rulerData(overview);
  assert.equal(d.daysInMonth, 31);
  assert.equal(d.day, 23);
  assert.equal(d.headline, 'left for 9 days');
});

test('fixed categories are left out and the furthest ahead comes first', () => {
  const d = rulerData(overview);
  assert.deepEqual(d.bands.map((b) => b.c.name), ['Shopping', 'Eating out', 'Groceries']);
  assert.equal(d.bands[0].state, 'over');
  assert.equal(d.bands[0].label, '£14 over £120');
  assert.equal(d.bands[1].state, 'ahead');
  assert.equal(d.bands[2].state, 'ok');
});

test('solid part stops at today, the rest is ahead of pace', () => {
  const [shop, , groc] = rulerData(overview).bands;
  assert.equal(shop.solid.toFixed(3), (23 / 31).toFixed(3));
  assert.equal(shop.ratio.toFixed(3), (13400 / 12000).toFixed(3));
  assert.equal(shop.ahead.toFixed(3), (13400 / 12000 - 23 / 31).toFixed(3));
  assert.equal(groc.ahead, 0);
});

test('verdict names the gap in words', () => {
  assert.deepEqual(rulerData(overview).verdict, { kind: 'ahead', text: '£23 ahead of pace' });
  const over = rulerData({ ...overview, left: -500 });
  assert.equal(over.verdict.kind, 'over');
});

test('lines name the worst category and compare with last month', () => {
  const d = rulerData(overview);
  assert.equal(d.lines[0], 'Shopping is £14 over its budget');
  assert.match(d.lines[1], /£71 more.*same days last month/);
});

test('no budgets set gives a neutral verdict and no pace claims', () => {
  const d = rulerData({ ...overview, budget: 0, left: 0, pace: 0, categories: [cat('Misc', 0, 300, 0)] } as Overview);
  assert.equal(d.verdict.text, 'No budgets set');
  assert.equal(d.bands[0].state, 'none');
  assert.equal(d.bands[0].solid, 0);
  assert.match(d.lines[0], /Set a budget for each category/);
});

test('overspend shows the amount over and ranks an over-budget category above a pacier one', () => {
  const d = rulerData({
    ...overview, left: -5000, daysLeft: 9,
    categories: [cat('Groceries', 40000, 39000, 5000), cat('Shopping', 12000, 12500, 100)],
  } as Overview);
  assert.equal(d.big, 5000);
  assert.equal(d.headline, 'over budget, 9 days to go');
  assert.equal(d.lines[0], 'Shopping is £5 over its budget');
});

test('gaps under £1 count as on pace', () => {
  assert.equal(rulerData({ ...overview, pace: 40 }).verdict.text, 'On pace');
});

test('a finished month has no days left and a full-length ruler', () => {
  const d = rulerData({ ...overview, month: '2026-11', daysLeft: 0 });
  assert.equal(d.daysInMonth, 30);
  assert.equal(d.frac, 1);
  assert.equal(d.headline, 'left this month');
});

test('weekly allowance is the monthly budget x 7 / days in month, Monday to Sunday', () => {
  const report = {
    previous: 9000,
    total: 11900,
    categories: [
      { ...cat('Groceries', 40000, 6100, 0) },
      { ...cat('Eating out', 15000, 5800, 0) },
    ],
  } as unknown as Report;
  // Wednesday 23 Dec 2026: day 3 of the week, 5 days left including today.
  const w = weekOverview(overview, report, '2026-12-23');
  assert.equal(w.categories[0].budget, Math.round((40000 * 7) / 31));
  assert.equal(w.budget, Math.round((40000 * 7) / 31) + Math.round((15000 * 7) / 31));
  assert.equal(w.daysLeft, 5);
  assert.equal(w.spent, 11900);
  assert.equal(w.left, w.budget - 11900);
  const d = rulerData(w, 'week');
  assert.equal(d.daysInMonth, 7);
  assert.equal(d.day, 3);
  assert.match(d.lines.at(-1) ?? '', /last week/);
});

test('week starts on Monday, also for a Sunday and a week across two months', () => {
  assert.equal(weekStart('2026-12-21'), '2026-12-21');
  assert.equal(weekStart('2026-12-27'), '2026-12-21');
  assert.equal(weekStart('2026-12-01'), '2026-11-30');
  const report = { previous: 0, total: 5000, categories: [cat('Groceries', 31000, 3000, 0)] } as unknown as Report;
  const mon = weekOverview(overview, report, '2026-12-21');
  assert.equal(mon.daysLeft, 7);
  const sun = weekOverview(overview, report, '2026-12-27');
  assert.equal(sun.daysLeft, 1);
  assert.equal(sun.spent, 5000);
});

test('band height grows with the budget, with a floor', () => {
  const [shop, eat, groc] = rulerData(overview).bands;
  assert.equal(groc.height, 24 + 400 * 0.2);
  assert.equal(eat.height, 24 + 150 * 0.2);
  assert.equal(shop.height, 48);
});

test('with no budgets Home says what was spent, never over budget', () => {
  const d = rulerData({ ...overview, budget: 0, left: -66100, pace: 0, categories: overview.categories.map((c) => ({ ...c, budget: 0, left: -c.spent })) } as Overview);
  assert.equal(d.big, 66100);
  assert.equal(d.headline, 'spent this month');
  assert.ok(d.bands.every((b) => b.state === 'none' && b.ratio === 0));
});

test('weekly safe amount uses only the report reservation', () => {
  const report = { total: 1000, reserved: 500, categories: [cat('Food', 31000, 1000, 0)] } as unknown as Report;
  const week = weekOverview({ ...overview, reserved: 900 }, report, '2026-12-23');
  assert.deepEqual([week.reserved, week.left, week.safeToday], [500, 5500, 1100]);
});
