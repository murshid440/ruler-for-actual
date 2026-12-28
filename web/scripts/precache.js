import { withFontNotice } from './font-notice.js';
// Cache the static shell only. No auth, API, dynamic navigation or money responses.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
writeFileSync('dist/index.html', withFontNotice(readFileSync('dist/index.html', 'utf8')));
const names = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== 'sw.js')
  .map((f) => f.parentPath.replace(/^dist/, '') + '/' + f.name)
  .sort();
const digest = createHash('sha256');
for (const name of names) digest.update(name).update(readFileSync('dist' + name));
const worker = readFileSync('scripts/shell-worker.js', 'utf8');
writeFileSync(
  'dist/sw.js',
  'const CACHE="ruler-' +
    digest.update(worker).digest('hex').slice(0, 16) +
    '", SHELL=' +
    JSON.stringify(names) +
    ';\n' +
    worker,
);
