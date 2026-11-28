import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiFiles } from '../src/api.mjs';

const plan = {
  name: 'paper-lantern', backend: 'fastify', database: 'none',
  mode: 'backend', structure: 'feature', apiDir: '', pm: 'pnpm',
};

test('frontend-only plans emit no API artifacts', () => {
  assert.deepEqual(apiFiles({ ...plan, backend: 'none' }), {});
});

for (const backend of ['express', 'fastify', 'hono', 'fastapi']) {
  for (const structure of ['feature', 'layered']) {
    test(`${backend} ${structure} isolates files under the chosen API directory`, () => {
      const files = apiFiles({ ...plan, backend, structure, apiDir: 'apps/api' });
      assert.ok(Object.keys(files).every((path) => path.startsWith('apps/api/')));
      assert.ok(Object.keys(files).some((path) => path.includes(structure === 'feature' ? '/features/' : '/routes/')));
      assert.ok(Object.values(files).every((content) => typeof content === 'string'));
      if (backend === 'fastapi') {
        assert.ok(files['apps/api/main.py']);
        assert.ok(files['apps/api/pyproject.toml']);
        assert.equal(files['apps/api/package.json'], undefined);
      } else {
        const pkg = JSON.parse(files['apps/api/package.json']);
        assert.equal(pkg.name, 'paper-lantern-api');
        assert.ok(pkg.dependencies[backend]);
        for (const version of Object.values(pkg.dependencies)) {
          assert.match(version, /^\d+\.\d+\.\d+$/);
        }
        for (const script of ['dev', 'start', 'build', 'test']) assert.ok(pkg.scripts[script]);
      }
    });
  }
}

test('database selection controls drivers and env examples', () => {
  for (const backend of ['hono', 'fastapi']) {
    const files = (database) => apiFiles({ ...plan, backend, database });
    const plain = files('none');
    const sqlite = files('sqlite');
    const postgres = files('postgres');
    assert.equal(plain['.env.example'], undefined);
    assert.match(sqlite['.env.example'], /SQLITE_PATH/);
    assert.match(postgres['.env.example'], /DATABASE_URL/);
    const postgresDriver = backend === 'hono' ? '"pg"' : 'psycopg';
    const manifest = backend === 'hono' ? 'package.json' : 'pyproject.toml';
    assert.ok(postgres[manifest].includes(postgresDriver));
    assert.ok(!sqlite[manifest].includes(postgresDriver));
    assert.ok(!plain[manifest].includes(postgresDriver));
  }
});

test('bearer configuration and private handlers are emitted only by the opt-in API recipe', () => {
  for (const backend of ['express', 'fastify', 'hono', 'fastapi']) {
    const plain = apiFiles({ ...plan, backend });
    const protectedApi = apiFiles({ ...plan, backend, auth: 'bearer' });
    assert.ok(!Object.values(plain).some((content) => content.includes('APP_API_TOKEN')));
    assert.match(protectedApi['.env.example'], /^APP_API_TOKEN=$/m);
    const privatePath = backend === 'fastapi' ? 'app/features/private/routes.py' : 'src/features/private/routes.mjs';
    assert.ok(protectedApi[privatePath].includes("private"));
    assert.equal(plain[privatePath], undefined);
    assert.ok(Object.keys(protectedApi).some((path) => path.startsWith('tests/') && path.includes('bearer')));
  }
});

test('ORM profiles expose an explicit initializer and a separate example read', () => {
  for (const backend of ['express', 'fastify', 'hono', 'fastapi']) {
    const python = backend === 'fastapi';
    const orm = python ? 'sqlalchemy' : 'drizzle';
    const selected = { ...plan, backend, database: 'postgres' };
    const plain = apiFiles(selected);
    const files = apiFiles({ ...selected, orm });
    assert.equal(plain['ORM.md'], undefined);
    assert.ok(files['ORM.md'].includes(python ? 'app.db init' : 'db:init'));
    assert.ok(files['ORM.md'].includes(python ? 'app.db example' : 'db:example'));
    const start = files[python ? 'main.py' : 'src/server.mjs'];
    assert.ok(!start.includes('scaffold_kit_examples'));
    assert.ok(Object.entries(files).some(([path, body]) => path.includes('schema.') && body.includes('scaffold_kit_examples')));
    if (!python) {
      const pkg = JSON.parse(files['package.json']);
      assert.match(pkg.dependencies['drizzle-orm'], /^\d+\.\d+\.\d+$/);
      assert.ok(pkg.scripts['db:init']);
      assert.ok(pkg.scripts['db:example']);
    }
  }
});
