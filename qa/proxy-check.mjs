import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';

const { PROXY_BASE_URL, PROXY_USER: user, PROXY_PASSWORD: password } = process.env;
const base = URL.parse(PROXY_BASE_URL);
if (!base || base.protocol !== 'https:' || base.href !== base.origin + '/' ||
    !user || user.includes(':') || !password) {
  console.error('FAIL Set PROXY_BASE_URL (HTTPS origin), PROXY_USER and PROXY_PASSWORD.');
  process.exit(1);
}

// Demo mode ignores identity. Observe the actual upstream request on loopback,
// then read just the requested sample page without forwarding credentials.
const demo = process.argv.includes('--demo');
const probe = randomUUID();
let verified = false;
async function observeDemo() {
  const server = createServer(async (req, res) => {
    if (req.method !== 'GET' || !['/', '/api/drafts', '/?probe=' + probe].includes(req.url) ||
        req.headers.host !== base.host || req.headers['x-ruler-user'] !== user ||
        req.headers.authorization) {
      return res.writeHead(403).end();
    }
    if (req.url === '/?probe=' + probe) verified = true;
    try {
      const upstream = await fetch('http://127.0.0.1:3002' + req.url, {
        redirect: 'manual', signal: AbortSignal.timeout(5000),
      });
      const body = await upstream.text();
      res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') }).end(body);
    } catch {
      res.writeHead(502).end();
    }
  });
  server.listen(3000, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

const auth = value => ({ Authorization: 'Basic ' + Buffer.from(user + ':' + value).toString('base64') });
const signedIn = auth(password);
const app = (response, body) => response.status === 200 &&
  response.headers.get('content-type')?.includes('text/html') &&
  body.includes('<div id="app">') && body.includes('<title>Ruler</title>');

async function check(name, path, headers, accept) {
  try {
    const response = await fetch(new URL(path, base), {
      headers, redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    if (!accept(response, await response.text())) throw Error('HTTP ' + response.status);
    console.log('PASS ' + name);
  } catch (error) {
    console.error('FAIL ' + name + ' (' + error.message + ')');
    process.exitCode = 1;
  }
}

// The gateway can return its own 401 on API routes. Require Caddy's challenge.
const unauthorized = response => response.status === 401 &&
  /^Basic\b/i.test(response.headers.get('www-authenticate') ?? '');
const server = demo ? await observeDemo() : null;
try {
  await check('signed out on /', '/', {}, unauthorized);
  await check('signed out on /api/drafts', '/api/drafts', {}, unauthorized);
  await check('forged owner while signed out', '/', { 'X-Ruler-User': user }, unauthorized);
  await check('signed in gets the app', '/', signedIn, app);
  await check('client identity replaced', '/?probe=' + probe, {
    ...signedIn, 'X-Ruler-User': user === 'forged' ? 'other' : 'forged',
  }, (response, body) => app(response, body) && (!demo || verified));
  await check('wrong password', '/', auth(randomUUID()), unauthorized);
} finally {
  server?.close();
}
