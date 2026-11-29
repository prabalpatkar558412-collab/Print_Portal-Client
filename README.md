# AS TECHNOLOGY

**India's SuperFast Print Portal** — a functional Next.js digital service portal with retailer, distributor and super admin workspaces.

This is a private service platform, **not a government website**. All bundled document adapters use synthetic references and visibly watermarked PDFs. No real identity records or live payment credentials are included.

## Run locally

Use Node.js **24.x** and npm.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open the Local URL printed by Next.js, normally `http://localhost:3000`. If another program uses that port, Next.js selects another one; update `NEXT_PUBLIC_APP_URL` accordingly. `APP_MODE=demo` uses a persistent private SQLite database in `.data/portal.sqlite`. Visiting the application initializes the synthetic demo once without clearing existing data.

The login screen includes working local demo sign-in buttons:

| Panel       | Email                     | Password     |
| ----------- | ------------------------- | ------------ |
| Retailer    | `retailer@astech.demo`    | `Demo@12345` |
| Distributor | `distributor@astech.demo` | `Demo@12345` |
| Super Admin | `admin@astech.demo`       | `Demo@12345` |

These accounts exist **only in local demo mode**. New registrations are pending until a super admin approves them in User Management. Use references such as `DEMO0001`. RC, DL and other sample documents contain no personal data and read **DEMO - NOT AN OFFICIAL DOCUMENT**.

## What works

- Original responsive dashboard, collapsible sidebar, mobile drawer, dark mode, notifications, service search and charts.
- Login, retailer registration, approval/suspension, profiles and password changes. Supabase email verification/recovery and administrator TOTP integration are implemented for a configured project.
- Database-driven catalog/pricing, reusable provider-schema forms, consent, ownership-verification acknowledgment, request idempotency, reservation, fulfillment, pending/manual review, release and refund workflows.
- Atomic double-entry ledger in integer paise, locked financial functions, exact-once verified payment credits, reasoned adjustments, assigned-retailer allocations and reconciliation checks.
- Private PDF downloads with owner authorization, expiry, one-minute signed links and scheduled expired-file deletion.
- Admin user/service/provider/pricing management, approval, assignments, wallet adjustments, refunds, synthetic pending-request resolution, announcements, policies, branding and audit logs.
- Distributor invitations, assigned retailers, credit allocation, reports and backend commission history.
- Support conversations, admin replies/status changes, private validated attachments and notifications.
- Searchable/filterable transaction tables, details, pagination and CSV export.
- Razorpay **test** and Cashfree **sandbox** order/checkout adapters and verified webhooks; mock payments operate without credentials in local demo mode.

## Project structure

```text
src/
  app/
    (auth)/[screen]/        # login, registration, recovery, MFA, account states
    retailer/              # protected retailer workspace
    distributor/           # protected distributor workspace
    admin/                 # protected administrator workspace
    api/[...path]/         # validated, authorized route handlers
    auth/callback/         # Supabase PKCE exchange
    policies/              # privacy, terms, refunds, customer consent
  components/
    ui/                    # shadcn-style Button, Radix Dialog, badges, skeletons
    dashboard/             # shell, charts, management and support screens
    services/              # provider-schema forms and catalog
    wallet/                # credits, checkout and histories
    tables/                # filtered transactions and secure downloads
    forms/                 # auth and branding controls
  server/
    providers/             # document and payment adapters
    repositories/          # persistent demo SQLite / Supabase
    security/              # sessions, roles, validation, CSRF, signatures, limits
    services/              # portal domain and document lifecycle
  lib/                     # Supabase SSR, schemas, formatting
  hooks/                   # client portal state/API
  types/
  config/
supabase/
  migrations/              # schema, RLS, finances, private storage, atomic admin changes
  seed.sql                 # synthetic catalog, no auth accounts
tests/{unit,integration,e2e}/
scripts/
docs/
public/
```

## Supabase setup

1. Create a new Supabase project. Put its URL/anon key and **server-only** service-role key into `.env.local`.
2. Apply every SQL migration in `supabase/migrations/` in filename order using the Supabase CLI or SQL editor. Run `supabase/seed.sql` to initialize the catalog.
3. Set `APP_MODE=supabase`, `DOWNLOAD_SECRET` to a random 32-byte secret, `CRON_SECRET` to another random secret, and the canonical `NEXT_PUBLIC_APP_URL`.
4. Configure email confirmation, recovery redirect URLs and SMTP in Supabase Auth.
5. Register the first operator normally. A trusted database operator promotes that specific verified profile; see [DATABASE.md](docs/DATABASE.md). The portal never promotes the first visitor automatically.
6. Enroll and verify the administrator's authenticator in `/mfa`. Administrator access requires AAL2 by default.

The PostgreSQL seed creates no balances, real people, passwords or authentication accounts. Mock payment confirmation is disabled in Supabase mode. Add test credits through a recorded administrator adjustment, or configure a payment sandbox.

## Verification

```powershell
npm run lint
npm run typecheck
npm run test
npm run test:e2e
npm run build
```

Playwright uses installed Google Chrome in an isolated headless profile and a fresh, separate SQLite database on port **3100**. It does not use your personal browser profile. On machines without Chrome, install it or change the Playwright channel to an installed Chromium distribution. The PostgreSQL integration suite executes the actual migrations, financial functions and RLS policies in PGlite; it does not require Docker. Rollup's official WASM implementation is selected for test tooling because this machine blocks its native addon.

See [PROGRESS.md](docs/PROGRESS.md) for executed results and [HANDOFF.md](docs/HANDOFF.md) for verification limits.

## Deployment and integration

Deploy the repository as a Next.js application on Vercel with Node **24.x**, `APP_MODE=supabase`, the Supabase environment variables, and HTTPS. A `vercel.json` retention cron is included. Do not deploy the local SQLite demo on Vercel's ephemeral filesystem.

Live government-document providers, KYC, real-money payments, gateway refunds and automatic provider reconciliation are **not enabled**. They require approved documentation, contractual access, credentials and provider-specific end-to-end verification. The existing sandbox integration does not imply regulatory approval.

Detailed instructions: [Architecture](docs/ARCHITECTURE.md), [Database](docs/DATABASE.md), [API integration](docs/API_INTEGRATION.md), [Payments](docs/PAYMENT_INTEGRATION.md), [Security](docs/SECURITY.md), [Deployment](docs/DEPLOYMENT.md).
