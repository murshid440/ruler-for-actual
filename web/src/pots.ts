// Savings pots, in the shape the pots service returns from /view.
// All amounts are integer pence. A pot is an earmark over money that already sits somewhere.
export type Status = 'saving' | 'new' | 'on track' | 'behind' | 'overdue' | 'reached';
export type Pot = {
  id: string;
  name: string;
  target: number | null;
  deadline: string | null;
  protected: boolean;
  saved: number;
  held: { place: string; amount: number }[];
  percent: number | null;
  status: Status;
  added_this_month: number;
  needed_monthly: number | null;
  still_needed_this_month: number | null;
  expected_by: string | null;
  months: { month: string; amount: number }[];
  recent: { id: string; date: string; amount: number; opening: boolean; note: string | null }[];
};
export type Place = { place: string; in_actual: boolean; balance: number | null; in_pots: number; unallocated: number | null };
export type Suggestion = { kind: string; text: string; amount: number; pot?: string; place?: string };
export type View = { today: string; total_saved: number; pots: Pot[]; places: Place[]; suggestions: Suggestion[] };
export type Pending = { id: string; action: string; preview: string[]; real_transfers: Transfer[] };
export type Action = 'add' | 'take' | 'move';
export type Proposal = { action: string; [k: string]: unknown };

export const ringFraction = (p: Pot) =>
  p.target && p.target > 0 ? Math.min(1, Math.max(0, p.saved / p.target)) : 0;

export const overClaimed = (places: Place[]) => places.filter((x) => x.unallocated !== null && x.unallocated < 0);

export function statusLine(p: Pot, fmt: (n: number) => string) {
  if (p.status === 'reached') return 'Goal reached';
  if (p.status === 'saving') return 'Saving, no goal date';
  if (p.status === 'new') return 'New, no pace yet';
  const need = p.needed_monthly === null ? '' : fmt(p.needed_monthly) + ' a month needed · ';
  return need + p.status;
}

