import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvePlan } from '../src/catalog.mjs';
import { render } from '../src/project.mjs';

test('the current JS API recipe type-checks native framework routes as part of each build', () => {
  for (const backend of ['hono', 'fastify', 'express']) {
    for (const structure of ['layered', 'feature']) {
      const files = render(resolvePlan({ backend, mode: 'backend', structure, database: 'sqlite' }));
      const manifest = JSON.parse(files['package.json']);
      const prefix = structure === 'feature' ? 'src/features/tasks/' : 'src/routes/';
      const routes = files[prefix + (structure === 'feature' ? 'routes.mts' : 'tasks.mts')];
      assert.match(routes, /function registerTasks/);
      assert.match(routes, /taskInput/);
      assert.ok(manifest.dependencies.zod);
      assert.match(manifest.scripts.build, /tsc --noEmit/);
      assert.ok(files['tests/tasks.test.mjs']);
      assert.match(files['API.md'], /SQLITE_PATH/);
    }
  }
});

test('the Hono client consumes route types only in eligible TypeScript web projects', () => {
  const generated = (settings) => render(resolvePlan({ mode: 'fullstack', backend: 'hono', ...settings }));
  const files = generated({ structure: 'layered' });
  const web = JSON.parse(files['apps/web/package.json']);
  const api = JSON.parse(files['apps/api/package.json']);
  assert.equal(web.dependencies.hono, api.dependencies.hono);
  assert.match(files['apps/web/src/api/client.ts'], /import type .*\.\.\/\.\.\/\.\.\/api\/src\/routes\/tasks\.mts/);
  assert.ok(!generated({ language: 'javascript' })['apps/web/src/api/client.ts']);
  assert.ok(!generated({ backend: 'express' })['apps/web/src/api/client.ts']);
  assert.match(generated({ database: 'postgres' })['apps/api/API.md'], /tasks:init/);
});

test('previous catalog projects retain their original JS API surface', () => {
  for (const catalogVersion of ['2026-11-29.1', '2026-11-29.2', '2026-11-29.3']) {
    const files = render(resolvePlan({ backend: 'hono', catalogVersion }));
    assert.ok(!Object.keys(files).some(path => path.includes('tasks.') || path.includes('/tasks/') || path.endsWith('API.md')));
    assert.ok(!JSON.parse(files['apps/api/package.json']).dependencies.zod);
  }
});
