import test from 'node:test';
import assert from 'node:assert/strict';
import { ringFraction, overClaimed, statusLine, toPence, createProposal, moneyProposal, relocateProposal, sampleTransfers, demoView } from '../src/pots.ts';

const fmt = (n: number) => '£' + (n / 100).toFixed(0);
const v = demoView('2026-12-23');

test('amounts typed as pounds become pence and bad input is refused', () => {
  assert.equal(toPence('25'), 2500);
  assert.equal(toPence('£1,250.5'), 125050);
  for (const bad of ['', '0', '-5', '1.234', 'abc']) assert.throws(() => toPence(bad), bad);
});

test('only the name is required to create a pot', () => {
  assert.deepEqual(createProposal({ name: ' Hajj ', target: '', deadline: '', monthly: '' }), { action: 'create', name: 'Hajj' });
  assert.deepEqual(createProposal({ name: 'A', target: '4500', deadline: '2027-04-15', monthly: '300' }),
    { action: 'create', name: 'A', target: 450000, deadline: '2027-04-15', monthly: 30000 });
  assert.throws(() => createProposal({ name: '', target: '', deadline: '', monthly: '' }));
  assert.throws(() => createProposal({ name: 'A', target: '', deadline: '15/04/2027', monthly: '' }));
});

test('add, take and move proposals', () => {
  assert.deepEqual(moneyProposal('add', 'adventure', '50', 'Savings'), { action: 'add', amount: 5000, place: 'Savings', pot: 'adventure' });
  assert.deepEqual(moneyProposal('move', 'adventure', '10', 'Savings', 'travel'), { action: 'move', amount: 1000, place: 'Savings', from: 'adventure', to: 'travel' });
  assert.throws(() => moneyProposal('move', 'adventure', '10', 'Savings', 'adventure'));
  assert.throws(() => moneyProposal('add', 'adventure', '10', ''));
});

test('ring handles null targets and clamps', () => {
  assert.equal(ringFraction({ ...v.pots[0], target: null }), 0);
  assert.equal(ringFraction({ ...v.pots[0], saved: 999999999 }), 1);
});

test('status line covers each status; null needed_monthly is safe', () => {
  assert.equal(statusLine(v.pots[0], fmt), '£476 a month needed · behind');
  assert.equal(statusLine({ ...v.pots[0], needed_monthly: null }, fmt), 'behind');
  assert.equal(statusLine(v.pots[1], fmt), 'Saving, no goal date');
  assert.equal(statusLine(v.pots[2], fmt), 'Goal reached');
});

test('places where pots claim more than the account holds are flagged', () => {
  assert.deepEqual(overClaimed(v.places).map((p) => p.place), ['Reserve']);
});

test('changing where a pot is held becomes a same-pot move to the new place', () => {
  assert.deepEqual(relocateProposal('adventure', 'Main', ' Travel ', '500'),
    { action: 'move', from: 'adventure', to: 'adventure', amount: 50000, place: 'Main', to_place: 'Travel' });
  assert.throws(() => relocateProposal('adventure', 'Main', 'main', '5'));
  assert.throws(() => relocateProposal('adventure', 'Main', '', '5'));
});

test('moving the whole pot uses relocate and lists the real transfer', () => {
  const p = relocateProposal('adventure', 'Main', 'Travel', '2120', 212000);
  assert.deepEqual(p, { action: 'relocate', pot: 'adventure', to_place: 'Travel' });
  assert.deepEqual(sampleTransfers(p, 'Main', 212000), [{ from: 'Main', to: 'Travel', amount: 212000, in_actual: null }]);
  assert.deepEqual(sampleTransfers({ action: 'add' }, 'Main', 1), []);
});

import { splitPots, homeText, timeline } from '../src/pots.ts';

test('done pots go to their own section and the rest keep working', () => {
  const s = splitPots(v.pots, ['cash']);
  assert.deepEqual(s.finished.map((p) => p.id), ['cash']);
  assert.equal(s.working.length + s.finished.length, v.pots.length);
  assert.equal(splitPots(v.pots, []).finished.length, 0);
});

test('a pot says where it sits, and says so when it is split', () => {
  const one = v.pots.find((p) => p.held.length === 1)!;
  assert.equal(homeText(one), 'Sits in ' + one.held[0].place);
  const split = v.pots.find((p) => p.held.length > 1)!;
  assert.match(homeText(split), /^Split: /);
});

