import type { Category, Overview, Report } from './types';
import { money, delta, categoryName } from './format.ts';

export type RulerBand = {
  c: Category;
  solid: number;
  ahead: number;
  /** spent / budget, not capped: above 1 the band runs past the end of the period */
  ratio: number;
  /** band height in px, taller for bigger budgets */
  height: number;
  state: 'over' | 'ahead' | 'ok' | 'none';
  label: string;
};
export type RulerData = {
  unit: 'month' | 'week';
  daysInMonth: number;
  day: number;
  frac: number;
  bands: RulerBand[];
  verdict: { kind: 'over' | 'ahead' | 'ok'; text: string };
  headline: string;
  big: number;
  lines: string[];
};

export function weekStart(today: string) {
  const d = new Date(today + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Weekly allowance = monthly budget x 7 / days in that month, Monday to Sunday.
export function weekOverview(o: Overview, r: Report, today: string): Overview {
  const monthDays = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  const dow = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const frac = (dow + 1) / 7;
  const categories = r.categories
    .filter((c) => !c.income && !c.fixed)
    .map((c) => {
      const budget = Math.round((c.budget * 7) / monthDays);
      return { ...c, budget, left: budget - c.spent, pace: c.spent - Math.round(budget * frac) };
    });
  const budget = categories.reduce((a, c) => a + c.budget, 0);
  // Same definition as r.previous: every everyday category, not only budgeted ones.
  const spent = r.total;
  const reserved = r.reserved ?? 0;
  const left = budget - spent - reserved;
  const daysLeft = 6 - dow + 1;
  return {
    ...o,
    categories,
    budget,
    spent,
    reserved,
    left,
    daysLeft,
    safeToday: left > 0 ? Math.floor(left / daysLeft) : 0,
    pace: spent - Math.round(budget * frac),
    previous: r.previous,
  };
}

export function rulerData(o: Overview, unit: 'month' | 'week' = 'month'): RulerData {
  const daysInMonth =
    unit === 'week' ? 7 : new Date(Date.UTC(Number(o.month.slice(0, 4)), Number(o.month.slice(5, 7)), 0)).getUTCDate();
  const day = o.daysLeft ? Math.min(daysInMonth, daysInMonth - o.daysLeft + 1) : daysInMonth;
  const frac = day / daysInMonth;
  const bands = o.categories
    .filter((c) => !c.income && !c.fixed && (c.budget > 0 || c.spent > 0))
    .map((c): RulerBand => {
      if (c.budget <= 0)
        return { c, solid: 0, ahead: 0, ratio: 0, height: 46, state: 'none', label: money(c.spent) + ' spent · no budget' };
      const used = Math.min(c.spent / c.budget, 1);
      const state = c.spent > c.budget ? 'over' : c.pace >= 100 ? 'ahead' : 'ok';
      const label =
        c.spent > c.budget
          ? money(c.spent - c.budget) + ' over ' + money(c.budget)
          : money(c.budget - c.spent) + ' left of ' + money(c.budget);
      const ratio = c.spent / c.budget;
      return { c, solid: Math.min(used, frac), ahead: Math.max(0, ratio - frac), ratio, height: Math.max(46, 24 + (c.budget / 100) * 0.2), state, label };
    })
    .sort((a, b) => (a.state === 'none' ? 1 : 0) - (b.state === 'none' ? 1 : 0) || b.c.pace - a.c.pace || b.c.spent - a.c.spent);
  const gap = o.pace;
  const noBudget = o.budget <= 0;
  const verdict = noBudget
    ? { kind: 'ok' as const, text: 'No budgets set' }
    : o.left < 0
      ? { kind: 'over' as const, text: money(-o.left) + ' over budget' }
      : gap >= 100
        ? { kind: 'ahead' as const, text: money(gap) + ' ahead of pace' }
        : gap <= -100
          ? { kind: 'ok' as const, text: money(-gap) + ' under pace' }
          : { kind: 'ok' as const, text: 'On pace' };
  const worst =
    bands.filter((b) => b.state === 'over').sort((x, y) => y.c.spent - y.c.budget - (x.c.spent - x.c.budget))[0] ??
    bands.find((b) => b.state === 'ahead');
  const lines: string[] = [];
  if (noBudget) lines.push('Set a budget for each category to track pace');
  else if (worst)
    lines.push(
      worst.state === 'over'
        ? categoryName(worst.c.name) + ' is ' + money(worst.c.spent - worst.c.budget) + ' over its budget'
        : categoryName(worst.c.name) + ' is ' + money(worst.c.pace) + ' ahead of pace',
    );
  else lines.push('Every everyday budget is on pace');
  if (o.previous > 0)
    lines.push(delta(o.spent, o.previous) + ' vs the same days last ' + (unit === 'week' ? 'week' : 'month'));
  const tail = o.left < 0 ? 'over budget' : 'left';
  return {
    unit,
    daysInMonth,
    day,
    frac,
    bands,
    verdict,
    big: noBudget ? o.spent : Math.abs(o.left),
    headline: noBudget
      ? 'spent this ' + (unit === 'week' ? 'week' : 'month')
      : o.daysLeft
      ? tail + (o.left < 0 ? ', ' : ' for ') + o.daysLeft + (o.daysLeft === 1 ? ' day' : ' days') + (o.left < 0 ? ' to go' : '')
      : tail + (unit === 'week' ? ' this week' : ' this month'),
    lines,
  };
}
