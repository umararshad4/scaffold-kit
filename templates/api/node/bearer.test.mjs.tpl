import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { startApi } from '../src/app.mjs';

test('the private route requires the configured bearer token', async (t) => {
  const token = randomBytes(32).toString('hex');
  const api = await startApi({ port: 0, authToken: token });
  t.after(() => api.close());
  const url = 'http://127.0.0.1:' + api.port + '/api/private';
  for (const headers of [{}, { authorization: 'Bearer invalid' }, { authorization: 'Basic ' + token }]) {
    const response = await fetch(url, { headers });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer');
    assert.deepEqual(await response.json(), { error: 'unauthorized' });
  }
  const response = await fetch(url, { headers: { authorization: 'Bearer ' + token } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'authorized' });
});

test('a missing server token leaves the private route closed', async (t) => {
  const api = await startApi({ port: 0, authToken: '' });
  t.after(() => api.close());
  const response = await fetch('http://127.0.0.1:' + api.port + '/api/private', {
    headers: { authorization: 'Bearer anything' },
  });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('www-authenticate'), 'Bearer');
});
