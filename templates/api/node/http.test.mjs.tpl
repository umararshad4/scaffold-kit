import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApi } from '../src/app.mjs';

test('the running API serves health and readiness', async (t) => {
  const api = await startApi({ port: 0{{TEST_OPTIONS}} });
  t.after(() => api.close());
  const base = 'http://127.0.0.1:' + api.port;

  const health = await fetch(base + '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await health.json(), { status: 'ok', framework: '{{FRAMEWORK}}'{{RUNTIME_ASSERTION}} });

  const ready = await fetch(base + '/api/ready');
  const available = {{EXPECTED}};
  assert.equal(ready.status, available ? 200 : 503);
  assert.deepEqual(await ready.json(), { status: available ? 'ready' : 'unavailable' });
});
