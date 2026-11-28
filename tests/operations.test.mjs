import assert from 'node:assert/strict';
import test from 'node:test';
import { operationsFiles } from '../src/operations.mjs';

const base = {
  name: 'example', mode: 'frontend', frontend: 'vue', backend: 'none',
  architecture: 'single', webDir: '', apiDir: '', remoteDir: '',
  pm: 'npm', packageManagerVersion: '12.2.3', deploy: 'none', ci: false,
  database: 'none'
};
const full = {
  ...base, mode: 'fullstack', backend: 'fastify', architecture: 'workspace',
  webDir: 'apps/web', apiDir: 'apps/api'
};

test('the default produces no deployment files', () => {
  assert.deepEqual(operationsFiles(base), {});
});

test('full-stack Compose preserves the API prefix and keeps Postgres private', () => {
  const files = operationsFiles({ ...full, deploy: 'docker', database: 'postgres' });
  assert.match(files['compose.yaml'], /condition: service_healthy/);
  assert.match(files['compose.yaml'], /POSTGRES_PASSWORD:\?[^}]+/);
  assert.match(files['compose.yaml'], /postgres-data:\/var\/lib\/postgresql/);
  assert.doesNotMatch(files['compose.yaml'], /5432:5432|3001:3001/);
  assert.match(files.Caddyfile, /handle \/api\/\* \{/);
  assert.match(files.Caddyfile, /reverse_proxy api:3001/);
  assert.match(files['Dockerfile.web'], /\/project\/apps\/web\/dist/);
  assert.match(files['Dockerfile.api'], /USER node/);
  assert.match(files['.dockerignore'], /\*\*\/\.env/);
});

test('SQLite is persisted and API-only hosts bind on loopback by default', () => {
  const files = operationsFiles({
    ...base, mode: 'backend', frontend: 'none', backend: 'fastapi', database: 'sqlite', deploy: 'docker'
  });
  assert.match(files['compose.yaml'], /SQLITE_PATH: \/data\/app.sqlite/);
  assert.match(files['compose.yaml'], /sqlite-data:\/data/);
  assert.match(files['compose.yaml'], /127\.0\.0\.1:/);
  assert.match(files['Dockerfile.api'], /uv sync --locked --no-dev/);
  assert.doesNotMatch(files['Dockerfile.api'], /FROM node/);
  assert.equal(files['Dockerfile.web'], undefined);
});

test('Netlify builds at the workspace root and publishes only the web distribution', () => {
  const files = operationsFiles({ ...base, deploy: 'netlify', architecture: 'workspace', webDir: 'apps/web', pm: 'bun', packageManagerVersion: '1.4.5' });
  assert.match(files['netlify.toml'], /bun install --frozen-lockfile/);
  assert.match(files['netlify.toml'], /publish = "apps\/web\/dist"/);
  assert.match(files['netlify.toml'], /BUN_VERSION = "1\.4\.5"/);
  assert.match(files['netlify.toml'], /status = 200/);
});

test('Render uses the API Dockerfile and asks the operator for external database credentials', () => {
  const files = operationsFiles({ ...base, mode: 'backend', frontend: 'none', backend: 'express', database: 'postgres', deploy: 'render' });
  assert.match(files['render.yaml'], /runtime: docker/);
  assert.match(files['render.yaml'], /dockerfilePath: .\/Dockerfile.api/);
  assert.match(files['render.yaml'], /DATABASE_URL\n\s+sync: false/);
  assert.match(files['render.yaml'], /healthCheckPath: \/api\/ready/);
  assert.doesNotMatch(files['render.yaml'], /databases:/);
});

test('CI uses a frozen install for every selected manager and test-only database credentials', () => {
  for (const [pm, version, frozen] of [
    ['npm', '12.2.3', 'npm ci'], ['pnpm', '12.23.0', 'pnpm install --frozen-lockfile'],
    ['yarn', '4.19.0', 'yarn install --immutable'], ['bun', '1.4.5', 'bun install --frozen-lockfile']
  ]) {
    const config = operationsFiles({ ...full, pm, packageManagerVersion: version, database: 'postgres', ci: true })['.github/workflows/ci.yml'];
    assert.ok(config.includes(frozen));
    assert.ok(config.includes(version));
    assert.match(config, /contents: read/);
    assert.match(config, /persist-credentials: false/);
    assert.match(config, /TEST_DATABASE_URL:/);
    assert.match(config, /127\.0\.0\.1:5432:5432/);
    assert.match(config, /uses: actions\/checkout@[0-9a-f]{40}/);
  }
});

test('pure Python CI compiles, tests, and locks Python dependencies without installing Node', () => {
  const files = operationsFiles({ ...base, mode: 'backend', frontend: 'none', backend: 'fastapi', ci: true });
  const ci = files['.github/workflows/ci.yml'];
  assert.match(ci, /uv sync --locked/);
  assert.match(ci, /unittest discover -s tests/);
  assert.doesNotMatch(ci, /setup-node|npm ci/);
  assert.match(files['OPERATIONS.md'], /uv.lock/);
});

test('CI only calls the root build for a frontend-only project', () => {
  const ci = operationsFiles({ ...base, ci: true })['.github/workflows/ci.yml'];
  assert.match(ci, /npm run build/);
  assert.doesNotMatch(ci, /npm run test/);
});

test('only protected deployments ask the operator for a private bearer token', () => {
  const scope = { ...base, mode: 'backend', frontend: 'none', backend: 'hono', auth: 'bearer' };
  const local = operationsFiles({ ...scope, deploy: 'docker' });
  assert.match(local['compose.yaml'], /APP_API_TOKEN:\s*"\$\{APP_API_TOKEN:\?/);
  assert.match(local['OPERATIONS.md'], /APP_API_TOKEN/);
  const cloud = operationsFiles({ ...scope, deploy: 'render' });
  assert.match(cloud['render.yaml'], /APP_API_TOKEN\n\s+sync: false/);
  assert.doesNotMatch(operationsFiles({ ...scope, deploy: 'render', auth: 'none' })['render.yaml'], /APP_API_TOKEN/);
});
