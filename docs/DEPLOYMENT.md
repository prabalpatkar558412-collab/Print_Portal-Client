# Deployment

## Local demo

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Read the printed Local URL. Open `/login?demo=1` and expand "Local demo accounts" to use the development demo buttons. The default `/login` shows the production-style login screen. The database initializes on first use; it is persistent and never auto-reset. `npm run demo:seed` can initialize a running local portal through its root URL; set `NEXT_PUBLIC_APP_URL` if the port differs.

## Supabase

Create a separate project for each environment. Apply the migrations and catalog seed following [DATABASE.md](DATABASE.md). Set Auth Site URL and permitted callback/recovery URLs to your exact deployment domain. Enable email confirmation, configure delivery and enroll administrator TOTP. The private `documents` bucket is created by migration; no public policies should be added.

## Vercel

1. Import this source repository as a Next.js project. Set Node.js to **24.x**. The pinned package versions and `package-lock.json` define the installation.
2. Build command: `npm run build`. Install command: `npm ci`. Framework: Next.js.
3. Set these variables in the deployment secret store:

```text
APP_MODE=supabase
NEXT_PUBLIC_APP_URL=https://your-domain.example
NEXT_PUBLIC_SUPABASE_URL=<project-url>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<server-secret>
DOWNLOAD_SECRET=<independent-random-32-byte-secret>
CRON_SECRET=<independent-random-32-byte-secret>
REQUIRE_ADMIN_MFA=true
PAYMENT_PROVIDER=razorpay  # or cashfree, with sandbox credentials
DOCUMENT_PROVIDER=mock
```

4. Supply sandbox payment variables if enabling recharge. Keep live document providers disabled. Mock documents remain watermarked; mock payment credits are forbidden in Supabase mode.
5. Deploy and run smoke tests: registration/verification/approval, admin MFA, tenant isolation, payment sandbox + webhook retry, private storage/download/expiry, support upload, refunds and retention.
6. `vercel.json` schedules `/api/cron/retention` daily at 02:00 UTC. Vercel should send `Authorization: Bearer <CRON_SECRET>`; verify a successful invocation in deployment logs. Adjust frequency and plan as needed. Expired files become inaccessible immediately even before scheduled removal.
7. Add your domain in Vercel, apply the DNS records it supplies, and wait for HTTPS issuance. Update the app URL, Supabase redirect allowlist, and payment webhook/return URLs together.

Vercel supports Node 24 as documented in [Supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). SQLite demo data must not be placed on Vercel's ephemeral runtime filesystem.

## Build a production preview

```powershell
$env:APP_MODE = 'supabase'
npm run build
npm run start
```

Configure a separate Supabase test project and its environment variables before signing in to a production preview. Production rejects demo sign-in and demo sessions even if `APP_MODE=demo` is set. Use `npm run dev` for the local synthetic demo. No real credentials are bundled in source and none should be copied into a README, command argument, screenshot or browser bundle.

The sign-in page uses the administrator's configured support mobile number and WhatsApp URL when present. Without a configured contact, it directs users to their portal administrator. "Keep me signed in" is optional and unchecked by default; provider session restrictions can shorten its thirty-day limit.

## Before substantial traffic

Move report/list filters and aggregates into SQL with server pagination, use a durable provider/webhook job queue, add provider-specific status reconciliation, implement malware scanning, establish backup/restore and alerting, and run managed-Supabase and multi-connection load tests. The portal has not been published or connected to an external database by this build.
