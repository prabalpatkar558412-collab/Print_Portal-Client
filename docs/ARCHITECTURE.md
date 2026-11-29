# Architecture

## Runtime

Next.js App Router + React + strict TypeScript. Route handlers run in Node.js. Server layouts require the intended role before retrieving panel data. Every API mutation validates a fresh session and active database profile independently of the UI. Supabase `getUser()` verifies current identity; role decisions use `profiles`, not editable auth metadata.

```mermaid
flowchart LR
  UI[React workspaces] --> API[Next.js route handlers]
  API --> Auth[Session, role, origin and rate checks]
  Auth --> Domain[Portal domain services]
  Domain --> Repo[Repository contract]
  Repo --> Local[SQLite local demo]
  Repo --> PG[Supabase PostgreSQL RPC]
  Domain --> Adapters[Approved provider adapters]
  Adapters --> Mock[Synthetic PDF provider]
  API --> Storage[Private Supabase Storage]
```

## Two explicit operating modes

| Mode       | Authentication                                 | Database                           | Files                                  | Payments                                     |
| ---------- | ---------------------------------------------- | ---------------------------------- | -------------------------------------- | -------------------------------------------- |
| `demo`     | Opaque HttpOnly sessions, scrypt hashes        | Local SQLite WAL                   | Private local database, base64 content | Clearly marked synthetic confirmation        |
| `supabase` | Supabase SSR/PKCE, email confirmation and TOTP | PostgreSQL + RLS + server-only RPC | Private `documents` bucket             | Configured Razorpay test or Cashfree sandbox |

Development without `APP_MODE` defaults to demo. Production defaults to Supabase and fails closed if configuration is missing. Demo sign-in and existing demo sessions are rejected in production, including when `APP_MODE=demo` is set. A local demo database is not a multi-server datastore.

## Financial boundary

`Repository.finance` is the only domain path for balance changes. The demo uses `BEGIN IMMEDIATE`; PostgreSQL uses `portal_finance` in a single transaction. Wallet locks serialize reservations and idempotency checks. Payments lock the authoritative stored order before crediting its amount. Allocation locks both wallets in UUID order.

Each operation posts a balanced two-entry journal:

| Operation                   | From                   | To                          |
| --------------------------- | ---------------------- | --------------------------- |
| Payment/positive adjustment | System clearing        | User available              |
| Reserve                     | User available         | User reserved               |
| Fulfillment                 | User reserved          | System service revenue      |
| Confirmed failure           | User reserved          | User available              |
| Service-credit refund       | System service revenue | User available              |
| Distributor allocation      | Distributor available  | Assigned retailer available |

Wallets cache available/reserved totals for efficient locks and balance reads. Reconciliation compares these caches to account-level ledger sums, checks every journal, and matches paid orders to payment-credit entries. Synthetic opening credits are journaled separately from payment orders. Commissions are accrual records; they are not cash payouts.

## Management boundary

`Repository.manage` atomically applies validated admin mutations with an immutable audit record. Its SQL implementation accepts only a fixed table allowlist, validates column names against PostgreSQL metadata, disallows financial table writes and prevents editing one's own account access. Financial adjustments/refunds/settlements have their own atomic audit paths.

## Provider lifecycle

The documented adapter contract includes validation, submission, status, webhook verification, document access and normalization. Bundled RC/DL adapters use the synthetic document implementation. There are no undocumented government endpoints. Backup selection is visibly disabled until an approved mapping exists. Ambiguous provider results remain pending/manual review; there is no automatic cross-provider retry.

## Scale boundary

The schema contains indexes for user/time, request state, services, ledger references, messages and retention. PostgreSQL handles the transactional boundary and durable state. The current dashboard/report bootstrap retrieves scoped records in database pages and performs aggregate calculations on the server; transaction-table pagination is currently client-side. For a high-volume deployment, move those list/filter/aggregate queries into indexed, server-paginated SQL endpoints and stream large CSV exports. No claim of load-tested high-volume performance is made.

Webhooks currently process synchronously. Before adding slow real providers, use a durable job queue with reconciliation workers and provider-specific idempotency. A crash after reservation remains visible through stale-request reconciliation; it must not be blindly retried or refunded.
