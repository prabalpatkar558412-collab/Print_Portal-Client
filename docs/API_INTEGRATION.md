# API and document provider integration

## Portal API

Same-origin JSON POSTs require an authenticated session except login/registration/recovery. The `Origin` must match the request origin or configured canonical origin. Financial create actions require an `Idempotency-Key` header containing 8–100 safe characters. Errors are JSON with `error` and `code`; no stack trace or provider body is returned.

| Method/path                                                      | Purpose                                                 |
| ---------------------------------------------------------------- | ------------------------------------------------------- |
| `GET /api/health`                                                | Runtime mode / liveness                                 |
| `POST /api/auth/login`, `/register`, `/logout`                   | Session lifecycle                                       |
| `POST /api/auth/recover`, `/reset`                               | Supabase email recovery                                 |
| `POST /api/auth/mfa-factors`, `/mfa-enroll`, `/mfa-verify`       | Administrator TOTP                                      |
| `GET /api/bootstrap`                                             | Authorized, scoped workspace data                       |
| `POST /api/requests`                                             | Validated, consented service reservation and submission |
| `GET /api/documents/link?request_id=...`                         | Owner-only one-minute download link                     |
| `GET /api/documents/download`                                    | Revalidate owner/status/expiry and deliver file         |
| `GET /api/transactions/export`                                   | Scoped filtered CSV export                              |
| `POST /api/payments`, `/payments/verify`                         | Recharge order and verification                         |
| `POST /api/wallet/adjust`, `/wallet/allocate`                    | Reasoned admin/distributor financial actions            |
| `POST /api/support/tickets`, `/support/reply`, `/support/upload` | Private support workflow                                |
| `GET /api/support/attachment?id=...`                             | Authorized support attachment                           |
| `POST /api/profile`, `/profile/password`                         | Account settings                                        |
| `POST /api/notifications/read`                                   | Mark own notifications as read                          |
| `POST /api/distributor/invite`                                   | Create shareable retailer invitation; no email is sent  |
| `POST /api/admin/{action}`                                       | Authorized management actions                           |
| `GET /api/cron/retention`                                        | Bearer-protected expired-file cleanup                   |

Admin actions: `user`, `service`, `service-create`, `provider`, `provider-create`, `announcement`, `assignment`, `settings`, `refund`, `resolve`. Every action requires a reason of at least five characters. `resolve` handles synthetic pending/manual-review requests only.

Service payload example (amount is deliberately omitted; it is read server-side):

```json
{
  "service_id": "30000000-0000-4000-8000-000000000001",
  "fields": { "reference": "DEMO0001" },
  "server": "main",
  "card_type": "demo-pdf",
  "consent": true,
  "verification": true,
  "scenario": "success"
}
```

`scenario` can be `success`, `failed` or `pending` for the synthetic adapter. Raw references are sent only to the adapter in memory. Persisted request metadata is masked. Only fields from the configured provider schema are accepted; extra fields are rejected. Relation's name is absent because the bundled approved sandbox does not need it.

## Adapter contract

Implement `src/server/providers/base-provider.ts` and register the implementation in `document-provider.ts`. Methods cover input validation, submission, status checks, webhook verification, secure document retrieval and normalized results. RC/DL modules currently select the synthetic adapter. The recharge adapter intentionally reports unavailable until configured.

Before activating a real adapter:

1. Obtain approved API documentation, contracts, supported services, allowed document types and required consent/verification rules.
2. Implement the official user-controlled authentication workflow. A checkbox is not proof of identity or a replacement for OTP verification.
3. Add only provider-required fields. Aadhaar/PAN services must never be arbitrary identifier lookups.
4. Read credentials exclusively from server environment variables, referenced by name in provider configuration. Never store credential values in frontend settings.
5. Add signed webhooks, explicit request references, bounded timeouts, error mapping, status reconciliation and provider-specific idempotency tests.
6. Update the database activation constraint only through a reviewed migration. Register main/backup mappings without automatically resubmitting ambiguous requests.
7. Validate downloaded MIME, content size, integrity and permitted retention before private storage.

No real provider endpoints are invented. Missing/disabled integrations return **Service temporarily unavailable.** Mock PDFs are generic synthetic service receipts, have a prominent demo watermark and include no seals, identity details or official document layout.

## Failure semantics

Confirmed fulfillment captures the reserve. Confirmed failure releases it. Timeout/transport exceptions become manual review; explicit pending stays pending. Storage failure after provider success stays manual review, preserving the reservation for reconciliation. Reusing an idempotency key with changed request input returns a conflict. A crash after reservation must be investigated by request/provider reference; never start another provider request automatically.
