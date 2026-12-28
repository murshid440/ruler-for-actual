import test from 'node:test';
import assert from 'node:assert/strict';
import { wealth } from '../src/networth.ts';

const a = (name: string, balance: number, gift = false) => ({ id: name, name, balance, gift, cash: false });

test('adds accounts and gifts once', () => {
  const w = wealth([a('Main', 100000), a('Fern', 2500, true)], null);
  assert.deepEqual(w, { total: 102500, cash: 100000, gifts: 2500, earmarked: null, free: null });
});

test('pots are shown, never added on top', () => {
  const w = wealth([a('Main', 100000)], 40000);
  assert.equal(w.total, 100000);
  assert.equal(w.earmarked, 40000);
  assert.equal(w.free, 60000);
});

