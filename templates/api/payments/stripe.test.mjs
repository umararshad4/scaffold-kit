import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import Stripe from 'stripe';
import { startApi } from '../src/app.mjs';

// Runs offline: no network calls and no real keys. Webhook payloads are signed locally.
const webhookSecret = 'whsec_' + randomBytes(24).toString('hex');

async function start(t, paymentsEnv) {
  const api = await startApi({ port: 0{{TEST_OPTIONS}}, paymentsEnv });
  t.after(() => api.close());
  return (path, init = {}) => fetch('http://127.0.0.1:' + api.port + path, { method: 'POST', ...init });
}

test('checkout answers 503 until Stripe is configured', async (t) => {
  const post = await start(t, {});
  const response = await post('/api/payments/checkout');
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /STRIPE_SECRET_KEY/);
});

test('the webhook verifies signatures and records each checkout once', async (t) => {
  const post = await start(t, { STRIPE_WEBHOOK_SECRET: webhookSecret });
  const payload = JSON.stringify({
    id: 'evt_test', object: 'event', type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_123', object: 'checkout.session', payment_status: 'paid' } },
  }, null, 2); // Pretty-printed: re-serialized JSON would not match the signature.
  const sign = (secret) => Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret });
  const deliver = async (signature, body = payload) => {
    const response = await post('/api/payments/webhook', {
      headers: { 'content-type': 'application/json', 'stripe-signature': signature }, body,
    });
    return [response.status, await response.json()];
  };
  const signature = await sign(webhookSecret);

  assert.equal((await deliver(await sign('whsec_' + randomBytes(24).toString('hex'))))[0], 400);
  assert.equal((await deliver(signature, payload.replace('paid', 'unpaid')))[0], 400);
  assert.deepEqual(await deliver(signature), [200, { received: true, fulfilled: 'cs_test_123', duplicate: false }]);
  assert.deepEqual(await deliver(signature), [200, { received: true, fulfilled: 'cs_test_123', duplicate: true }]);
});
