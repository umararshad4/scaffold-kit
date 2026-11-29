import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { startApi } from '../src/app.mjs';

// Runs offline: no network calls and no real keys. Webhook payloads are signed locally
// with the Standard Webhooks scheme Polar uses.
const newSecret = () => 'whsec_' + randomBytes(24).toString('base64');
const webhookSecret = newSecret();

function sign(payload, secret, id = 'msg_test', timestamp = Math.floor(Date.now() / 1000)) {
  const key = Buffer.from(secret.slice('whsec_'.length), 'base64');
  const signature = createHmac('sha256', key).update(id + '.' + timestamp + '.' + payload).digest('base64');
  return { 'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': 'v1,' + signature };
}

async function start(t, paymentsEnv) {
  const api = await startApi({ port: 0{{TEST_OPTIONS}}, paymentsEnv });
  t.after(() => api.close());
  return (path, init = {}) => fetch('http://127.0.0.1:' + api.port + path, { method: 'POST', ...init });
}

test('checkout answers 503 until Polar is configured', async (t) => {
  const post = await start(t, {});
  const response = await post('/api/payments/checkout');
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /POLAR_ACCESS_TOKEN/);
});

test('the webhook verifies signatures and records each checkout once', async (t) => {
  const post = await start(t, { POLAR_WEBHOOK_SECRET: webhookSecret });
  const payload = JSON.stringify({
    type: 'order.paid', timestamp: new Date().toISOString(),
    data: { id: 'order_test', checkout_id: 'checkout_test_123', paid: true },
  }, null, 2); // Pretty-printed: re-serialized JSON would not match the signature.
  const deliver = async (headers, body = payload) => {
    const response = await post('/api/payments/webhook', { headers: { 'content-type': 'application/json', ...headers }, body });
    return [response.status, await response.json()];
  };
  const headers = sign(payload, webhookSecret);

  assert.equal((await deliver(sign(payload, newSecret())))[0], 400);
  assert.equal((await deliver(headers, payload.replace('true', 'false')))[0], 400);
  assert.equal((await deliver(sign(payload, webhookSecret, 'msg_old', Math.floor(Date.now() / 1000) - 3600)))[0], 400);
  assert.deepEqual(await deliver(headers), [200, { received: true, fulfilled: 'checkout_test_123', duplicate: false }]);
  assert.deepEqual(await deliver(headers), [200, { received: true, fulfilled: 'checkout_test_123', duplicate: true }]);
});
