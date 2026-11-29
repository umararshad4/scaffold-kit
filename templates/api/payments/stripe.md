# Payments with Stripe

The API creates hosted [Stripe Checkout](https://docs.stripe.com/payments/checkout) sessions and verifies Stripe webhooks with the official `stripe` SDK.

| Method | Path | Response |
| --- | --- | --- |
| POST | /api/payments/checkout | 200 · `{ "url": "https://checkout.stripe.com/..." }`. 503 until the keys are set. 502 if Stripe rejects the request. |
| POST | /api/payments/webhook | 200 · event accepted. 400 · invalid signature. 503 · `STRIPE_WEBHOOK_SECRET` missing. |

The provider code lives in `{{PROVIDER_FILE}}` and the routes in `{{ROUTES_FILE}}`. Send the browser to the returned `url`. Fulfil orders from the webhook only, never from the success redirect.

## Local setup in test mode

1. Copy `.env.example` to `.env` in the API directory. The Node.js scripts read it with `--env-file-if-exists`; Bun loads it automatically.
2. In the Stripe Dashboard, switch to test mode (or a sandbox). Copy the test secret key (`sk_test_...`) into `STRIPE_SECRET_KEY`.
3. Create a product with a price and copy the price ID (`price_...`) into `STRIPE_PRICE_ID`. Recurring prices start a subscription checkout; one-time prices start a payment checkout.
4. Set `PUBLIC_APP_URL` to the page Checkout returns to. Success adds `?checkout=success&session_id=...`; cancel adds `?checkout=cancelled`.
5. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli), then forward test events to the running API:

   ~~~sh
   stripe login
   stripe listen --forward-to localhost:3001/api/payments/webhook
   ~~~

   Copy the printed signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET` and restart the API.
6. Start a checkout and pay with the test card `4242 4242 4242 4242`, any future expiry and any CVC:

   ~~~sh
   curl -X POST http://127.0.0.1:3001/api/payments/checkout
   ~~~

   You can also send a sample event with `stripe trigger checkout.session.completed`.

`{{PM}} run test` checks the routes offline. It signs webhook payloads locally and makes no Stripe request.

## Fulfilment

`checkout.session.completed` (when the session is paid) and `checkout.session.async_payment_succeeded` record the Checkout Session ID. A repeated delivery of the same session answers `duplicate: true` and does no second fulfilment. Other verified events return 200 and are ignored. Add your fulfilment where the handler marks the session as fulfilled.

## Production checklist

- Use live keys (`sk_live_...`) from your secret manager. Never commit them or expose them to the browser.
- Add a webhook endpoint at `https://<your-api>/api/payments/webhook` in the Stripe Dashboard for `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Its signing secret differs from the CLI secret.
- Replace the in-memory set of fulfilled sessions with durable storage, such as a table with a unique session ID, so retries and restarts stay idempotent across instances.
- Require a signed-in user on the checkout route and pass its ID as `client_reference_id` or `metadata`. Rate limit the route.
- Serve the API over HTTPS and set `PUBLIC_APP_URL` to the production origin.
- If you add an app-wide JSON body parser, keep the webhook route on the raw body. Signature checks fail on re-serialized JSON.
- Answer webhooks quickly. Move slow work to a queue.
