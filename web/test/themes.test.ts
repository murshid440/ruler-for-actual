import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themes, paletteFor } from '../src/themes.ts';

test('all five device choices round trip', () => {
  assert.deepEqual(themes.map(t => t.id), ['teal', 'classic', 'midnight', 'paper', 'gold']);
  for (const { id } of themes) assert.equal(paletteFor(id), id);
});
test('missing and unknown choices use Teal', () => {
  for (const value of [undefined, null, '', 'blue', 'constructor']) assert.equal(paletteFor(value), 'teal');
});
