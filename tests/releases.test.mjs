import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { newProjectReleaseFiles, releaseSetup } from '../src/releases.mjs';

const workflow = '.github/workflows/scaffold-release.yml';
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'scaffold-releases-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function put(root, path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

for (const [kind, manifest, body] of [
  ['JS', 'package.json', '{"name":"sample","version":"1.0.0"}'],
  ['Python', 'pyproject.toml', '[project]\nname="sample"'],
  ['documentation', 'README.md', '# Sample'],
]) {
  test('tag release preview, apply and replay in an existing ' + kind + ' repo', (t) => {
    const root = fixture(t);
    put(root, manifest, body);
    put(root, '.github/workflows/ci.yml', 'name: CI\non: push\n');
    const plan = releaseSetup(root);
    assert.equal(plan.conflicts.length, 0);
    assert.ok(
      plan.changes.some((change) => change.file === workflow && change.diff.includes('gh release create')),
    );
    assert.ok(!existsSync(join(root, workflow)));
    const result = releaseSetup(root, { apply: true });
    assert.deepEqual(result.changes, plan.changes);
    assert.deepEqual(releaseSetup(root, { apply: true }).changes, []);
    assert.equal(readFileSync(join(root, manifest), 'utf8'), body);
    assert.equal(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8'), 'name: CI\non: push\n');
  });
}
test('conflicting release automation and symlinks stop all writes', (t) => {
  const root = fixture(t);
  for (const path of [
    '.changeset/config.json',
    'release-please-config.json',
    '.github/workflows/deploy.yml',
    workflow,
  ]) {
    put(root, path, path.endsWith('yml') ? 'run: gh release create v1' : '{}');
    assert.ok(releaseSetup(root, { apply: true }).conflicts.length, path);
    rmSync(join(root, path));
    if (path.startsWith('.changeset')) rmSync(join(root, '.changeset'), { recursive: true });
    assert.ok(!existsSync(join(root, 'SCAFFOLD-RELEASE.md')));
  }
  rmSync(join(root, '.github'), { recursive: true });
  const outside = fixture(t);
  symlinkSync(outside, join(root, '.github'), 'dir');
  assert.throws(() => releaseSetup(root, { apply: true }), /regular|symlink|directory/i);
  assert.ok(!existsSync(join(outside, 'workflows')));
});
test('release policies preserve existing files, infer current setup, and reject an incompatible policy', (t) => {
  for (const policy of ['release-please', 'changesets']) {
    const root = fixture(t);
    put(root, 'package.json', '{"name":"sample","version":"0.1.0","private":true}');
    const applied = releaseSetup(root, { policy, apply: true });
    assert.equal(applied.conflicts.length, 0);
    assert.deepEqual(releaseSetup(root).changes, []);
    assert.ok(releaseSetup(root, { policy: 'tags', apply: true }).conflicts.length);
    const yaml = readFileSync(join(root, workflow), 'utf8');
    assert.match(yaml, /pull-requests: write/);
    assert.match(yaml, /@[a-f0-9]{40}/);
  }
  assert.throws(() => releaseSetup(fixture(t), { policy: 'changesets' }), /package.json/i);
});
test('tag workflow verifies a real asset and submits matching SHA256SUMS to the release client', (t) => {
  const root = fixture(t);
  const name = 'bundle-1.2.3.tgz';
  put(root, 'dist/' + name, 'real asset bytes');
  const expected = createHash('sha256').update('real asset bytes').digest('hex');
  const result = releaseSetup(root, { assets: ['dist/bundle-{version}.tgz'], apply: true });
  assert.equal(result.conflicts.length, 0);
  const yaml = readFileSync(join(root, workflow), 'utf8');
  const shell = yaml
    .split('        run: |\n')
    .at(-1)
    .trimEnd()
    .split('\n')
    .map((line) => line.slice(10))
    .join('\n');
  put(
    root,
    'bin/gh',
    '#!/bin/bash\nif [[ "$2" == view ]]; then exit 1; fi\n[[ "$1 $2" == "release create" ]] || exit 2\nfor f in "$@"; do if [[ -f "$f" ]]; then cp "$f" "$CAPTURE/"; fi; done\n',
  );
  const { chmodSync } = process.getBuiltinModule('fs');
  chmodSync(join(root, 'bin/gh'), 0o755);
  const capture = fixture(t);
  const env = {
    ...process.env,
    GITHUB_REPOSITORY: 'owner/private',
    GITHUB_REF_NAME: 'v1.2.3',
    RUNNER_TEMP: fixture(t),
    CAPTURE: capture,
    PATH: join(root, 'bin') + ':' + process.env.PATH,
  };
  const run = () =>
    spawnSync('bash', ['-euo', 'pipefail', '-c', shell], { cwd: root, env, encoding: 'utf8' });
  let exec = run();
  assert.equal(exec.status, 0, exec.stderr);
  assert.equal(readFileSync(join(capture, 'SHA256SUMS'), 'utf8'), expected + '  ' + name + '\n');
  assert.equal(readFileSync(join(capture, name), 'utf8'), 'real asset bytes');
  rmSync(join(root, 'dist', name));
  symlinkSync(join(capture, name), join(root, 'dist', name));
  exec = run();
  assert.notEqual(exec.status, 0);
});

test('generated release files match post-create plans, optional publishers can be added independently', (t) => {
  for (const policy of ['tags', 'release-please', 'changesets']) {
    const root = fixture(t);
    const files = {
      'package.json': '{"name":"sample","version":"1.0.0"}',
      'package-lock.json': '{}',
      'pyproject.toml': '[project]\nname="sample"',
      Dockerfile: 'FROM scratch\n',
    };
    for (const [name, text] of Object.entries(files)) put(root, name, text);
    const generated = newProjectReleaseFiles(files, policy);
    for (const [name, text] of Object.entries(generated)) put(root, name, text);
    assert.deepEqual(releaseSetup(root).changes, []);
    for (const publish of ['npm', 'pypi', 'container']) {
      const step = releaseSetup(root, { publish: [publish], apply: true });
      assert.deepEqual(step.conflicts, []);
      assert.deepEqual(
        step.changes.map((c) => c.file),
        ['.github/workflows/scaffold-publish-' + publish + '.yml'],
      );
      const yml = readFileSync(join(root, step.changes[0].file), 'utf8');
      assert.match(yml, /on: workflow_dispatch/);
      assert.match(yml, /github.ref_type == 'tag'/);
      assert.match(yml, /environment: release/);
      assert.deepEqual(releaseSetup(root).changes, []);
    }
  }
});
test('refuses ambiguous assets, unexpected preexisting asset lists and missing publication prerequisites', (t) => {
  const root = fixture(t);
  for (const assets of [
    ['../secret'],
    ['link//file'],
    ['x/foo', 'y/foo'],
    ['bad/{other}.tgz'],
    ['dist/.git/token'],
    ['x/SHA256SUMS'],
  ]) {
    assert.throws(() => releaseSetup(root, { assets, apply: true }), /asset path/);
  }
  for (const publish of ['npm', 'pypi', 'container'])
    assert.throws(() => releaseSetup(root, { publish: [publish], apply: true }), /requires/);
  put(root, '.github/scaffold-release-assets.txt', 'dist/custom.tgz\n');
  assert.ok(releaseSetup(root, { apply: true }).conflicts.length);
  assert.ok(!existsSync(join(root, workflow)));
});
if (process.env.SCAFFOLD_RELEASE_E2E === '1') {
  test('real Changesets run versions private packages and affected dependents independently', (t) => {
    const root = fixture(t);
    put(
      root,
      'package.json',
      JSON.stringify({ name: 'test-workspace', private: true, workspaces: ['packages/*'] }),
    );
    for (const [name, dependencies] of [
      ['core', {}],
      ['app', { '@demo/core': '^1.0.0' }],
      ['other', {}],
    ]) {
      put(
        root,
        'packages/' + name + '/package.json',
        JSON.stringify({ name: '@demo/' + name, private: true, version: '1.0.0', dependencies }),
      );
    }
    function run(bin, args) {
      const p = spawnSync(bin, args, { cwd: root, encoding: 'utf8', timeout: 120000 });
      assert.equal(p.status, 0, p.stderr + '\n' + p.stdout);
    }
    run('git', ['init', '-b', 'main']);
    run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--offline', '--no-audit']);
    assert.deepEqual(releaseSetup(root, { policy: 'changesets', apply: true }).conflicts, []);
    put(root, '.changeset/bump-core.md', '---\n"@demo/core": major\n---\n\nChange public API.\n');
    run('bash', ['.github/scripts/scaffold-version.sh']);
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
    assert.equal(lock.packages['packages/core'].version, '2.0.0');
    run('npm', ['ci', '--ignore-scripts', '--offline', '--no-audit']);
    const pkg = (name) => JSON.parse(readFileSync(join(root, 'packages/' + name + '/package.json'), 'utf8'));
    assert.equal(pkg('core').version, '2.0.0');
    assert.equal(pkg('other').version, '1.0.0');
    assert.equal(pkg('app').version, '1.0.1');
    assert.equal(pkg('app').dependencies['@demo/core'], '^2.0.0');
    assert.deepEqual(releaseSetup(root).changes, []);
  });
}

test('a reviewed release preview cannot apply after relevant files change', (t) => {
  const root = fixture(t);
  const preview = releaseSetup(root);
  put(root, '.github/workflows/release.yml', 'name: Existing Release\n');
  assert.throws(() => releaseSetup(root, { apply: true, reviewed: preview }), /changed since your preview/);
  assert.ok(!existsSync(join(root, workflow)));
  rmSync(join(root, '.github/workflows/release.yml'));
  assert.equal(releaseSetup(root, { apply: true, reviewed: preview }).applied, true);
  const configured = releaseSetup(root);
  put(root, '.github/scaffold-release-assets.txt', 'dist/new.tgz\n');
  assert.throws(
    () => releaseSetup(root, { apply: true, reviewed: configured }),
    /changed since your preview/,
  );
});
test('npm publication requires an npm lock that its frozen installer can consume', (t) => {
  const root = fixture(t);
  put(root, 'package.json', '{"name":"demo","version":"1.0.0"}');
  put(root, 'bun.lock', '{}');
  assert.throws(() => releaseSetup(root, { publish: ['npm'], apply: true }), /requires package-lock.json/);
  assert.ok(!existsSync(join(root, workflow)));
});
