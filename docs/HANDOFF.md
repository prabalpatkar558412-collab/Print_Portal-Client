# Handoff

## Delivered

Complete editable source for the Next.js portal, three protected role panels, persistent local demo, Supabase repository and migrations/RLS, double-entry wallet and payment sandboxes, synthetic document workflow and private downloads, service/provider/pricing management, distributor invitations/allocations, reports/reconciliation, support conversations/attachments, website branding/policy settings, tests and environment/deployment documentation.

## Run and explore

Use `npm ci`, copy `.env.example` to `.env.local`, then `npm run dev`. Open the printed URL. Demo credentials are listed in README. The retailer can fetch `DEMO0001`, generate a pending/failure scenario, download a watermarked PDF and add synthetic credits. The admin can approve registrations, change prices, resolve synthetic pending outcomes, refund a successful charge, adjust wallets and review audit/reconciliation. The distributor can see only assigned retailers and allocate existing portal credits.

## Verification record

Latest results: **66 unit/integration tests passed** after adding origin-check regression coverage. The **two affected Playwright workflows** (login/service/payment UI and API authorization/origin checks) passed again after the preview login fix. The original full **10-workflow Playwright suite** passed, including all five requested widths. Lint (zero warnings), strict typecheck and the production build also passed after the fix. Formatting and the dependency audit passed during handoff. See [PROGRESS.md](PROGRESS.md) for the executed commands and coverage. Screenshots are generated in `.data/qa/`; Playwright reports are in `playwright-report/`. Those directories contain local test outputs and are intentionally ignored by version control.

No external Supabase, Razorpay or Cashfree credentials were provided. Hosted authentication/email/MFA, managed private storage and real merchant sandbox round trips therefore remain unverified. No site or database has been deployed externally.

## Known limitations and intentional unavailable features

1. Government-document providers, official OTP/ownership authentication, KYC, mobile/DTH integrations, backup routing and health polling require approved provider specifications and credentials. Their live modes remain unavailable. Aadhaar/PAN are not identifier lookup features.
2. Razorpay/Cashfree adapters are constrained to test/sandbox. Gateway-to-bank refunds, real-money payouts, cash withdrawals, unrestricted transfers and commission payouts are not implemented.
3. Reports use scoped server aggregation and client table pagination. Add SQL aggregates/server pagination/streaming CSV before very large datasets. No multi-connection load test or external penetration test was run.
4. Provider submission is synchronous. Ambiguous responses remain reserved for review; a durable queue and official status reconciliation are required before real provider rollout. Admin resolution applies only to synthetic requests.
5. File validation checks type, size and magic bytes. It does not replace malware scanning or provider-specific PDF validation for real uploads.
6. The local demo uses a private SQLite file and synthetic sessions. It is for one-machine development and must not be deployed as the production database. Default successful historical seed rows do not include retained PDFs and may report an unavailable/expired download; fresh successful requests generate downloadable files.
7. Supabase migration tests use a small local auth/storage schema shim in PGlite. They verify PostgreSQL functions and policies, not Supabase service configuration or production concurrency under load.
8. The requested reference screenshot was not present in the supplied files. Branding and layout are original and follow the written navigation/color/workflow specification.
9. The policy pages are configurable operational drafts; operator-specific legal terms and regulatory approval must be supplied before real customer use.

## Integration handoff

Provide the approved provider documentation, supported fields/types, consent and official authentication flow, credentials in a server secret store, webhook signatures, timeout/error semantics and retention permissions. Implement/test the adapter, register service mappings and deliberately enable it through a reviewed migration. Never substitute scraping or a checkbox for official authorization.
