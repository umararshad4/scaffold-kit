import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApi } from '../src/app.mjs';
{{TEST_IMPORTS}}
test('validates, creates, reads, updates and deletes a task over HTTP', async t => {
  const api = await startApi({ port: 0{{TEST_OPTIONS}} });
  t.after(() => api.close());
  const url = 'http://127.0.0.1:' + api.port + '/api/tasks';
  const write = (method, path, value) => fetch(path, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value),
  });
  for (const input of [{ title: ' ' }, { title: 'a'.repeat(121) }, { title: 'test', done: 'yes' }, { title: 'test', extra: true }]) {
    assert.equal((await write('POST', url, input)).status, 422);
  }
  const created = await write('POST', url, { title: ' Launch ' });
  assert.equal(created.status, 201);
  const task = await created.json();
  const item = url + '/' + task.id;
  assert.deepEqual(task, { id: task.id, title: 'Launch', done: false });
  assert.deepEqual(await (await fetch(item)).json(), task);
  assert.ok((await (await fetch(url)).json()).some(row => row.id === task.id));
  assert.equal((await write('PUT', item, { done: true })).status, 422);
  const updated = await write('PUT', item, { title: task.title, done: true });
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), { ...task, done: true });
  assert.equal((await fetch(item, { method: 'DELETE' })).status, 204);
  assert.equal((await fetch(item)).status, 404);
  assert.equal((await write('PUT', item, { title: 'Gone' })).status, 404);
  assert.equal((await fetch(item, { method: 'DELETE' })).status, 404);
});
