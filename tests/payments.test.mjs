import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { resolvePlan } from '../src/catalog.mjs';
import { createDirectory } from '../src/disk.mjs';
import { addPayments, paymentProviders, paymentsGuideLines } from '../src/payments.mjs';
import { render } from '../src/project.mjs';

function build(recipe, payments) {
  // render() applies the recipe's payments choice. A second call must leave the files unchanged.
  const plan = resolvePlan({ ...recipe, payments });
  const files = render(plan);
  const rendered = structuredClone(files);
  addPayments(plan, files);
  assert.deepEqual(files, rendered, 'addPayments is idempotent');
  return { plan, files, prefix: plan.apiDir ? plan.apiDir + '/' : '' };
}

const sdk = { stripe: ['stripe', '23.1.0'], polar: ['@polar-sh/sdk', '1.1.0'] };
const env = {
  stripe: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_ID'],
  polar: ['POLAR_ACCESS_TOKEN', 'POLAR_WEBHOOK_SECRET', 'POLAR_PRODUCT_ID', 'POLAR_SERVER'],
};

test('payments ship a provider, raw-body routes, env, guide and offline test for every JavaScript backend', () => {
  assert.deepEqual(paymentProviders, ['stripe', 'polar']);
  const recipes = [
    { backend: 'hono', mode: 'backend' },
    { backend: 'hono', mode: 'backend', runtime: 'bun', structure: 'layered' },
    { backend: 'fastify', mode: 'backend', database: 'sqlite' },
    { backend: 'express', mode: 'backend', structure: 'layered', auth: 'bearer' },
    { backend: 'hono' },
  ];
  for (const recipe of recipes) for (const provider of paymentProviders) {
    const { plan, files, prefix } = build(recipe, provider);
    const at = path => files[prefix + path];
    const feature = plan.structure === 'feature';
    const routes = at(feature ? 'src/features/payments/routes.mjs' : 'src/routes/payments.mjs');
    const module = at(feature ? 'src/features/payments/provider.mjs' : 'src/services/payments.mjs');
    const label = JSON.stringify(recipe) + ' ' + provider;
    assert.ok(routes && module, label);
    if (recipe.mode !== 'backend') assert.equal(prefix, 'apps/api/');
    assert.match(routes, /\/api\/payments\/checkout/);
    assert.match(routes, /\/api\/payments\/webhook/);
    assert.match(routes, feature ? /from '\.\/provider\.mjs'/ : /from '\.\.\/services\/payments\.mjs'/);
    assert.match(routes, { express: /express\.raw\(/, fastify: /parseAs: 'buffer'/, hono: /context\.req\.text\(\)/ }[plan.backend], label);
    assert.match(module, provider === 'stripe' ? /constructEventAsync/ : /webhooks\.validateEvent/);

    const app = at('src/app.mjs');
    assert.match(app, /import \{ registerPaymentRoutes \} from '\.\/(features\/payments\/routes|routes\/payments)\.mjs';/);
    assert.match(app, /paymentsEnv = process\.env,\n\} = \{\}\) \{/);
    assert.match(app, /registerPaymentRoutes\(app, paymentsEnv\);/);

    const pkg = JSON.parse(at('package.json'));
    assert.equal(pkg.dependencies[sdk[provider][0]], sdk[provider][1]);
    assert.deepEqual(Object.keys(pkg.dependencies), Object.keys(pkg.dependencies).toSorted());
    assert.equal(pkg.scripts.test, plan.runtime === 'bun' ? 'bun test' : 'node --test');
    const test = at('tests/payments.test.mjs');
    assert.match(test, provider === 'stripe' ? /generateTestHeaderStringAsync/ : /createHmac\('sha256'/);
    if (recipe.database === 'sqlite') assert.match(test, /SQLITE_PATH: ':memory:'/);

    const dotenv = at('.env.example');
    for (const key of [...env[provider], 'PUBLIC_APP_URL']) assert.match(dotenv, new RegExp('^' + key + '=', 'm'), label);
    if (recipe.database === 'sqlite') assert.match(dotenv, /^SQLITE_PATH=app\.sqlite\n\n# (Stripe|Polar)/m);
    if (recipe.auth === 'bearer') assert.match(dotenv, /^APP_API_TOKEN=$/m);
    assert.match(at('PAYMENTS.md'), provider === 'stripe' ? /stripe listen --forward-to localhost:3001\/api\/payments\/webhook/ : /sandbox\.polar\.sh/);
    assert.match(at('PAYMENTS.md'), /## Production checklist/);
    assert.match(paymentsGuideLines(plan).join('\n'), new RegExp('\\./' + prefix.replace('/', '\\/') + 'PAYMENTS\\.md'));
    for (const [file, text] of Object.entries(files).filter(([file]) => file.startsWith('apps/web/'))) {
      assert.ok(!/STRIPE_|POLAR_/.test(text), file);
    }
  }
});

test('payments are a no-op without a JavaScript API or a supported provider', () => {
  for (const [recipe, payments] of [
    [{ mode: 'frontend', frontend: 'react' }, 'stripe'],
    [{ backend: 'fastapi', mode: 'backend' }, 'stripe'],
    [{ backend: 'fastapi', frontend: 'vue' }, 'polar'],
    [{ backend: 'hono', mode: 'backend' }, undefined],
    [{ backend: 'hono', mode: 'backend' }, 'paddle'],
  ]) {
    const plan = { ...resolvePlan(recipe), payments };
    const files = render(plan);
    const before = structuredClone(files);
    addPayments(plan, files);
    assert.deepEqual(files, before, JSON.stringify(recipe));
    assert.deepEqual(paymentsGuideLines(plan), []);
  }
});

test('generated payment APIs install and pass their offline tests', {
  skip: process.env.SCAFFOLD_RUN_PAYMENTS_E2E !== '1' && 'Set SCAFFOLD_RUN_PAYMENTS_E2E=1 to install generated dependencies.',
  timeout: 600000,
}, async t => {
  const cases = [
    [{ backend: 'fastify', mode: 'backend', database: 'sqlite' }, 'stripe'],
    [{ backend: 'express', mode: 'backend', structure: 'layered' }, 'polar'],
    [{ backend: 'hono' }, 'stripe'],
    [{ backend: 'hono', mode: 'backend', runtime: 'bun' }, 'polar'],
  ];
  for (const [recipe, provider] of cases) {
    await t.test(JSON.stringify(recipe) + ' ' + provider, () => {
      const dir = mkdtempSync(join(tmpdir(), 'kit-payments-'));
      t.after(() => rmSync(dir, { recursive: true, force: true }));
      const { plan, files } = build(recipe, provider);
      createDirectory(join(dir, 'app'), files);
      const cwd = join(dir, 'app', plan.apiDir);
      const run = (command, args) => execFileSync(command, args, { cwd, timeout: 240000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      run('npm', ['install', '--no-audit', '--no-fund']);
      // The suite makes no network request: checkout answers 503 and webhooks are signed locally.
      const output = run('npm', ['test']);
      t.diagnostic(output.trim().split('\n').slice(-12).join('\n'));
    });
  }
});
