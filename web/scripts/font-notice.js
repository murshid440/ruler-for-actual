import { readFileSync } from 'node:fs';

// Keep the OFL with the font even when the standalone HTML is copied by itself.
export function withFontNotice(html) {
  const licence = readFileSync(new URL('../Manrope-LICENSE.txt', import.meta.url), 'utf8');
  const text = licence.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return html.replace('</body>', () => `<template id="manrope-licence"><pre>${text}</pre></template>\n  </body>`);
}
