# Setup

Run commands from the repository root. Use Node 24 with npm. Package installation and first-time container builds require access to their registries.

## Demo

For a single HTML file with fictional data and an embedded font, run

```sh
npm --prefix web ci
npm --prefix web run build:demo
```

Open `web/demo-dist/ruler-demo.html` in your browser. Reload to discard budget changes. The sample cannot connect to Actual.

For a disposable gateway and ledger, continue after installing web dependencies.

```sh
npm --prefix web run build
npm --prefix gateway ci
npm --prefix ledger ci
npm --prefix ledger run build
node local-demo.mjs
```

Open the printed loopback URL. Ctrl+C stops both services and clears temporary state. Set `RULER_DEMO_PORT` to a free port from 1024 to 65535 if 3000 is taken. Use `RULER_DEMO_POTS=1 node local-demo.mjs` to include a sample savings service.

The supplied Compose and native setups have no savings service. The Pots screen shows labelled samples there and does not save changes.

Demo mode skips sign-in. Never point a proxy at a demo port. See [deployment](../deploy/README.md) for a persistent local demo.

## Your own Actual budget

Use Docker with Compose 2.30 or newer (for raw env files), a passkey-capable browser and a private HTTPS reverse proxy on the host. Run one ledger per budget. The SDK is pinned to 26.12.0. Use a matching Actual sync server and a synced GBP budget.

Back up Actual. Rehearse with a disposable budget in a separate installation. The ledger binds its state to the server URL and sync ID. Start with fresh volumes and settings for the real budget. Never reuse test state or run two instances against the same budget.

### Prepare the files

