import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer as createHttps } from 'node:https';
import { createServer, request as proxyRequest } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seed } from '../ledger/dist/demo.js';
import { Store } from '../ledger/dist/store.js';
import { View } from '../ledger/dist/view.js';
import { chromium } from 'playwright-core';
import { child, freePort, project, token } from './harness.mjs';

test('pair, sign out and sign back in with a real WebAuthn ceremony and a test authenticator', { timeout: 45_000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ruler-passkey-qa-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const gatewayPort = await freePort();
  const edgePort = await freePort();
  const testHost = 'ruler.localhost';
  const origin = `https://${testHost}:${edgePort}`;
  const owner = 'sample-owner';
  const state = join(dir, 'gateway');
  const web = join(project, 'web/dist');
  // Supply synthetic post-login reads while the gateway performs real authentication.
  const store = new Store(':memory:', 'test');
  t.after(() => store.close());
  const view = new View(seed(), store, false);
  const reads = new Map([
    ['/healthz', { ok: true, demo: false }],
    ['/api/bootstrap', view.bootstrap()],
    ['/api/overview', view.overview()],
    ['/api/drafts', { items: [] }],
  ]);
  const ledger = createServer((req, res) => {
    const data = reads.get(req.url);
    res.writeHead(data ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data ?? {}));
  });
  await new Promise(resolve => ledger.listen(0, '127.0.0.1', resolve));
  t.after(() => { ledger.closeAllConnections(); ledger.close(); });
  const management = execFileSync(process.execPath, ['src/manage.mjs', 'enrol'], {
    cwd: join(project, 'gateway'), env: { ...process.env, DATA_DIR: state }, encoding: 'utf8',
  });
  const code = management.trim().split(/\s+/).at(-1);
  assert.ok(code.length >= 12, 'local CLI issued a one-time code');
  const gateway = await child(t, join(project, 'gateway/src/server.mjs'), { cwd: join(project, 'gateway'), env: {
    WEB_MODE: 'actual', PUBLIC_ORIGIN: origin, RULER_OWNER: owner,
    HOST: '127.0.0.1', PORT: '' + gatewayPort, LEDGER_URL: 'http://127.0.0.1:' + ledger.address().port,
    APP_TOKEN: token(), DATA_DIR: state, WEB_DIST: web,
  }});
  const key = join(dir, 'key.pem'); const cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey','rsa:2048','-nodes','-days','1',
    '-subj', `/CN=${testHost}`, '-addext', `subjectAltName=DNS:${testHost}`, '-keyout', key, '-out', cert],
    { stdio: 'ignore' });
  const edge = createHttps({ key: await readFile(key), cert: await readFile(cert) }, (req, res) => {
    const upstream = proxyRequest({ host: '127.0.0.1', port: gatewayPort, path: req.url, method: req.method,
      // In this isolated integration fixture only, emulate the trusted local edge's verified owner context.
      headers: { ...req.headers, 'x-ruler-user': owner },
    }, upstreamRes => {
      res.writeHead(upstreamRes.statusCode, upstreamRes.headers);
      upstreamRes.pipe(res);
    });
    upstream.on('error', () => { res.writeHead(503); res.end(); });
    req.pipe(upstream);
  });
  await new Promise(resolve => edge.listen(edgePort, '127.0.0.1', resolve));
  t.after(() => { edge.closeAllConnections(); edge.close(); });
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: [`--host-resolver-rules=MAP ${testHost} 127.0.0.1`, '--ignore-certificate-errors', '--no-proxy-server'],
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  }});
  let status;
  for (let n = 0; n < 10; n += 1) {
    status = await page.goto(origin);
    if (status?.ok()) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(status?.status(), 200, gateway.logs());
  // Ask from the page: Node cannot resolve *.localhost on every system.
  const readStatus = () => page.evaluate(() => fetch('/auth/status').then(r => r.json()));
  const setup = page.getByLabel('One-time setup code');
  await setup.fill(code);
  const initial = await readStatus();
  assert.equal(initial.registered, false);
  assert.equal(initial.authenticated, false);
  assert.equal(await page.evaluate(() => fetch('/api/bootstrap').then(r => r.status)), 401);
  await page.getByRole('button', { name: 'Create passkey' }).click();
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await page.locator('.moretoggle').click();
  await settings.click();
  const afterRegistration = await readStatus();
  assert.equal(afterRegistration.authenticated, true);
  await page.getByRole('button', { name: 'Sign out' }).click();
  const login = page.getByRole('button', { name: 'Use passkey' });
  await login.waitFor();
  const afterLogout = await readStatus();
  assert.equal(afterLogout.authenticated, false);
  assert.equal(afterLogout.registered, true);
  await login.click();
  await page.getByRole('navigation', { name: 'Main' }).waitFor();
  const afterLogin = await readStatus();
  assert.equal(afterLogin.authenticated, true);
  assert.notEqual(afterRegistration.csrf, afterLogin.csrf);
  assert.ok((await context.cookies()).some(cookie => cookie.name === '__Host-ruler' && cookie.secure && cookie.httpOnly));
});
