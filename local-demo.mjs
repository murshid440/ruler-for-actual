#!/usr/bin/env node
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp, rm, access } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';

const root = fileURLToPath(new URL('./', import.meta.url));
const gatewayPort = Number(process.env.RULER_DEMO_PORT ?? 3000);
const procs = [];
let home;
let closing;
const ephemeralKey = () => randomBytes(32).toString('base64url');

function isRunning(p) { return p.exitCode === null && p.signalCode === null; }

async function clean() {
  if (!closing) closing = (async () => {
    for (const p of procs) if (isRunning(p)) p.kill('SIGTERM');
    for (const p of procs) {
      if (!isRunning(p)) continue;
      const timer = setTimeout(() => { if (isRunning(p)) p.kill('SIGKILL'); }, 4000);
      try { await once(p, 'exit'); } catch {} finally { clearTimeout(timer); }
    }
    if (home) await rm(home, { recursive: true, force: true });
  })();
  return closing;
}

for (const sig of ['SIGINT','SIGTERM']) process.on(sig, async () => {
  process.exitCode = 0;
  await clean();
});

async function start(directory, path, variables, args = []) {
  const p = spawn(process.execPath, [resolve(root, directory, path), ...args], {
    cwd: join(root, directory),
    stdio: ['ignore','inherit','inherit'],
    env: { PATH: process.env.PATH, NODE_ENV: 'production', ...variables },
  });
  procs.push(p);
  await once(p, 'spawn');
  return p;
}

async function ready(proc, url) {
  for (let i = 0; i < 70 && isRunning(proc) && !closing; i++) {
    try { if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return; } catch {}
    await delay(150);
  }
  throw Error('One of the local demo services did not start. Read the log above.');
}

async function main() {
  if (!Number.isInteger(gatewayPort) || gatewayPort < 1024 || gatewayPort > 65535) throw Error('RULER_DEMO_PORT must be between 1024 and 65535.');
  for (const file of ['ledger/dist/index.js','web/dist/index.html','gateway/node_modules/fastify/package.json']) {
    await access(join(root, file)).catch(() => { throw Error('Build web and ledger and install gateway dependencies first. See docs/setup.md.'); });
  }
  const localhost = '127.0.0.1';
  const listener = createServer();
  listener.listen(0, localhost);
  await once(listener, 'listening');
  const ledgerPort = listener.address().port;
  await new Promise((resolveClose, reject) => listener.close(error => error ? reject(error) : resolveClose()));
  home = await mkdtemp(join(tmpdir(), 'ruler-local-demo-'));
  const appToken = ephemeralKey();
  const ledgerOrigin = `http://${localhost}:${ledgerPort}`;
  const origin = `http://${localhost}:${gatewayPort}`;
  const ledger = await start('ledger', 'dist/index.js', {
    LEDGER_MODE:'demo', HOST:localhost, PORT:`${ledgerPort}`, DATA_DIR:join(home,'ledger'),
    APP_TOKEN:appToken, PROPOSAL_TOKEN:ephemeralKey(), CONFIRM_TOKEN:ephemeralKey(),
  });
  await ready(ledger, ledgerOrigin+'/healthz');
  let potsSocket = '';
  if (process.env.RULER_DEMO_POTS === '1') {
    potsSocket = join(home, 'pots.sock');
    await start('qa', 'fake-pots.mjs', {}, [potsSocket]);
    await delay(300);
  }
  await mkdir(join(home, 'gateway'), { mode: 0o700 });
  const gateway = await start('gateway', 'src/server.mjs', {
    WEB_MODE:'demo', HOST:localhost, PORT:`${gatewayPort}`, DATA_DIR:join(home,'gateway'),
    PUBLIC_ORIGIN:origin, LEDGER_URL:ledgerOrigin, APP_TOKEN:appToken, ...(potsSocket ? {POTS_SOCKET:potsSocket} : {}),
  });
  await ready(gateway, origin+'/auth/status');
  console.log('Open ' + origin + ' in the browser on this computer. This is disposable sample data. Press Ctrl+C to stop.');
  await Promise.race(procs.filter(isRunning).map(p => once(p, 'exit')));
  if (!closing) throw Error('A demo service stopped.');
}

try { await main(); }
catch (e) { if (!closing) { console.error(e.message); process.exitCode = 1; } }
finally { await clean(); }
