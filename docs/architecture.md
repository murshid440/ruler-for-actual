# Architecture

```mermaid
flowchart LR
  B["Browser · session cookie, CSRF token, local draft key"] -->|HTTPS| P["Identity proxy · TLS key and identity session"]
  P -->|Verified owner| G["Gateway · APP_TOKEN, session hashes, passkey public key"]
  G -->|Private HTTP and APP_TOKEN| L["Ledger · APP_TOKEN, PROPOSAL_TOKEN, CONFIRM_TOKEN, Actual credential and optional encryption password"]
  L -->|SDK over HTTPS| A["Actual · server authentication state and budget data"]
```

The authenticator keeps the private passkey. The gateway checks the owner, origin and session, verifies WebAuthn and CSRF, and forwards only allowlisted requests. Its service worker caches static files. Offline drafts use a non-extractable key in IndexedDB.

The ledger serialises writes and records intent in SQLite before syncing and reading back the transaction. Retry an uncertain booking with the same proposal ID. Separate proposal and confirmation roles stay off the browser path. Local drafts and pending captures work without any external service.

The standalone sample substitutes an in-memory API at build time. The local server demo uses a separate SQLite budget and disposable tokens.
