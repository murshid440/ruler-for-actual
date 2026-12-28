import { withFontNotice } from './font-notice.js';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// A JS entry avoids HTML preload tags and the modulepreload network polyfill.
const demo = resolve('src/demo.ts');
const result = await build({
  configFile: false,
  mode: 'demo',
  envDir: false,
  plugins: [svelte()],
  resolve: { alias: { './api': demo, './offline': demo } },
  build: {
    target: 'safari16',
    write: false,
    copyPublicDir: false,
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: () => true,
    rolldownOptions: { input: resolve('src/main.ts') },
  },
});
const output = [result].flat().flatMap(r => r.output);
const js = output.find(item => item.type === 'chunk' && item.isEntry);
const css = output.find(item => item.fileName.endsWith('.css'));
if (!js || !css || output.length !== 2 || js.imports.length || js.dynamicImports.length ||
    !String(css.source).includes('data:') || !Object.hasOwn(js.modules, demo) ||
    ['src/api.ts', 'src/offline.ts'].some(path => Object.hasOwn(js.modules, resolve(path)))) {
  throw new Error('Expected only standalone JavaScript and CSS with embedded fonts and sample API');
}
const icon = (await readFile('public/icon.svg')).toString('base64');
const demoCss = await readFile('src/demo.css', 'utf8');
const html = (await readFile('index.html', 'utf8'))
  .replace(/    <link .*\n/g, '')
  .replace('<title>Ruler</title>', () => `<title>Ruler · Sample data</title>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'">
    <link rel="icon" href="data:image/svg+xml;base64,${icon}">
    <style>${css.source}${demoCss}</style>`)
  .replace('<script type="module" src="/src/main.ts"></script>', () =>
    `<script type="module">${js.code.replace(/<\/script/gi, '<\\/script')}</script>`);
await mkdir('demo-dist', { recursive: true });
await writeFile('demo-dist/ruler-demo.html', withFontNotice(html));
