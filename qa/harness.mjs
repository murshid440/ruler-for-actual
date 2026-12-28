import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

export const project = fileURLToPath(new URL('../', import.meta.url));
export const token = () => randomBytes(32).toString('base64url');

export async function freePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}
export async function child(t, entry, { cwd, env, args = [] }) {
  const proc = spawn(process.execPath, [entry, ...args], { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  for (const channel of [proc.stdout, proc.stderr]) channel.on('data', chunk => logs = (logs + chunk.toString()).slice(-5000));
  proc.logs = () => logs;
  t.after(async () => {
    if (proc.exitCode == null && proc.signalCode == null) {
      const done = once(proc, 'exit');
      proc.kill();
      const timeout = setTimeout(() => { if (proc.exitCode == null && proc.signalCode == null) proc.kill('SIGKILL'); }, 3000);
      try { await done; } finally { clearTimeout(timeout); }
    }
  });
  return proc;
}
export async function ready(url, proc) {
  for (let n = 0; n < 150; n += 1) {
    if (proc.exitCode != null || proc.signalCode != null) break;
    try { if ((await fetch(url, { signal: AbortSignal.timeout(500) })).ok) return; } catch {}
    await delay(100);
  }
  throw Error(`Service not ready: ${url}\n${proc.logs()}`);
}
