# Payments with Polar

The API creates hosted [Polar](https://polar.sh/docs) checkouts and verifies Polar webhooks (Standard Webhooks) with the official `@polar-sh/sdk`, pinned to the `2026-10` API version.

| Method | Path | Response |
| --- | --- | --- |
| POST | /api/payments/checkout | 200 · `{ "url": "https://..." }`. 503 until the keys are set. 502 if Polar rejects the request. |
| POST | /api/payments/webhook | 200 · event accepted. 400 · invalid signature or payload. 503 · `POLAR_WEBHOOK_SECRET` missing. |

The provider code lives in `{{PROVIDER_FILE}}` and the routes in `{{ROUTES_FILE}}`. Send the browser to the returned `url`. Fulfil orders from the webhook only, never from the success redirect.

## Local setup in the sandbox

1. Copy `.env.example` to `.env` in the API directory. The Node.js scripts read it with `--env-file-if-exists`; Bun loads it automatically.
2. Sign in to the [Polar sandbox](https://sandbox.polar.sh) and create an organization. Sandbox and production accounts, tokens and products are separate.
3. Create an organization access token with the `checkouts:write` scope. Copy it into `POLAR_ACCESS_TOKEN`. Keep `POLAR_SERVER=sandbox`.
4. Create a product and copy its ID into `POLAR_PRODUCT_ID`.
5. Set `PUBLIC_APP_URL` to the page checkout returns to. Success adds `?checkout=success&checkout_id=...`.
6. Polar delivers webhooks to a public URL. Expose the local API with a tunnel such as `cloudflared tunnel --url http://localhost:3001` or `ngrok http 3001`. In the sandbox organization settings, add a webhook endpoint at `<tunnel-url>/api/payments/webhook`, select `order.paid`, and copy its secret into `POLAR_WEBHOOK_SECRET`. Restart the API.
7. Start a checkout and pay with the test card `4242 4242 4242 4242`, any future expiry and any CVC:

   ~~~sh
   curl -X POST http://127.0.0.1:3001/api/payments/checkout
   ~~~

`{{PM}} run test` checks the routes offline. It signs webhook payloads locally with the Standard Webhooks scheme and makes no Polar request.

## Fulfilment

`order.paid` records the order's checkout ID. A repeated delivery answers `duplicate: true` and does no second fulfilment. Other verified events, including signed event types this SDK version does not know, return 200 and are ignored. Add your fulfilment where the handler marks the checkout as fulfilled.

## Production checklist

- Create a production token and product on polar.sh, set `POLAR_SERVER=production`, and keep the token in your secret manager. Never commit it or expose it to the browser.
- Add a production webhook endpoint at `https://<your-api>/api/payments/webhook` for `order.paid`. Its secret differs from the sandbox secret.
- Replace the in-memory set of fulfilled checkouts with durable storage, such as a table with a unique checkout ID, so retries and restarts stay idempotent. The `webhook-id` header is a stable delivery key.
- Require a signed-in user on the checkout route and pass its ID as `external_customer_id`. Rate limit the route.
- Serve the API over HTTPS and set `PUBLIC_APP_URL` to the production origin.
- If you add an app-wide JSON body parser, keep the webhook route on the raw body. Signature checks fail on re-serialized JSON.
- Answer webhooks within a few seconds. Move slow work to a queue.
