# Security and privacy

## Implemented controls

- Supabase server-verified users with cookie/PKCE sessions; active profile/role checked on each protected API and server layout.
- Local demo only: random 256-bit opaque HttpOnly session cookies, hashed tokens in SQLite, scrypt password hashes and revocation on password changes. Unchecked "Keep me signed in" uses a browser-session cookie with an eight-hour server expiry; checked uses a thirty-day cookie and server expiry. Supabase cookies follow the same browser persistence choice across refreshes, capped at thirty days or a shorter provider limit.
- Sign-in uses POST with a same-origin native fallback before JavaScript loads. Login, registration, recovery, reset and MFA forms declare POST so credentials cannot be submitted as GET parameters. Demo sign-in and existing demo sessions are rejected in production, and demo controls are hidden there.
- Admin TOTP enrollment/challenge/verification through Supabase MFA; AAL2 required by default. Direct admin RLS policies also require AAL2.
- Same-origin JSON mutations, exact Origin matching against the incoming Host or explicitly configured application URL, SameSite cookies, bounded bodies, Zod validation and shared database rate limits. Next.js can normalize the internal request URL to `localhost`, so the browser-facing Host is used for this comparison. Forwarded-host headers are not trusted, and null/unrelated origins remain rejected. Login limits apply to both account and IP.
- Server-only service-role key and provider secrets; provider configuration stores secret **reference names** only.
- RLS on every public business table; authenticated client roles have no wallet write or financial/admin RPC execute permission.
- Cross-account checks on requests, payment orders, files, support conversations and distributor assignments.
- Immutable double-entry ledger, nonnegative wallet constraints, locked financial transactions, unique event/reference/idempotency keys, single refunds and atomic management/audit updates.
- Private document bucket; current owner, request status and retention checked before issuing a signed link. Portal tokens last 60 seconds; the underlying Supabase URL lasts 30 seconds.
- References are masked before persistence. Demo references must start with DEMO. Synthetic PDFs have an explicit invalid-document watermark.
- Attachment allowlist, 2 MB limit, header/MIME validation, private storage, download disposition and 24-hour support attachment retention. Logo/favicon inputs accept PNG/JPEG with size and magic-byte checks.
- Frame denial, MIME sniffing prevention, referrer/permissions policies, CSP and production HSTS.
- CSV cells escape quotes and formula prefixes. User-provided policy/support/announcement content renders as text.
- The retention cron rejects requests without the configured bearer secret and removes expired storage objects before marking metadata deleted.

## Never store or log

Passwords/OTPs, full Aadhaar/PAN values, provider API secrets, raw sensitive provider payloads or document contents in application logs. The route error boundary logs only the exception name. Local generated PDFs/attachments remain in the private demo database, not logs or the source tree. Production uses private Supabase Storage.

## Go-live requirements

Use `APP_MODE=supabase`, HTTPS, strong independent secrets, email confirmation and SMTP, administrator MFA and restricted Supabase/Vercel operator access. Keep `.env.local` and `.data/` out of version control. Review business-specific privacy/terms/refund policy copy and retention duties before collecting real customer data.

The generic verification checkbox is an explicit **synthetic demo acknowledgment**. A real document adapter must implement its required official authentication; the existing checkbox cannot authorize live identity retrieval by itself. No KYC documents are collected. No protected government portal is scraped.

## Practical limits

This is a tested implementation, not an external penetration-test or compliance certification. PGlite validates SQL/RLS behavior, not managed Supabase Auth/Storage. The CSP permits inline framework scripts/styles; use per-request nonces if a stricter CSP is required. Uploaded attachment magic-byte validation is not malware scanning; add quarantined scanning before enabling unrestricted real-customer uploads. Distributed denial-of-service/WAF rules, monitoring, backup restoration and incident response are operator deployment responsibilities.

Rate limits use stored keys; implement periodic expiry pruning for a high-volume deployment. Signed gateway webhooks are idempotent, but durable queues/provider reconciliation are still needed for production operational resilience. Dashboard aggregation and client-side table pagination need server pagination before a large production dataset.