test('timeline ends at the saved amount and shows removals as drops', () => {
  const p = { ...v.pots[0], saved: 1000, recent: [
    { id: 'b', date: '2026-10-12', amount: -100, opening: false, note: null },
    { id: 'a', date: '2026-06-01', amount: 600, opening: true, note: null },
    { id: 'c', date: '2026-12-01', amount: 500, opening: false, note: null },
  ] };
  const t = timeline(p);
  assert.equal(t.at(-1)!.balance, 1000);
  assert.deepEqual(t.map((x) => x.balance), [0, 600, 500, 1000]);
  assert.ok(t[2].amount < 0);
});

import { journey, journeyTicks, JOURNEY_TODAY, demoView as demo2 } from '../src/pots.ts';
test('journey puts today at 42.6% and sizes the fill to the goal', () => {
  const v = demo2('2026-12-14');
  const adventure = v.pots.find((p) => p.id === 'adventure')!;
  const j = journey(adventure, v.today);
  assert.equal(j.kind, 'dated');
  assert.ok(Math.abs(JOURNEY_TODAY - 0.426) < 0.001);
  if (j.kind === 'dated') {
    assert.ok(j.a >= 0 && j.b <= 1 && j.a < j.b);
    assert.ok(Math.abs(j.fills.reduce((n, f) => n + f.width, 0) - j.f) < 1e-9);
    assert.equal(j.fills.length, 2);
  }
  assert.equal(journey(v.pots.find((p) => p.id === 'emergency')!, v.today).kind, 'goal');
  assert.ok(journeyTicks(v.today).some((t) => t.label));
});

import { journeyStatus } from '../src/pots.ts';
test('journey wording is short and plain', () => {
  const v = demo2('2026-12-14');
  const f = (n: number) => '£' + n / 100;
  assert.equal(journeyStatus(v.pots.find((p) => p.id === 'adventure')!, f).text, 'Behind, 5 months late');
  assert.equal(journeyStatus(v.pots.find((p) => p.id === 'travel')!, f).text, 'On track');
  assert.equal(journeyStatus(v.pots.find((p) => p.id === 'emergency')!, f).text, 'Saving, £1900 to go');
  assert.equal(journeyStatus({ ...v.pots[0], status: 'reached', saved: v.pots[0].target! + 12000 }, f).text, 'Reached, £120 over');
});

import { potChart } from '../src/pots.ts';
test('pot chart has month labels, a removal mark and the road to the goal', () => {
  const v = demo2('2026-12-14');
  const adventure = v.pots.find((p) => p.id === 'adventure')!;
  const far = potChart(adventure, '2026-12-14', 'far', (n) => '£' + n / 100)!;
  assert.ok(far.months.length >= 4);
  assert.equal(far.cuts.length, 1);
  assert.equal(far.cuts[0].text, '−£100');
  assert.equal(far.open?.label, '£1120 already saved');
  const fin = potChart(adventure, '2026-12-14', 'finish', (n) => '£' + n / 100)!;
  assert.ok(fin.line && fin.plan && fin.late);
  assert.equal(potChart({ ...adventure, recent: [] }, '2026-12-14', 'far', String), null);
});

import { whatIf, schedule, tipFacts } from '../src/pots.ts';
test('what-if finish month, schedule line and tip facts', () => {
  const v = demo2('2026-12-14');
  const adventure = v.pots.find((p) => p.id === 'adventure')!;
  const w = whatIf(adventure, 30000, '2026-12-14')!;
  assert.equal(w.months, 8);
  assert.equal(w.when, '2027-08');
  assert.equal(w.late, 4);
  assert.equal(whatIf(adventure, 0, '2026-12-14'), null);
  const sc = schedule(adventure, '2026-12-14')!;
  assert.ok(sc.share > 0.3 && sc.share < 0.9);
  assert.equal(schedule({ ...adventure, deadline: null }, '2026-12-14'), null);
  const f = tipFacts({ kind: 'pace', text: 't', amount: 19300, pot: 'Adventure' }, v, (n) => '£' + n / 100);
  assert.deepEqual(f.facts.map((x) => x[0]), ['Needs a month', 'You average', 'Gap']);
});
