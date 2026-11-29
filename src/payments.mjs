import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

export const paymentProviders = ['stripe', 'polar'];

const sdk = { stripe: { stripe: '23.1.0' }, polar: { '@polar-sh/sdk': '1.1.0' } };
const names = { stripe: 'Stripe', polar: 'Polar' };
const layouts = {
  feature: { provider: 'features/payments/provider.mjs', routes: 'features/payments/routes.mjs' },
  layered: { provider: 'services/payments.mjs', routes: 'routes/payments.mjs' },
};
const testOptions = {
  none: '',
  sqlite: ", databaseEnv: { SQLITE_PATH: ':memory:' }",
  postgres: ', databaseEnv: { DATABASE_URL: process.env.TEST_DATABASE_URL }',
};

function template(file, values = {}) {
  const source = readFileSync(new URL('../templates/api/payments/' + file, import.meta.url), 'utf8');
  return source.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw Error('Missing payments template value ' + key);
    return values[key];
  });
}

function enabled(plan) {
  return paymentProviders.includes(plan.payments) && plan.hasApi && !plan.python;
}

function envBlock(plan) {
  const appUrl = plan.hasWeb ? 'http://localhost:5173' : 'http://127.0.0.1:3001';
  const keys = plan.payments === 'stripe'
    ? ['# Stripe test-mode keys. See PAYMENTS.md.', 'STRIPE_SECRET_KEY=', 'STRIPE_WEBHOOK_SECRET=', 'STRIPE_PRICE_ID=']
    : ['# Polar organization access token and product. See PAYMENTS.md.', 'POLAR_ACCESS_TOKEN=', 'POLAR_WEBHOOK_SECRET=', 'POLAR_PRODUCT_ID=',
      '# sandbox or production.', 'POLAR_SERVER=sandbox'];
  return [...keys, '# Browser page that checkout returns to.', 'PUBLIC_APP_URL=' + appUrl, ''].join('\n');
}

function insertAfterLine(source, anchor, text, file) {
  const start = source.indexOf(anchor);
  if (start === -1) throw Error('Cannot wire payments into ' + file + ': missing ' + JSON.stringify(anchor));
  const end = source.indexOf('\n', start) + 1;
  return source.slice(0, end) + text + source.slice(end);
}

function wireApplication(source, routesModule, file) {
  if (!source.includes('\n} = {}) {')) throw Error('Cannot wire payments into ' + file + ': missing startApi options');
  let out = insertAfterLine(source, 'import { registerRoutes } from ', "import { registerPaymentRoutes } from './" + routesModule + "';\n", file);
  out = out.replace('\n} = {}) {', '\n  paymentsEnv = process.env,\n} = {}) {');
  return insertAfterLine(out, '  registerRoutes(app', '  registerPaymentRoutes(app, paymentsEnv);\n', file);
}

export function addPayments(plan, files) {
  if (!enabled(plan)) return;
  const provider = plan.payments;
  const layout = layouts[plan.structure] ?? layouts.feature;
  const path = relative => posix.join(plan.apiDir, relative);
  if (Object.hasOwn(files, path('src/' + layout.routes))) return; // Already applied by render().
  const providerModule = posix.relative(posix.dirname(layout.routes), layout.provider);
  const handlers = template('routes/handlers.mjs', { PROVIDER_MODULE: providerModule.startsWith('.') ? providerModule : './' + providerModule });

  files[path('src/' + layout.provider)] = template(provider + '.mjs');
  files[path('src/' + layout.routes)] = template('routes/' + plan.backend + '.mjs', { HANDLERS: handlers });
  files[path('src/app.mjs')] = wireApplication(files[path('src/app.mjs')], layout.routes, path('src/app.mjs'));
  files[path('tests/payments.test.mjs')] = template(provider + '.test.mjs', { TEST_OPTIONS: testOptions[plan.database] ?? '' });
  files[path('PAYMENTS.md')] = template(provider + '.md', {
    PM: plan.pm, PROVIDER_FILE: 'src/' + layout.provider, ROUTES_FILE: 'src/' + layout.routes,
  });

  const env = path('.env.example');
  files[env] = files[env] ? files[env].replace(/\n*$/, '\n\n') + envBlock(plan) : envBlock(plan);

  // The default test scripts (node --test, bun test) discover tests/payments.test.mjs.
  const manifest = path('package.json');
  const pkg = JSON.parse(files[manifest]);
  const dependencies = { ...pkg.dependencies, ...sdk[provider] };
  pkg.dependencies = Object.fromEntries(Object.keys(dependencies).sort().map(key => [key, dependencies[key]]));
  files[manifest] = JSON.stringify(pkg, null, 2) + '\n';
}

export function paymentsGuideLines(plan) {
  if (!enabled(plan)) return [];
  const prefix = plan.apiDir ? plan.apiDir + '/' : '';
  return [
    '## Payments', '',
    'The API creates hosted ' + names[plan.payments] + ' checkouts at `POST /api/payments/checkout` and verifies signed webhooks at `POST /api/payments/webhook`. ' +
      'Set the keys in ' + prefix + '.env and follow [the payments guide](./' + prefix + 'PAYMENTS.md) for test mode, local webhooks and the production checklist.', '',
  ];
}