1. Run `node deploy/configure.mjs actual` once. It refuses to overwrite `private/actual/`. Keep this directory private. Do not copy [.env.example](../.env.example) into a shared environment or source the files in a shell.
2. In `private/actual/ledger.env`, enter the server URL as reachable **from the container**. Loopback there refers to the ledger itself. Use a trusted HTTPS certificate. Omit embedded credentials, query and fragment. The adapter also permits HTTP for selected local addresses.
3. In Actual, open the synced budget and copy **Settings → Advanced settings → Sync ID** into `ACTUAL_SYNC_ID`. The local file ID is a different value. Fill either `ACTUAL_PASSWORD` or `ACTUAL_API_KEY` (SDK session token). Leave the other empty. Set `ACTUAL_ENCRYPTION_PASSWORD` only if the budget uses end-to-end encryption.
4. Replace the examples in `private/actual/config/ledger.json`. Use IDs or exact names for fixed groups, fixed categories, gift cards, cash accounts and subscriptions. Use empty arrays for unused lists and a whole number from 0 to 100 for the savings goal. Map every gift card for balance protection. Check the [mapping guide](../ledger/README.md#mapping-your-budget). Keep the file readable by the container ledger user inside the read-only mount.
5. In `private/actual/gateway.env`, set `PUBLIC_ORIGIN` to the canonical HTTPS origin with a dedicated lower-case DNS hostname, including any non-default port. Omit paths and the trailing slash. Set `RULER_OWNER` to the exact verified login (1–254 printable ASCII characters, excluding spaces and commas).

For Compose, use one raw value per line without surrounding quotes. Keep the matching `APP_TOKEN` in both files and the independent proposal and confirmation tokens in the ledger only. All three must be distinct, 32–256 characters from letters, digits, underscore and hyphen.

### Compose settings

Compose supplies these values automatically. Keep them out of the private files.

| Setting | Gateway | Ledger |
| --- | --- | --- |
| Mode | `WEB_MODE` from profile | `LEDGER_MODE` from profile |
| `HOST` | All container interfaces | All container interfaces |
| `PORT` | `3000` published on host loopback | `3001` internal only |
| `DATA_DIR` | `/var/lib/ruler-web` | `/var/lib/ruler-ledger` |
| `IN_PRIVATE_CONTAINER` | `1` | Unset |
| `LEDGER_URL` | Internal HTTP to service `ledger` on port 3001 | Unset |
| `RULER_CONFIG` | Unset | `/etc/ruler/ledger.json` |

### Configure the proxy

Stop any [Compose demo](../deploy/README.md#persistent-demo) first. Terminate HTTPS with a trusted certificate. Require the owner’s login for every route. Strip all incoming `X-Ruler-User` headers and set one from the authenticated identity. Preserve the original Host (including any non-default port), Origin and cookies in both directions where applicable. Disable proxy caching. Forward to host loopback port 3000. Keep the gateway private and leave ledger port 3001 unpublished.

Use [deploy/Caddyfile](../deploy/Caddyfile) with Caddy on the host. Replace `budget.example.com` with the host from `PUBLIC_ORIGIN`, including any non-default port. Replace `owner` with the login, which cannot contain a colon here. In `private/actual/gateway.env`, `RULER_OWNER` must match that login exactly, including case. The gateway checks it against `X-Ruler-User` before serving the app.

Run `caddy hash-password` and enter the password at the prompt. Paste the complete output hash in place of `REPLACE_WITH_PASSWORD_HASH`. Keep the edited copy private.

```caddyfile
https://budget.example.com {
  route {
    header >Cache-Control "no-store"
    basic_auth {
      owner REPLACE_WITH_PASSWORD_HASH
    }
    request_header -X-Ruler-User
    reverse_proxy 127.0.0.1:3000 {
      header_up X-Ruler-User {http.auth.user.id}
      header_up -Authorization
    }
  }
}
```

Caddy forwards Host, Origin and cookies by default for this HTTP upstream. The route removes the client’s identity header before setting it from the verified login, and keeps the password from reaching the gateway. Caddy does not cache these responses and the deferred header sets `Cache-Control: no-store` even when the gateway supplies its own cache policy.

For a local check with sample data only, use an isolated copy of the example with `https://127.0.0.1:8443`, `bind 127.0.0.1` inside the site block and a sample login and hash. Never expose the demo port. Start Caddy and run `RULER_DEMO_PORT=3002 node local-demo.mjs` after the demo builds above. Set `PROXY_BASE_URL=https://127.0.0.1:8443`, `PROXY_USER` and `PROXY_PASSWORD` in the environment. If needed, point `NODE_EXTRA_CA_CERTS` at Caddy’s local root certificate.

Run `node qa/proxy-check.mjs --demo`. During the check a loopback listener on port 3000 verifies the Host and identity Caddy sent, then requests the sample page on port 3002. This matters because the demo gateway expects its own loopback Host and skips the identity check. Stop the test services afterwards. For a gateway that enforces `RULER_OWNER` itself, omit `--demo` and use its proxy origin and login.

### Start and enrol

```sh
export RULER_PROFILE=actual
docker compose up -d --build --wait
docker compose ps
```

Set the profile again in each new shell. It selects separate files, project names and volumes and defaults to demo. Both services should be healthy. If startup fails, check `docker compose logs --tail=50 ledger gateway` privately. Check server reachability, credentials and file permissions. After editing settings, run `docker compose up -d --force-recreate --wait` to reload them.

Verify that a signed-out browser cannot reach the app, then obtain a pairing code privately before signing in through the proxy.

```sh
docker compose exec gateway node src/manage.mjs enrol
```

Generating a code clears existing sessions. Sign in through the proxy and open the HTTPS origin, or reload it if already open. Enter the code within ten minutes and register a passkey with user verification. Check balances and categories before booking. Test a preview and verify any confirmed test entry in Actual.

### Stop and recover

Use `docker compose down` to stop without deleting volumes. Avoid `-v`. Protect and back up both state volumes while stopped, the private settings and Actual itself. The ledger cache contains readable financial data.

For a lost passkey or changed owner or origin, run `docker compose exec gateway node src/manage.mjs revoke --confirm-owner-reset` as an administrator. This invalidates the passkey, sessions and pending code. Repeat enrolment. For an uncertain write follow [booking recovery](../ledger/README.md#booking-safety-and-recovery).
