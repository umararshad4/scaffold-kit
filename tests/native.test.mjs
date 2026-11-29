import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));

function run(args, env = process.env) {
  return spawnSync(process.execPath, [cli, 'native', ...args], {
    env, encoding: 'utf8', maxBuffer: 1024 * 1024,
  });


}

const ids = ['next', 'astro', 'nest', 'nuxt', 'tanstack-start', 'sveltekit', 'react-router', 'solid-start', 'elysia'];
const entries = { next: 'src/app/page.tsx', astro: 'src/pages/index.astro', nest: 'src/main.ts', nuxt: 'app/app.vue',
  'tanstack-start': 'src/router.tsx', sveltekit: 'src/routes/+page.svelte', 'react-router': 'app/root.tsx',
  'solid-start': 'src/app.tsx', elysia: 'main.ts' };

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'native check '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('lists every maintainer and produces a complete offline plan without reserving a directory', t => {
  const root = scratch(t);
  const list = run(['list', '--json']);
  assert.equal(list.status, 0, list.stderr);
  const rows = JSON.parse(list.stdout);
  assert.deepEqual(rows.map(row => row.id), ids);
  assert.deepEqual(rows.filter(row => row.category === 'backend').map(row => row.id), ['nest', 'elysia']);
  assert.ok(rows.every(row => ['frontend', 'backend'].includes(row.category)));
  assert.match(run(['--help']).stdout, new RegExp('Starters: ' + ids.join(', ') + '\\.'));
  for (const id of [...ids, 'nestjs', 'nextjs']) {
    const dest = join(root, id + '-project');
    const row = run(['plan', id, dest, '--json']);
    assert.equal(row.status, 0, row.stderr);
    const plan = JSON.parse(row.stdout);
    assert.equal(plan.destination, dest);
    assert.equal(plan.packageManager, 'npm');
    assert.match(plan.generator, /@\d+\.\d+\.\d+$/);
    assert.ok(plan.command.includes('--package=' + plan.generator));
    assert.equal(plan.readme, 'README.md');
    assert.equal(existsSync(dest), false);
  }
  assert.deepEqual(readdirSync(root), []);
});

test('plans project-manager-specific commands for each official starter', t => {
  const root = scratch(t);
  // These generators have no package-manager option when installation is skipped.
  const managerless = ['astro', 'sveltekit', 'solid-start', 'elysia'];
  for (const id of ids) {
    for (const manager of ['pnpm', 'yarn', 'bun']) {
      const result = run(['plan', id, join(root, 'demo'), '--pm', manager, '--json']);
      assert.equal(result.status, 0, result.stderr);
      const plan = JSON.parse(result.stdout);
      assert.equal(plan.packageManager, manager);
      assert.equal(plan.nextSteps[0], manager + ' install');
      if (!managerless.includes(id)) assert.ok(plan.command.includes(id === 'next' ? '--use-' + manager : manager));
    }
  }
});

test('plans the added upstream starters with fixed non-interactive commands', t => {
  const root = scratch(t);
  const expected = {
    sveltekit: ['frontend', ['sv@1.4.0', 'sv', 'create', 'demo', '--template', 'minimal', '--types', 'ts', '--no-add-ons', '--no-install']],
    'react-router': ['frontend', ['create-react-router@8.5.1', 'create-react-router', 'demo', '--template',
      'https://github.com/remix-run/react-router-templates/tree/338a991a4c4d2474ea8d3699cfcd5a77a27c9424/default',
      '--package-manager', 'npm', '--no-install', '--no-git-init', '--no-agent-skills', '--no-motion', '--yes']],
    'solid-start': ['frontend', ['create-solid@0.12.0', 'create-solid', 'demo', '--template', 'basic', '--solidstart', '--v2', '--ts']],
    elysia: ['backend', ['create-elysia@0.1.0', 'create-elysia', 'demo', '--template', 'bun']],
  };
  for (const [id, [category, [generator, ...args]]] of Object.entries(expected)) {
    const result = run(['plan', id, join(root, 'demo'), '--json']);
    assert.equal(result.status, 0, result.stderr);
    const plan = JSON.parse(result.stdout);
    assert.equal(plan.category, category);
    assert.equal(plan.entry, entries[id]);
    assert.equal(plan.generator, generator);
    assert.deepEqual(plan.command, ['npm', 'exec', '--yes', '--package=' + generator, '--', ...args]);
    assert.ok(plan.docs.startsWith('https://'));
    assert.equal(plan.nextSteps.at(-1), 'npm run ' + (id === 'elysia' ? 'start' : 'dev'));
    assert.equal(run(['plan', id, join(root, 'demo'), '--ui', 'radix']).status === 0, false);
  }
});

