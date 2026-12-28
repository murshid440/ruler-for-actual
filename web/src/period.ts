import { writable } from 'svelte/store';

// Month or week on the Ruler home. The switch lives in the page header, the Ruler reads it.
const start = (): 'month' | 'week' => {
  try {
    return localStorage.getItem('ruler-period') === 'week' ? 'week' : 'month';
  } catch {
    return 'month';
  }
};
export const period = writable<'month' | 'week'>(start());
period.subscribe((value) => {
  try {
    localStorage.setItem('ruler-period', value);
  } catch {}
});

// What sits under the pace chart on Home: thin bars or the coloured Ruler bands.
const startBelow = (): 'bars' | 'bands' => {
  try {
    return localStorage.getItem('ruler-home-below') === 'bands' ? 'bands' : 'bars';
  } catch {
    return 'bars';
  }
};
export const below = writable<'bars' | 'bands'>(startBelow());
below.subscribe((value) => {
  try {
    localStorage.setItem('ruler-home-below', value);
  } catch {}
});