// Amount typed as pounds -> pence; refuses anything that is not a positive amount.
export function toPence(text: string) {
  const t = text.trim().replace(/^£/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new Error('Enter an amount like 25 or 25.50');
  const pence = Math.round(Number(t) * 100);
  if (pence <= 0) throw new Error('Enter an amount above zero');
  return pence;
}

export function createProposal(f: { name: string; target: string; deadline: string; monthly: string }): Proposal {
  const name = f.name.trim();
  if (!name) throw new Error('Give the pot a name');
  if (f.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(f.deadline)) throw new Error('Use a date like 2027-04-15, or leave it empty');
  const p: Proposal = { action: 'create', name: name.slice(0, 40) };
  if (f.target.trim()) p.target = toPence(f.target);
  if (f.deadline) p.deadline = f.deadline;
  if (f.monthly.trim()) p.monthly = toPence(f.monthly);
  return p;
}

export function moneyProposal(action: Action, pot: string, amount: string, place: string, to?: string, toPlace?: string): Proposal {
  if (!place) throw new Error('Choose where the money is held');
  const p: Proposal = { action, amount: toPence(amount), place };
  if (action === 'move') {
    if (!to || to === pot) throw new Error('Choose another pot to move to');
    return { ...p, from: pot, to, ...(toPlace ? { to_place: toPlace } : {}) };
  }
  return { ...p, pot };
}

// Change where a pot's money is held. The whole pot uses `relocate`; part of it is a move from the pot to itself.
export function relocateProposal(pot: string, from: string, to: string, amount: string, potSaved?: number): Proposal {
  if (!from || !to) throw new Error('Choose where it is now and where it is going');
  if (from.trim().toLowerCase() === to.trim().toLowerCase()) throw new Error('Choose a different place');
  const pence = toPence(amount);
  const toPlace = to.trim().slice(0, 40);
  if (potSaved !== undefined && pence === potSaved) return { action: 'relocate', pot, to_place: toPlace };
  return { action: 'move', from: pot, to: pot, amount: pence, place: from, to_place: toPlace };
}

export type Transfer = { from: string; to: string; amount: number; in_actual: boolean | null };
// Real money he must move himself. The service returns this on /propose; this stands in for it in sample mode.
export function sampleTransfers(p: Proposal, from: string, saved: number): Transfer[] {
  if (p.action !== 'relocate' && !(p.action === 'move' && p.from === p.to)) return [];
  return [{ from, to: String(p.to_place), amount: p.action === 'relocate' ? saved : Number(p.amount), in_actual: null }];
}

export function demoView(today: string): View {
  const y = Number(today.slice(0, 4));
  const mon = (back: number) => new Date(Date.UTC(y, Number(today.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 7);
  const run = (a: number[]) => a.map((amount, i) => ({ month: mon(a.length - 1 - i), amount }));
  const pot = (o: Partial<Pot> & Pick<Pot, 'id' | 'name' | 'saved' | 'held' | 'status' | 'months'>): Pot => ({
    target: null, deadline: null, protected: false, percent: null, added_this_month: 0, needed_monthly: null,
    still_needed_this_month: null, expected_by: null, recent: [], ...o,
  });
  const pots = [
    pot({ id: 'adventure', name: 'Adventure', target: 450000, deadline: `${y + 1}-04-15`, saved: 212000, percent: 47,
      held: [{ place: 'Main', amount: 180000 }, { place: 'Cash', amount: 32000 }],
      status: 'behind', added_this_month: 0, needed_monthly: 47600, still_needed_this_month: 47600, expected_by: `${y + 1}-09`,
      months: run([25000, 30000, 25000, 30000, 25000, 30000]),
      recent: [
        { id: 'r1', date: `${mon(6)}-01`, amount: 112000, opening: true, note: null },
        { id: 'r2', date: `${mon(5)}-01`, amount: 25000, opening: false, note: null },
        { id: 'r3', date: `${mon(4)}-01`, amount: 30000, opening: false, note: null },
        { id: 'r4', date: `${mon(3)}-01`, amount: 25000, opening: false, note: null },
        { id: 'r5', date: `${mon(2)}-12`, amount: -10000, opening: false, note: 'ticket deposit' },
        { id: 'r6', date: `${mon(1)}-01`, amount: 30000, opening: false, note: null },
      ] }),
    pot({ id: 'emergency', name: 'Emergency fund', target: 600000, saved: 410000, percent: 68, protected: true,
      held: [{ place: 'Reserve', amount: 410000 }], status: 'saving', months: run([15000, 15000, 20000, 15000, 15000, 15000]) }),
    pot({ id: 'cash', name: 'Cash at home', target: 100000, saved: 100000, percent: 100,
      held: [{ place: 'Cash', amount: 100000 }], status: 'reached', months: run([0, 0, 0, 0, 0, 0]) }),
    pot({ id: 'travel', name: 'Family trip', target: 250000, deadline: `${y + 1}-08-01`, saved: 40000, percent: 16,
      held: [{ place: 'Main', amount: 40000 }], status: 'on track', added_this_month: 5000, needed_monthly: 17500,
      still_needed_this_month: 12500, expected_by: `${y + 1}-07`, months: run([5000, 0, 5000, 5000, 0, 5000]) }),
  ];
  return {
    today, total_saved: pots.reduce((s, p) => s + p.saved, 0), pots,
    places: [
      { place: 'Main', in_actual: true, balance: 230000, in_pots: 220000, unallocated: 10000 },
      { place: 'Cash', in_actual: false, balance: null, in_pots: 132000, unallocated: null },
      { place: 'Reserve', in_actual: true, balance: 400000, in_pots: 410000, unallocated: -10000 },
      { place: 'Travel', in_actual: true, balance: 15000, in_pots: 0, unallocated: 15000 },
    ],
    suggestions: [{ kind: 'pace', text: 'Adventure needs £476 a month to reach £4,500 by April; the last three months averaged £283.', amount: 19300, pot: 'Adventure' }],
  };
}

// "Done" pots are ones he has chosen to stop working on. The service has no field for it yet, so the choice is kept on this device.
export const splitPots = (pots: Pot[], done: string[]) => ({
  working: pots.filter((p) => !done.includes(p.id)),
  finished: pots.filter((p) => done.includes(p.id)),
});

// Where a pot sits, in words; says so when it is split across places (the exception).
export const homeText = (p: Pot) =>
  p.held.length === 0 ? 'Not placed yet' : p.held.length === 1 ? 'Sits in ' + p.held[0].place : 'Split: ' + p.held.map((h) => h.place).join(' + ');

// Running balance of a pot from its recent entries (oldest first), ending at what is saved now.
export function timeline(p: Pot) {
  const rows = [...p.recent].sort((a, b) => a.date.localeCompare(b.date));
  const net = rows.reduce((a, r) => a + r.amount, 0);
  let balance = p.saved - net;
  const points = [{ date: rows[0]?.date ?? '', balance, amount: 0, opening: false }];
  for (const r of rows) {
    balance += r.amount;
    points.push({ date: r.date, balance, amount: r.amount, opening: r.opening });
  }
  return points;
}

// Journey view: every pot on one shared time line. Today always sits 42.6% across, so the window slides with the date.
const DAY = 86400000;
const ms = (iso: string) => Date.parse(iso.slice(0, 10) + 'T12:00:00Z');
export const JOURNEY_TODAY = 205 / (205 + 276);
export function journey(p: Pot, today: string) {
  const t0 = ms(today), w0 = t0 - 205 * DAY, w1 = t0 + 276 * DAY;
  const x = (iso: string) => (ms(iso) - w0) / (w1 - w0);
  const fills = (left: number, width: number) => {
    let at = left;
    return p.held.filter((h) => h.amount > 0 && p.saved > 0).map((h) => {
      const w = (width * h.amount) / p.saved;
      const out = { place: h.place, left: at, width: w };
      at += w;
      return out;
    });
  };
  const share = p.target ? Math.min(1, Math.max(0, p.saved / p.target)) : 0;
  if (p.target && p.deadline) {
    const first = [...p.recent.map((r) => r.date), ...p.months.filter((m) => m.amount !== 0).map((m) => m.month + '-01')].sort()[0];
    const a = Math.max(0, x(first ?? today)), b = Math.min(1, x(p.deadline)), f = (b - a) * share;
    const e = p.expected_by && p.status !== 'reached' ? x(p.expected_by + '-01') : null;
    return { kind: 'dated' as const, a, b, f, t: JOURNEY_TODAY, ex: e === null ? null : Math.min(1, e), late: e !== null && e > b,
      gap: p.status !== 'reached' && a + f < JOURNEY_TODAY ? { left: a + f, width: Math.min(JOURNEY_TODAY, b) - a - f } : null, fills: fills(a, f) };
  }
  if (p.target) {
    const m = Math.max(p.saved, p.target);
    return { kind: 'goal' as const, post: p.target / m, fills: fills(0, p.saved / m) };
  }
  return { kind: 'open' as const, fills: fills(0, JOURNEY_TODAY) };
}
export function journeyTicks(today: string) {
  const t0 = ms(today), w0 = t0 - 205 * DAY, w1 = t0 + 276 * DAY;
  const d = new Date(w0);
  const out: { at: number; label: string }[] = [];
  const year = new Date(t0).getUTCFullYear();
  for (let m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); m.getTime() < w1; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    const at = (m.getTime() - w0) / (w1 - w0);
    const q = m.getUTCMonth() % 3 === 0;
    out.push({ at, label: q ? m.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) + (m.getUTCFullYear() !== year ? ' ' + m.getUTCFullYear() : '') : '' });
  }
  return out;
}

// Short plain wording for the journey list and pot screen: "Behind, 4 months late", "On track".
export function journeyStatus(p: Pot, fmt: (n: number) => string) {
  const months = (a: string, b: string) => (Number(a.slice(0, 4)) - Number(b.slice(0, 4))) * 12 + Number(a.slice(5, 7)) - Number(b.slice(5, 7));
  switch (p.status) {
    case 'reached': return { tone: 'ok', text: p.target && p.saved > p.target ? 'Reached, ' + fmt(p.saved - p.target) + ' over' : 'Reached' };
    case 'on track': return { tone: 'ok', text: 'On track' };
    case 'behind': {
      const late = p.expected_by && p.deadline ? months(p.expected_by, p.deadline.slice(0, 7)) : 0;
      return { tone: 'warn', text: late > 0 ? 'Behind, ' + late + (late === 1 ? ' month late' : ' months late') : 'Behind' };
    }
    case 'overdue': return { tone: 'warn', text: 'Overdue' };
    case 'new': return { tone: 'mut', text: 'New, no pace yet' };
    default: return { tone: 'mut', text: p.target ? 'Saving, ' + fmt(Math.max(0, p.target - p.saved)) + ' to go' : 'Saving, no target' };
  }
}

// Time-scaled history for the pot screen. "far" = balance steps since the first entry; "finish" = the road to the goal.
export type Chart = {
  sched: { x1: number; y1: number; x2: number; y2: number; label: string } | null;
  area: string; baseY: number; open: { y: number; label: string } | null; todayX: number;
  months: { x: number; label: string }[]; cuts: { x: number; w: number; y: number; h: number; text: string; note: string }[];
  line: string; plan: string; goalY: number | null; goalX: number | null; goalLabel: string; late: boolean;
};
const CW = { l: 8, r: 312, top: 26, base: 150 };
const monthName = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
export function potChart(p: Pot, today: string, mode: 'far' | 'finish', fmt: (n: number) => string): Chart | null {
  const rows = [...p.recent].sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return null;
  const start = ms(rows[0].date), now = Math.max(ms(today), ms(rows[rows.length - 1].date) + DAY);
  const endIso = (p.deadline ?? '') > (p.expected_by ? p.expected_by + '-28' : '') ? p.deadline! : p.expected_by ? p.expected_by + '-28' : p.deadline;
  const end = mode === 'finish' && p.target && endIso ? Math.max(ms(endIso), now + 30 * DAY) : now;
  const x = (t: number) => CW.l + ((CW.r - CW.l) * (t - start)) / Math.max(1, end - start);
  const top = mode === 'finish' && p.target ? Math.max(p.target, p.saved) : 0;
  let bal = p.saved - rows.reduce((a, r) => a + r.amount, 0);
  const steps = rows.map((r) => ({ t: ms(r.date), b: (bal += r.amount), r }));
  const sch = mode === 'far' ? schedule(p, today) : null;
  const max = Math.max(1, top, sch?.balance ?? 0, ...steps.map((q) => q.b));
  const y = (b: number) => CW.base - ((CW.base - CW.top) * Math.max(0, b)) / max;
  let area = 'M' + x(steps[0].t).toFixed(1) + ' ' + y(steps[0].b).toFixed(1);
  for (const q of steps.slice(1)) area += ' H' + x(q.t).toFixed(1) + ' V' + y(q.b).toFixed(1);
  const xNow = x(now);
  area += ' H' + xNow.toFixed(1) + ' V' + CW.base + ' H' + x(start).toFixed(1) + ' Z';
  const cuts = steps.flatMap((q, i) => {
    if (q.r.amount >= 0 || i === 0) return [];
    const nx = steps[i + 1] ? x(steps[i + 1].t) : xNow;
    return [{ x: x(q.t), w: Math.max(6, nx - x(q.t)), y: y(steps[i - 1].b), h: y(q.b) - y(steps[i - 1].b),
      text: '−' + fmt(-q.r.amount), note: q.r.note ?? '' }];
  });
  const months: Chart['months'] = [];
  const d0 = new Date(start); let m = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1);
  while (m <= end) { if (m >= start - 15 * DAY || !months.length) months.push({ x: x(Math.max(m, start)), label: monthName(new Date(m).toISOString()) }); const dd = new Date(m); m = Date.UTC(dd.getUTCFullYear(), dd.getUTCMonth() + 1, 1); }
  const every = Math.ceil(months.length / 7);
  const shown = months.filter((_, i) => i % every === 0);
  const first = rows[0];
  const open = first.opening ? { y: y(first.amount), label: fmt(first.amount) + ' already saved' } : null;
  let line = '', plan = '', goalY: number | null = null, goalX: number | null = null, late = false;
  if (mode === 'finish' && p.target) {
    goalY = y(p.target);
    if (p.expected_by) { line = `M${xNow.toFixed(1)} ${y(p.saved).toFixed(1)} L${x(ms(p.expected_by + '-15')).toFixed(1)} ${goalY.toFixed(1)}`; }
    if (p.deadline) { goalX = x(ms(p.deadline)); plan = `M${xNow.toFixed(1)} ${y(p.saved).toFixed(1)} L${goalX.toFixed(1)} ${goalY.toFixed(1)}`; late = !!p.expected_by && p.expected_by > p.deadline.slice(0, 7); }
  }
  const openBal = rows[0].opening ? rows[0].amount : 0;
  const sched = sch ? { x1: x(start), y1: y(openBal), x2: xNow, y2: y(sch.balance), label: 'On schedule ' + fmt(sch.balance) } : null;
  return { sched, area, baseY: CW.base, open, todayX: xNow, months: shown, cuts, line, plan, goalY, goalX, late,
    goalLabel: p.target ? fmt(p.target) + ' goal' + (p.deadline ? ', ' + new Date(p.deadline + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '') : '' };
}

// Where a pot should be today on a straight line from what it opened with to its goal on its date.
export function schedule(p: Pot, today: string) {
  if (!p.target || !p.deadline) return null;
  const rows = [...p.recent].sort((a, b) => a.date.localeCompare(b.date));
  const start = ms(rows[0]?.date ?? today), end = ms(p.deadline), now = ms(today);
  if (end <= start) return null;
  const open = rows[0]?.opening ? rows[0].amount : 0;
  const frac = Math.min(1, Math.max(0, (now - start) / (end - start)));
  const balance = Math.round(open + (p.target - open) * frac);
  return { frac, balance, share: Math.min(1, balance / p.target) };
}

// "What if I add £X a month": month and year the pot would be finished, and how late against its date.
export function whatIf(p: Pot, monthly: number, today: string) {
  if (!p.target || monthly <= 0) return null;
  const left = Math.max(0, p.target - p.saved);
  const months = Math.ceil(left / monthly);
  const d = new Date(today.slice(0, 7) + '-01T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + months);
  const when = d.toISOString().slice(0, 7);
  const late = p.deadline ? (Number(when.slice(0, 4)) - Number(p.deadline.slice(0, 4))) * 12 + Number(when.slice(5, 7)) - Number(p.deadline.slice(5, 7)) : null;
  return { when, months, late };
}

// One tip as a card: the headline, a label, and three facts. Kinds come from the pots service.
export function tipFacts(s: Suggestion, view: View, fmt: (n: number) => string) {
  const pot = view.pots.find((x) => x.name === s.pot);
  const place = view.places.find((x) => x.place === s.place);
  const avg = (q: Pot) => Math.round(q.months.slice(-3).reduce((a, m) => a + m.amount, 0) / Math.max(1, q.months.slice(-3).length));
  if (s.kind === 'over' && place) {
    const held = place.balance ?? place.in_pots + (place.unallocated ?? 0);
    return { label: place.place + ', needs fixing', facts: [['Pots say', fmt(place.in_pots)], ['Holds', fmt(held)], ['Short by', fmt(s.amount)]] as [string, string][] };
  }
  if ((s.kind === 'pace' || s.kind === 'overdue') && pot) {
    const need = pot.needed_monthly ?? s.amount;
    return { label: pot.name + (s.kind === 'overdue' ? ', past its date' : ', behind its date'), facts: [['Needs a month', fmt(need)], ['You average', fmt(avg(pot))], ['Gap', fmt(Math.max(0, need - avg(pot)))]] as [string, string][] };
  }
  if (s.kind === 'surplus' && pot) return { label: pot.name + ', over target', facts: [['Saved', fmt(pot.saved)], ['Target', fmt(pot.target ?? 0)], ['Extra', fmt(s.amount)]] as [string, string][] };
  return { label: s.place ?? s.pot ?? 'Spending', facts: [['Amount', fmt(s.amount)]] as [string, string][] };
}
