import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
for (const part of ['web', 'gateway', 'ledger', 'qa']) {
  const manifest = JSON.parse(read(part + '/package.json'));
  const locked = JSON.parse(read(part + '/package-lock.json')).packages;
  const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  if (part === 'ledger') names.push('@actual-app/core', '@actual-app/crdt');
  for (const name of names) {
    const path = 'node_modules/' + name;
    const pkg = JSON.parse(read(part + '/' + path + '/package.json'));
    assert.equal(pkg.name, name);
    assert.equal(pkg.version, locked[path].version, name);
    assert.equal(pkg.license, locked[path].license, name);
  }
}
const font = 'web/node_modules/@fontsource-variable/manrope/';
assert.equal(read('web/Manrope-LICENSE.txt'), read(font + 'LICENSE'));
assert.ok(read('web/src/app.css').includes('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'));
