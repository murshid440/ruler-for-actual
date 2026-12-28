# Deployment

Run commands from the repository root. For Actual, follow [Compose setup](../docs/setup.md#your-own-actual-budget). Compose builds the web app inside the gateway image and the ledger separately. Keep the Dockerfile-specific ignore files in place to exclude private files.

## Persistent demo

Use Node 24 and Docker Compose 2.30+. Run this on your computer with port 3000 free and no reverse proxy forwarding to it.

```sh
node deploy/configure.mjs demo
export RULER_PROFILE=demo
docker compose up -d --build --wait
docker compose ps
```

Open the exact loopback origin in `private/demo/gateway.env`. Demo mode has no sign-in. Stop it with `RULER_PROFILE=demo docker compose down` before configuring a proxy or starting Actual. State persists in named volumes. To resume, skip the configuration command and select the demo profile again.

## Native systemd installation

This alternative runs Actual mode only. Use a trusted single-user host with systemd 247+ supporting `LoadCredential`, system-wide Node 24 and npm, and two unused loopback ports (3000 and 3001). Stop any Compose deployment first. Prepare backups and a fresh installation as described in [setup](../docs/setup.md#your-own-actual-budget).

1. Place the source in a permanent absolute path outside home directories without spaces or special characters. Run the following there as the deployment owner.

```sh
npm --prefix web ci
npm --prefix web run build
npm --prefix gateway ci --omit=dev
npm --prefix ledger ci
npm --prefix ledger run build
node deploy/configure.mjs actual
```

2. [Edit the files](../docs/setup.md#prepare-the-files) and [configure the proxy](../docs/setup.md#configure-the-proxy). Skip the helper if the files exist. Systemd interprets quotes and backslashes in EnvironmentFile values. Use systemd quoting for special characters. Keep `private/` owner-only. The system manager reads the environment files and supplies the JSON as a credential.
3. On a host with `useradd`, provision the accounts once. Ensure each can traverse the source path and read its own runtime files. The web account also needs read access to `web/dist`. Neither account should be able to change the source or read `private/`.

```sh
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin ruler-ledger
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin ruler-web
for unit in ruler-ledger ruler-web; do
  sed "s|@ROOT@|$PWD|g" "deploy/$unit.service.in" | sudo tee "/etc/systemd/system/$unit.service" >/dev/null
done
sudo systemctl daemon-reload
sudo systemctl enable --now ruler-ledger ruler-web
sudo systemctl status ruler-ledger ruler-web
```

4. Send a local HTTP GET to `/healthz` on loopback port 3001. Expect `ok` true and `demo` false. Verify the proxy denies unauthenticated access. Run the management command against the web unit’s state directory.

```sh
sudo -u ruler-web env DATA_DIR=/var/lib/ruler-web node gateway/src/manage.mjs enrol
```

Complete [passkey registration](../docs/setup.md#start-and-enrol). To reset, replace `enrol` with `revoke --confirm-owner-reset` and enrol again. Stop both units with `sudo systemctl stop ruler-web ruler-ledger` before backing up `/var/lib/ruler-web`, `/var/lib/ruler-ledger` and `private/actual`. Start them again with `sudo systemctl start ruler-ledger ruler-web`.
