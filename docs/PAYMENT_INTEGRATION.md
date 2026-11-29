# Payment integration

## Local mock

`APP_MODE=demo` and `PAYMENT_PROVIDER=mock` enable a clearly marked synthetic checkout. No real payment occurs. Confirmation creates one payment event, locks the stored order, posts a balanced clearing-to-wallet journal and marks the order paid. Repeated confirmations return the existing result. Mock confirmation is refused in Supabase mode.

## Razorpay test mode

Set `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. The adapter requires an `rzp_test_` key and deliberately refuses live keys.

The server creates an INR order using the [official Orders API](https://razorpay.com/docs/api/orders/create/). The browser receives only the public key and order/checkout parameters. The server verifies checkout HMAC using the **stored** order ID and checks the payment via the gateway API before crediting. Only a captured payment with the expected order, amount and currency qualifies.

Configure `/api/webhooks/razorpay` for `payment.captured`, using a dedicated webhook secret. The route verifies the signature against raw bytes and reconciles the captured payment with the stored order. The locked order and unique payment references protect both callback/webhook races and duplicate events. These checks follow [Razorpay's verification guidance](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/).

## Cashfree sandbox

Set `PAYMENT_PROVIDER=cashfree`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, and `CASHFREE_ENV=sandbox`. Requests use `https://sandbox.cashfree.com/pg/orders` with the documented API-version header. Live Cashfree mode is deliberately refused.

The browser launches the official Cashfree SDK with the returned payment-session ID. Redirects do not credit the wallet. Configure `/api/webhooks/cashfree` for successful payment events. The route verifies base64 HMAC over timestamp + raw request body, validates the stored order and INR amount, and credits once. See [Create Order](https://www.cashfree.com/docs/api-reference/payments/latest/orders/create-order) and [webhook idempotency](https://www.cashfree.com/docs/payments/online/webhooks/webhook-indempotency).

## Operational requirements

- Use separate sandbox/live credentials and webhook secrets, supplied through the deployment secret store.
- Store only order, reference, currency/amount and signature-verification results; no card details or raw sensitive payment payloads.
- Do not credit from a browser redirect, reported success flag or frontend amount.
- Retried failed/pending gateway events must not finalize a successful order or release money prematurely.
- Reconciliation exposes paid-order/ledger mismatches and stale service reservations. Provider-side payment-status polling and a durable webhook worker remain deployment extensions.
- Service refunds in this implementation restore **portal credits** once. Payment-gateway/bank refunds are not implemented or silently simulated.
- No cash withdrawal, unrestricted transfer or cash commission payout exists. Before real-money operation, the portal operator must approve the commercial, accounting and applicable regulatory arrangements.

No merchant credentials were supplied. Tests verify cryptography, duplicate credits, reservation/refund invariants and synthetic checkout; no claim is made that a real merchant sandbox payment was executed.