test('refuses bad names, unsupported flags, existing files and dangling symlinks before starting a generator', t => {
  const root = scratch(t);
  writeFileSync(join(root, 'existing'), 'keep');
  for (const args of [
    ['create', 'astro', join(root, 'existing')],
    ['create', 'unknown', join(root, 'new-app')],
    ['plan', 'next', join(root, 'Invalid Name')],
    ['plan', 'next', join(root, 'nul')],
    ['create', 'nest', join(root, 'new-app'), '--unexpected'],
    ['plan', 'next', join(root, 'new-app'), '--pm', 'invalid'],
    ['create', 'nuxt', join(root, 'missing', 'new-app')],
  ]) assert.notEqual(run(args).status, 0, args.join(' '));
  if (process.platform !== 'win32') {
    symlinkSync(join(root, 'no-such-dir'), join(root, 'link'));
    assert.match(run(['create', 'astro', join(root, 'link')]).stderr, /exists/i);
  }
  assert.equal(readFileSync(join(root, 'existing'), 'utf8'), 'keep');
  assert.equal(existsSync(join(root, 'new-app')), false);
});

// Explicit network check: SCAFFOLD_NATIVE_E2E=1 node --test tests/native.test.mjs
if (process.env.SCAFFOLD_NATIVE_E2E === '1') {
  test('creates every official starter and preserves their original files', t => {
    const root = scratch(t);
    for (const [id, entry] of Object.entries(entries)) {
      const dest = join(root, 'from-' + id);
      const result = run(['create', id, dest, '--json']);
      assert.equal(result.status, 0, result.stderr);
      const report = JSON.parse(result.stdout);
      assert.ok(report.fileCount > 5);
      assert.deepEqual(report.addedFiles, [...(id === 'nest' ? ['.gitignore'] : id === 'tanstack-start' ? ['src/routes/status.tsx'] : []), 'scaffold-native.json']);
      assert.ok(existsSync(join(dest, '.gitignore')));
      assert.ok(existsSync(join(dest, entry)));
      const diff = () => JSON.parse(spawnSync(process.execPath, [cli, 'diff', dest, '--json'], { encoding: 'utf8' }).stdout);
      assert.deepEqual(diff(), []);
      writeFileSync(join(dest, 'README.md'), 'developer edits');
      assert.deepEqual(diff(), [{ file: 'README.md', state: 'modified' }]);
      assert.ok(existsSync(join(dest, 'README.md')));
      assert.equal(JSON.parse(readFileSync(join(dest, 'package.json'))).name, 'from-' + id);
      for (const item of ['.git', 'node_modules', 'stackkit.json']) assert.equal(existsSync(join(dest, item)), false);
      if (id === 'next') assert.deepEqual([...readFileSync(join(dest, 'src/app/favicon.ico')).subarray(0, 4)], [0, 0, 1, 0]);
      assert.match(run(['create', id, dest]).stderr, /exists/i);
    }
  });

  test('upstream failure leaves the destination free, and simultaneous creates have one winner', async t => {
    const root = scratch(t);
    const cache = join(root, 'unusable-cache');
    const dest = join(root, 'racing-app');
    writeFileSync(cache, 'not a directory');
    const args = ['create', 'next', dest, '--json'];
    const failed = run(args, { ...process.env, npm_config_cache: cache });
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /failed/);
    assert.equal(existsSync(dest), false);

    const create = () => promisify(execFile)(process.execPath, [cli, 'native', ...args]);
    const outcomes = await Promise.allSettled([create(), create()]);
    assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
    assert.match(outcomes.find(outcome => outcome.status === 'rejected').reason.stderr, /exists/i);
    assert.ok(existsSync(join(dest, 'src/app/page.tsx')));
  });
}
