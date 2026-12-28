# Ruler for Actual

![CI](https://github.com/murshid440/ruler-for-actual/actions/workflows/test.yml/badge.svg)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

Ruler for Actual is a mobile web app for one person and one GBP budget. It is not affiliated with Actual Budget.

[Try the demo](https://murshid440.github.io/ruler-for-actual/)

![Ruler for Actual shows today’s safe spending amount, books a £7.43 sample entry and switches from Rings to Bands.](docs/img/demo.gif)

## Why choose Ruler for Actual over Actual’s phone view?

- See today’s share of your everyday budget. With a connected budget, it allows for pending expenses.
- Switch between bars, coloured bands, rings and a spending breakdown.
- Save drafts offline and preview entries before booking them in Actual.

You can also search transactions, check subscriptions and compare weeks and months.

**Limits** — GBP only, one user, pinned to Actual 26.12.0. You need an HTTPS proxy that signs you in and sends `X-Ruler-User`.

## Layouts and themes

Pick any layout with any theme. Choose both in **More → Settings**.

### Home layouts

| Ruler | Ruler with bands | Rings | Pocket |
| --- | --- | --- | --- |
| ![Ruler](docs/img/layout-ruler.png) | ![Ruler with bands](docs/img/layout-bands.png) | ![Rings](docs/img/layout-rings.png) | ![Pocket](docs/img/layout-pocket.png) |

### Themes

Teal and Classic follow your device’s colour scheme.

| Teal | Classic | Midnight | Paper | Gold |
| --- | --- | --- | --- | --- |
| ![Teal](docs/img/theme-teal.png) | ![Classic](docs/img/theme-classic.png) | ![Midnight](docs/img/theme-midnight.png) | ![Paper](docs/img/theme-paper.png) | ![Gold](docs/img/theme-gold.png) |

## Screens

### Budgets, pots and entry

| Budget lines | Savings pots (sample only) | Add entry |
| --- | --- | --- |
| ![Budget lines](docs/img/screen-budgets.png) | ![Savings pots](docs/img/screen-pots.png) | ![Add entry](docs/img/screen-add.png) |

### Reports

| Where | When | Months | Versus | In and out |
| --- | --- | --- | --- | --- |
| ![Where](docs/img/report-where.png) | ![When](docs/img/report-when.png) | ![Months](docs/img/report-months.png) | ![Versus](docs/img/report-versus.png) | ![In and out](docs/img/report-in-out.png) |

## Quick start

With Node 24 and npm, run these commands from the repository root.

```sh
npm --prefix web ci
npm --prefix web run build:demo
```

Open `web/demo-dist/ruler-demo.html` in a browser. The sample runs offline with fictional data. Reload to reset the budget.

## Connect Actual

Back up Actual first. You need an existing synced budget, Docker Compose 2.30+ and a private HTTPS proxy that verifies your login.

1. Run `node deploy/configure.mjs actual`.
2. Follow [setup](docs/setup.md#your-own-actual-budget) to edit the private files, map accounts and configure the proxy.
3. Run `export RULER_PROFILE=actual`, then `docker compose up -d --build --wait`.
4. Run `docker compose exec gateway node src/manage.mjs enrol` and register a passkey at your HTTPS origin.

## Configuration

[.env.example](.env.example) is a reference. Set the profile in your shell. The other values live in `private/actual/`.

| Variable | Where | Value |
| --- | --- | --- |
| `RULER_PROFILE` | Shell | `demo` by default, or `actual` |
| `PUBLIC_ORIGIN` | gateway.env | Exact browser HTTPS origin, no path or final slash |
| `RULER_OWNER` | gateway.env | One verified proxy login matching `X-Ruler-User` |
| `APP_TOKEN` | Both files | Same random token in both |
| `PROPOSAL_TOKEN` | ledger.env | Separate token for proposals |
| `CONFIRM_TOKEN` | ledger.env | Separate token for confirmations |
| `ACTUAL_SERVER_URL` | ledger.env | Actual server URL reachable by the ledger, use HTTPS |
| `ACTUAL_SYNC_ID` | ledger.env | Budget sync ID |
| `ACTUAL_PASSWORD` | ledger.env | Server password if no session token |
| `ACTUAL_API_KEY` | ledger.env | SDK session token if no server password |
| `ACTUAL_ENCRYPTION_PASSWORD` | ledger.env | Budget password only for encrypted budgets |

Keep the three tokens the helper supplies. Fill exactly one server credential and leave the other empty. See [Compose settings](docs/setup.md#compose-settings) for service modes, ports and paths.

## Roadmap

More themes are planned. See [how to add a theme](docs/themes.md).

## Documentation

[Setup](docs/setup.md) · [Deployment](deploy/README.md) · [Architecture](docs/architecture.md) · [Ledger and recovery](ledger/README.md) · [API](ledger/CONTRACT.md) · [Changelog](CHANGELOG.md)

[Support](SUPPORT.md) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md)

## Set-up help

Cloudexco offers paid set-up if you would rather not do it yourself.

## Licence

Ruler for Actual is [MIT licensed](LICENSE). Review the [third-party notices](THIRD-PARTY-NOTICES.md) before distributing builds or images.
