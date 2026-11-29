# Database setup and invariants

## Supabase migrations

Apply, in order, to a new project:

1. `202611280001_portal_schema.sql`: all business tables, constraints/indexes, registration trigger, immutable ledger/audit triggers and RLS.
2. `202611280002_financial_functions.sql`: wallet accounts, balanced posting, reserve/settle/refund/credit/adjust/allocate and database rate limiter.
3. `202611280003_private_storage.sql`: private document bucket with MIME and size limits.
4. `202611280004_atomic_management.sql`: server-only admin mutations with atomic audit logging.

Then apply `supabase/seed.sql`. The seed contains only a synthetic service catalog, a mock provider, portal settings and one announcement. It does not create users or credit wallets. To regenerate the catalog seed after editing `src/config/catalog.ts`, run `node scripts/generate-seed.mjs` on Node 24.

For an existing remote project, review the migrations and use `supabase link --project-ref <your-project-ref>` followed by `supabase db push`. Never run `supabase db reset` against a production or non-disposable database. No external database has been changed by this implementation.

## First administrator

Register a legitimate operator through Supabase Auth, verify the email, and identify its exact UUID in the Supabase dashboard. A trusted database operator can run the following with that UUID substituted. The transaction provisions no password and makes no wallet adjustment.

```sql
begin;
update public.profiles
set role = 'admin', status = 'active'
where id = '<verified-operator-uuid>'::uuid;
delete from public.user_roles where user_id = '<verified-operator-uuid>'::uuid;
insert into public.user_roles(user_id, role)
values ('<verified-operator-uuid>'::uuid, 'admin');
insert into public.audit_logs(actor_id, action, target_id, reason)
values ('<verified-operator-uuid>'::uuid, 'bootstrap.admin',
        '<verified-operator-uuid>', 'Initial administrator provisioned by trusted database operator');
commit;
```

Sign in, enroll TOTP at `/mfa`, and verify the code. Subsequent promotions/approvals use the admin panel, require a reason and are audited. Roles submitted in registration metadata are ignored.

## Table groups

- People: `profiles`, `user_roles`, `retailer_profiles`, `distributor_profiles`, `distributor_retailers`.
- Catalog/providers: `services`, `service_categories`, `service_pricing`, `api_providers`, `provider_service_mappings`.
- Fulfillment: `customer_authorizations`, `service_requests`, `service_transactions`, `document_files`.
- Finances: `wallets`, `wallet_accounts`, `wallet_ledger_entries`, `wallet_reservations`, `payment_orders`, `payment_events`, `refunds`, `commissions`.
- Operations: `announcements`, `notifications`, `support_tickets`, `support_messages`, `audit_logs`, `application_settings`, `webhook_events`, `idempotency_keys`, `rate_limits`.

Every business table has a UUID primary key. External event IDs, scoped idempotency keys, rate-limit hashes, and settings use unique natural text lookup IDs alongside a separate UUID `record_id` primary key. The local demo additionally contains `auth_credentials` and `sessions`; Supabase authentication replaces these in hosted mode.

## Authorization

All business tables have RLS enabled. Anonymous clients receive no table access. Authenticated clients are read-only under owner/assignment/admin policies. Browser roles cannot execute finance or admin mutation RPCs; only the server service role can. `portal_can_view` checks active status and distributor assignments. Direct administrator RLS visibility requires AAL2. Private storage has no client upload or public download policy.

The server service role bypasses RLS, so route-level scoping is also mandatory and tested. Never forward arbitrary table names, mutation batches or financial actor IDs from a browser to repository functions.

## Financial constraints

- All money is integer paise; no floating-point wallet arithmetic.
- `available` and `reserved` are nonnegative, bounded integers.
- Ledger entries cannot be updated/deleted; each journal must sum to zero at PostgreSQL commit.
- Unique user/request idempotency, payment references, payment events, reservation and refund request references prevent duplicate accounting.
- A successful request can be refunded once. A failure releases a reservation once. Pending states retain reserves.
- Financial operations lock the authoritative rows and return already-completed results idempotently.

The integration suite executes actual migrations/functions/RLS in PostgreSQL via PGlite. It does not substitute for managed Supabase storage/auth integration, backup/restore testing or multi-connection load testing.
