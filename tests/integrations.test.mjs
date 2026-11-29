import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { atLeast, catalogVersion, choices, resolvePlan } from '../src/catalog.mjs';
import { directory } from '../src/directory.mjs';
import { render } from '../src/project.mjs';
import { availableAdditions } from '../src/add.mjs';

const recipeIn = id => directory.find(g => g.id === id).rows.filter(r => r.kind === 'recipe').map(r => r.id);

test('each catalog category holds only its own area and every setting appears once', () => {
  assert.deepEqual(directory.map(g => g.id), ['project', 'frontend', 'backend', 'auth', 'payments', 'toolchain', 'repository', 'delivery', 'maintenance']);
  assert.deepEqual(recipeIn('project'), ['mode', 'architecture', 'structure', 'extras-project', 'presets']);
  assert.deepEqual(recipeIn('toolchain'), ['pm', 'lint', 'testing', 'hooks', 'extras-quality', 'python']);
  assert.deepEqual(recipeIn('repository'), ['license', 'updates', 'extras-repository']);
  assert.deepEqual(recipeIn('frontend'), ['frontend', 'language', 'router', 'query', 'style', 'ui', 'sync']);
  assert.deepEqual(recipeIn('backend'), ['backend', 'runtime', 'database', 'orm']);
  assert.deepEqual(recipeIn('auth'), ['auth']);
  assert.deepEqual(recipeIn('payments'), ['payments']);
  assert.deepEqual(recipeIn('delivery'), ['deploy', 'ci', 'release']);
  for (const key of [...Object.keys(choices), 'ci'])
    assert.equal(directory.filter(g => g.rows.some(r => r.id === key)).length, 1, key);
  const starters = Object.fromEntries(directory.flatMap(g => g.rows.filter(r => r.kind === 'starter').map(r => [r.id, r.options.map(o => o.value)])));
  assert.ok(starters['native-frontend'].includes('tanstack-start') && starters['native-frontend'].includes('next'));
  assert.ok(starters['native-backend'].includes('nest') && !starters['native-backend'].includes('next'));
});

test('new choices belong to the current revision and older recipes stay byte-identical', () => {
  assert.equal(catalogVersion, '2026-11-30.1');
  assert.ok(atLeast('2026-11-30.1', '2026-11-29.4') && !atLeast('2026-11-29.3', '2026-11-29.4') && !atLeast(undefined, '2026-11-29.1'));
  const legacy = resolvePlan({ catalogVersion: '2026-11-29.4' }).stack;
  assert.ok(!('query' in legacy) && !('payments' in legacy));
  assert.throws(() => resolvePlan({ catalogVersion: '2026-11-29.4', query: 'tanstack-query' }), /Upgrade the catalog to 2026-11-30.1/);
  assert.throws(() => resolvePlan({ catalogVersion: '2026-11-29.4', mode: 'frontend', deploy: 'vercel' }), /Upgrade the catalog/);
  const current = resolvePlan({}).stack;
  assert.equal(current.query, 'none');
  assert.equal(current.payments, 'none');
});

test('TanStack Query registers one client and adds a server-state panel per framework', () => {
  const cases = {
    react: ['@tanstack/react-query', 'QueryClientProvider client={queryClient}'],
    preact: ['@tanstack/preact-query', 'QueryClientProvider client={queryClient}'],
    vue: ['@tanstack/vue-query', '.use(VueQueryPlugin, { queryClient })'],
    svelte: ['@tanstack/svelte-query', null],
  };
  for (const [frontend, [pkg, provider]] of Object.entries(cases)) {
    for (const mode of ['frontend', 'fullstack']) {
      const plan = resolvePlan({ mode, frontend, query: 'tanstack-query' });
      const files = render(plan);
      const web = plan.webDir ? plan.webDir + '/' : '';
      const manifest = JSON.parse(files[web + 'package.json']);
      assert.ok(manifest.dependencies[pkg], frontend);
      const entry = Object.keys(files).find(f => f.startsWith(web + 'src/main.'));
      if (provider) assert.ok(files[entry].includes(provider), frontend + ' provider');
      const panel = Object.keys(files).find(f => f.includes('/QueryPanel.'));
      assert.ok(panel?.startsWith(web + 'src/features/data/'), frontend + ' panel');
      const home = Object.keys(files).find(f => /Home\.\w+$/.test(f));
      assert.match(files[home], /QueryPanel/);
      assert.match(files[web + 'src/queries.js'], mode === 'fullstack' ? /\/api\/health/ : /welcome\.json/);
      assert.equal(Object.hasOwn(files, web + 'public/welcome.json'), mode === 'frontend');
      assert.match(files['README.md'], /TanStack Query/);
    }
  }
  assert.throws(() => resolvePlan({ frontend: 'solid', query: 'tanstack-query' }), /Solid 2/);
  assert.throws(() => resolvePlan({ mode: 'backend', query: 'tanstack-query' }), /TanStack Query needs/);
  const layered = render(resolvePlan({ mode: 'frontend', frontend: 'react', structure: 'layered', query: 'tanstack-query' }));
  assert.match(layered['src/components/QueryPanel.tsx'], /from '\.\.\/queries\.js'/);
});

test('Vue TypeScript uses the compiler API vue-tsc can load, and older recipes keep their pin', () => {
  const current = JSON.parse(render(resolvePlan({ mode: 'frontend', frontend: 'vue' }))['package.json']);
  assert.equal(current.devDependencies.typescript, '6.0.3');
  const legacy = JSON.parse(render(resolvePlan({ mode: 'frontend', frontend: 'vue', catalogVersion: '2026-11-29.4' }))['package.json']);
  assert.equal(legacy.devDependencies.typescript, '7.0.2');
});

