# Contributing to Ruler

Read the [code of conduct](CODE_OF_CONDUCT.md). Search issues before opening a bug or feature request. Discuss larger changes first. Use [private reporting](SECURITY.md) for vulnerabilities.

## Development

Use Node 24, npm, Python 3.10+, OpenSSL and a POSIX shell. The [standalone demo](docs/setup.md#demo) needs only web dependencies. For the full project, run from the repository root.

```sh
for part in web gateway ledger qa; do
  npm --prefix "$part" ci
done
npm --prefix web run build
npm --prefix ledger run build
node local-demo.mjs
```

The gateway serves the built web files. Stop with Ctrl+C, rebuild changed web or ledger code and restart to try it. The gateway runs directly from source. See [architecture](docs/architecture.md) and the [ledger contract](ledger/CONTRACT.md).

## Tests

Run the [CI workflow](.github/workflows/test.yml) locally after installation. Browser tests need system libraries. The install command below can require administrator access on Linux. The Actual test starts its own temporary sync server.

```sh
python3 qa/check-links.py
python3 qa/notices.py
node qa/check-notices.mjs
npm --prefix qa exec -- playwright-core install --with-deps chromium webkit
for part in web gateway ledger qa; do
  npm --prefix "$part" run check
  npm --prefix "$part" run build --if-present
  npm --prefix "$part" test
done
npm --prefix qa run test:passkey
npm --prefix qa run test:actual
npm --prefix web run build:demo
node web/scripts/check-themes.mjs web/test-results/themes
node docs/img/capture.mjs
```

The last command replaces the [theme screenshots](docs/themes.md). Review image changes before submitting. For dependency updates, keep each lockfile with its manifest, run `python3 qa/notices.py --write` and review licence changes in [third-party notices](THIRD-PARTY-NOTICES.md).

## Pull requests

- Keep each change focused. Link the issue and describe what users will see.
- Follow the surrounding code style. Include a regression test for fixes and update related documentation.
- Explain effects on existing data, authentication and booking retries. Include migration or recovery steps where needed.
- List checks run and any skipped checks. Use only fictional data in examples and screenshots. Leave out private files, build output and credentials.
