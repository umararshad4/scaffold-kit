import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { apiFiles } from '../src/api.mjs';
import { managers } from '../src/catalog.mjs';
import { managerCommand } from '../src/disk.mjs';
import { operationsFiles } from '../src/operations.mjs';

const app = {
  name: 'runtime-test', mode: 'backend', frontend: 'none', backend: 'hono',
  architecture: 'single', structure: 'feature', apiDir: '', webDir: '', remoteDir: '',
  runtime: 'bun', pm: 'npm', packageManagerVersion: managers.npm.version,
  ci: true, deploy: 'docker', database: 'sqlite', orm: 'none', auth: 'bearer',
};

test('Hono can run and build with Bun independently of its installer', () => {
  const files = apiFiles(app);
  const pkg = JSON.parse(files['package.json']);
  assert.equal(pkg.engines.bun, managers.bun.version);
  assert.equal(pkg.dependencies['@hono/node-server'], undefined);
  assert.match(pkg.scripts.build, /bun build/);
  assert.equal(pkg.scripts.start, 'bun dist/server.mjs');
  assert.equal(pkg.scripts.test, 'bun test');
  assert.match(files['src/app.mjs'], /Bun\.serve/);
  assert.match(files['src/infrastructure/database.mjs'], /bun:sqlite/);
});

test('Bun API delivery provisions the runtime alongside each selected installer', () => {
  for (const [pm, {version}] of Object.entries(managers)) {
    const files = operationsFiles({ ...app, pm, packageManagerVersion: version });
    assert.equal(files['Dockerfile.api'].split('COPY --from=oven/bun:').length, 2);
    assert.ok(files['Dockerfile.api'].includes('oven/bun:' + managers.bun.version));
    assert.match(files['Dockerfile.api'], /CMD \["bun", "dist\/server\.mjs"\]/);
    const ci = files['.github/workflows/ci.yml'];
    assert.equal(ci.split('uses: oven-sh/setup-bun@').length, 2);
    assert.ok(ci.includes("bun-version: '" + managers.bun.version + "'"));
    assert.ok(ci.includes(pm + ' run test'));
    assert.ok(ci.includes([pm, ...managers[pm].frozen].join(' ')));
  }
});

test('choosing Bun only as the installer keeps the Node Hono runtime', () => {
  const plan = { ...app, pm: 'bun', runtime: 'node', packageManagerVersion: managers.bun.version };
  const files = apiFiles(plan);
  assert.match(files['src/app.mjs'], /getRequestListener/);
  assert.match(JSON.parse(files['package.json']).scripts.start, /^node /);
  assert.match(operationsFiles(plan)['Dockerfile.api'], /CMD \["node", "src\/server\.mjs"\]/);
});

// Explicit install and production HTTP check. Requires all four managers (or Corepack) and pinned Bun.
if (process.env.SCAFFOLD_BUN_E2E === '1') {
  for (const pm of Object.keys(managers)) {
    test(pm + ' installs a Hono project that serves SQLite over HTTP on Bun', { timeout: 120_000 }, async t => {
      const root = mkdtempSync(join(tmpdir(), 'scaffold-bun-test-'));
      t.after(() => rmSync(root, { recursive: true, force: true }));
      const project = join(root, 'service');
      const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
      const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8', timeout: 75_000 });
      run('create', project, '--mode', 'backend', '--backend', 'hono', '--runtime', 'bun', '--pm', pm, '--install');
      run('add', 'sqlite', project, '--apply');
      run('install', project);
      const checks = JSON.parse(run('doctor', project, '--json'));
      assert.ok(checks.some(check => check.item === 'runtime' && check.ok));
      assert.ok(checks.every(check => check.ok));
      const [manager, ...args] = managerCommand({ pm, packageManagerVersion: managers[pm].version }, project);
      const options = { cwd: project, timeout: 75_000, shell: process.platform === 'win32' && manager !== 'bun' };
      execFileSync(manager, [...args, 'run', 'build'], options);
      execFileSync(manager, [...args, 'run', 'test'], options);
      const proc = spawn('bun', ['dist/server.mjs'], {
        cwd: project, env: { ...process.env, HOST: '127.0.0.1', PORT: '0' }, timeout: 15_000,
      });
      const exit = once(proc, 'exit');
      try {
        const lines = createInterface({ input: proc.stdout });
        const { value: line } = await lines[Symbol.asyncIterator]().next();
        lines.close();
        const port = /^API listening on port (\d+)$/.exec(line)?.[1];
        assert.ok(port, 'production server should report its bound port');
        const base = 'http://127.0.0.1:' + port;
        assert.deepEqual(await (await fetch(base + '/api/health')).json(), { status: 'ok', framework: 'hono', runtime: 'bun' });
        assert.deepEqual(await (await fetch(base + '/api/ready')).json(), { status: 'ready' });
      } finally {
        proc.kill('SIGTERM');
        await exit;
      }
    });
  }
}