test('static hosts serve the web build with a client-route fallback', () => {
  const vercel = render(resolvePlan({ mode: 'frontend', deploy: 'vercel', pm: 'pnpm' }));
  const config = JSON.parse(vercel['vercel.json']);
  assert.equal(config.installCommand, 'pnpm install --frozen-lockfile');
  assert.equal(config.outputDirectory, 'dist');
  assert.deepEqual(config.rewrites, [{ source: '/(.*)', destination: '/index.html' }]);
  assert.match(vercel['.gitignore'], /^\.vercel\/$/m);
  const cloudflare = render(resolvePlan({ mode: 'frontend', architecture: 'workspace', deploy: 'cloudflare' }));
  assert.match(cloudflare['wrangler.jsonc'], /"directory": "\.\/apps\/web\/dist"/);
  assert.match(cloudflare['wrangler.jsonc'], /"not_found_handling": "single-page-application"/);
  const root = JSON.parse(cloudflare['package.json']);
  assert.ok(root.devDependencies.wrangler);
  assert.equal(root.scripts.deploy, 'npm run build && wrangler deploy');
  for (const deploy of ['vercel', 'cloudflare', 'netlify'])
    assert.throws(() => resolvePlan({ mode: 'fullstack', deploy }), /static frontend/);
});

test('API hosts build the API image, check readiness and list server secrets', () => {
  const fly = render(resolvePlan({ mode: 'backend', backend: 'hono', deploy: 'fly', database: 'postgres', payments: 'stripe' }));
  assert.match(fly['fly.toml'], /dockerfile = "Dockerfile\.api"/);
  assert.match(fly['fly.toml'], /path = "\/api\/ready"/);
  assert.ok(fly['Dockerfile.api']);
  assert.match(fly['OPERATIONS.md'], /fly secrets set DATABASE_URL=… STRIPE_SECRET_KEY=…/);
  const railway = render(resolvePlan({ mode: 'backend', backend: 'fastapi', deploy: 'railway' }));
  assert.equal(JSON.parse(railway['railway.json']).deploy.healthcheckPath, '/api/ready');
  const blueprint = render(resolvePlan({ mode: 'backend', backend: 'express', deploy: 'render', payments: 'polar' }))['render.yaml'];
  assert.match(blueprint, /POLAR_WEBHOOK_SECRET/);
  for (const deploy of ['fly', 'railway', 'render']) {
    assert.throws(() => resolvePlan({ mode: 'fullstack', deploy }), /standalone backend/);
    assert.throws(() => resolvePlan({ mode: 'backend', deploy, database: 'sqlite' }), /stateless containers/);
  }
});

test('payments are recipe choices for JavaScript APIs and appear in the generated guide', () => {
  const files = render(resolvePlan({ backend: 'hono', payments: 'polar' }));
  assert.ok(files['apps/api/PAYMENTS.md']);
  assert.ok(JSON.parse(files['apps/api/package.json']).dependencies['@polar-sh/sdk']);
  assert.match(files['README.md'], /PAYMENTS\.md/);
  assert.throws(() => resolvePlan({ backend: 'fastapi', payments: 'stripe' }), /JavaScript API/);
});

test('day-two additions offer the new integrations only where the recipe allows them', () => {
  const ids = plan => availableAdditions(plan).map(a => a.value);
  const web = ids(resolvePlan({ mode: 'frontend', frontend: 'vue' }));
  assert.ok(['tanstack-query', 'vercel', 'cloudflare', 'netlify'].every(id => web.includes(id)));
  assert.ok(!web.includes('stripe') && !web.includes('fly'));
  const api = ids(resolvePlan({ mode: 'backend', backend: 'fastify' }));
  assert.ok(['stripe', 'polar', 'fly', 'railway', 'render'].every(id => api.includes(id)));
  assert.ok(!api.includes('tanstack-query') && !api.includes('vercel'));
  assert.ok(!ids(resolvePlan({ frontend: 'solid' })).includes('tanstack-query'));
});

test('generated query projects build and the Cloudflare config passes a wrangler dry run', { skip: !process.env.SCAFFOLD_INTEGRATIONS_E2E && 'Set SCAFFOLD_INTEGRATIONS_E2E=1 to install generated dependencies.' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'scaffold-integrations-'));
  try {
    for (const [name, input] of Object.entries({
      vue: { mode: 'frontend', frontend: 'vue', query: 'tanstack-query', deploy: 'cloudflare' },
      svelte: { mode: 'fullstack', frontend: 'svelte', backend: 'hono', query: 'tanstack-query' },
      preact: { mode: 'frontend', frontend: 'preact', language: 'javascript', query: 'tanstack-query', deploy: 'vercel' },
    })) {
      const dir = join(root, name);
      for (const [file, body] of Object.entries(render(resolvePlan({ name, ...input })))) {
        mkdirSync(dirname(join(dir, file)), { recursive: true });
        writeFileSync(join(dir, file), body);
      }
      const run = (...args) => execFileSync('npm', args, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
      run('install', '--no-audit', '--no-fund');
      run('run', 'build');
      if (input.deploy === 'cloudflare') assert.match(execFileSync('npx', ['wrangler', 'deploy', '--dry-run'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' }), /dry-run/i);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
