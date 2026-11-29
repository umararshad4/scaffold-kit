import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolvePlan } from '../src/catalog.mjs';
import { render } from '../src/project.mjs';

const recipe = { backend: 'hono', runtime: 'node', database: 'sqlite', auth: 'session' };

test('session recipes keep secrets and dependencies scoped to the Hono API', () => {
  for (const mode of ['backend','fullstack']) {
    const plan = resolvePlan({ ...recipe, mode });
    const files = render(plan);
    const prefix = plan.apiDir ? plan.apiDir + '/' : '';
    const pkg = JSON.parse(files[prefix + 'package.json']);
    assert.equal(pkg.dependencies['better-auth'], '1.7.29');
    assert.ok(pkg.scripts['auth:migrate']);
    assert.match(files[prefix + '.env.example'], /^BETTER_AUTH_SECRET=$/m);
    assert.match(files[prefix + 'AUTH.md'], /api\/auth\/sign-out/);
    assert.match(files[prefix + 'migrations/auth/0001_accounts.sql'], /create table "kit_auth_session"/);
    assert.match(files[prefix + 'src/app.mjs'], /registerAccountRoutes/);
    assert.ok(files[prefix + 'tests/session.test.mjs']);
    for (const [file, text] of Object.entries(files).filter(([file]) => file.startsWith('apps/web/'))) {
      assert.ok(!text.includes('BETTER_AUTH_SECRET'), file);
    }
  }
  for (const auth of ['none','bearer']) {
    const files = render(resolvePlan({ ...recipe, auth, mode:'backend' }));
    assert.equal(files['AUTH.md'], undefined);
    assert.ok(!Object.hasOwn(JSON.parse(files['package.json']).dependencies, 'better-auth'));
  }
  for (const overrides of [{ backend:'express' },{ runtime:'bun' },{ database:'postgres' }]) {
    assert.throws(() => resolvePlan({ ...recipe, ...overrides }), /session/i);
  }
});

test('a generated session API installs, builds and exercises signup, login and revocation over HTTP', {
  skip: process.env.SCAFFOLD_RUN_SESSION_E2E !== '1' && 'Set SCAFFOLD_RUN_SESSION_E2E=1 to install generated dependencies.',
  timeout: 180000,
}, t => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-session-recipe-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  execFileSync(process.execPath, [fileURLToPath(new URL('../cli.mjs', import.meta.url)), 'create', 'account-api',
    '--mode', 'backend', '--backend', 'hono', '--database', 'sqlite', '--auth', 'session'], { cwd:dir });
  const cwd = join(dir, 'account-api');
  const command = process.env.npm_execpath;
  const viaNode = command?.endsWith('npm-cli.js');
  for (const args of [['install','--no-audit','--no-fund'],['run','build'],['test']]) {
    execFileSync(viaNode ? process.execPath : 'npm', viaNode ? [command,...args] : args, {
      cwd, timeout:100000, shell: !viaNode && process.platform === 'win32', stdio:'pipe',
    });
  }
});
