import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 10000 });
}
function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'scaffold-kit-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('plan previews the selected mixed workspace without writing it', (t) => {
  const cwd = scratch(t);
  const r = run(['plan', 'portal', '--frontend', 'vue', '--backend', 'fastapi', '--pm', 'yarn', '--json'], cwd);
  assert.equal(r.status, 0, r.stderr);
  const plan = JSON.parse(r.stdout);
  assert.equal(plan.stack.architecture, 'workspace');
  assert.ok(plan.files.includes('apps/api/pyproject.toml'));
  assert.ok(plan.files.includes('apps/web/package.json'));
  assert.ok(plan.files.includes('.yarnrc.yml'));
  assert.equal(existsSync(join(cwd, 'portal')), false);
  writeFileSync(join(cwd, 'preview.json'), r.stdout);
  const replay = run(['create', 'copy', '--config', 'preview.json', '--json'], cwd);
  assert.equal(replay.status, 0, replay.stderr);
  assert.deepEqual(JSON.parse(replay.stdout).stack, plan.stack);
  const named = run(['plan', 'portal', '--architecture', 'monorepo', '--package-manager', 'yarn', '--frontend', 'vue', '--backend', 'fastapi', '--json'], cwd);
  assert.equal(named.status, 0, named.stderr);
  assert.deepEqual(JSON.parse(named.stdout).stack, plan.stack);
});

test('replay preserves the project name, deterministic bytes and a readable guide', (t) => {
  const cwd = scratch(t);
  const first = run(['create', 'first', '--preset', 'microfrontends', '--sync', 'yjs', '--pm', 'bun'], cwd);
  assert.equal(first.status, 0, first.stderr);
  const config = join(cwd, 'first', 'stackkit.json');
  const second = run(['create', 'copy', '--config', config, '--json'], cwd);
  assert.equal(second.status, 0, second.stderr);
  const result = JSON.parse(second.stdout);
  for (const file of result.files) {
    assert.deepEqual(readFileSync(join(cwd, 'copy', file)), readFileSync(join(cwd, 'first', file)), file);
  }
  assert.match(readFileSync(join(cwd, 'first', 'README.md'), 'utf8'), /VITE_REMOTE_URL/);
  writeFileSync(join(cwd, 'copy', 'README.md'), 'my edits');
  const diff = run(['diff', 'copy', '--json'], cwd);
  assert.equal(diff.status, 1);
  assert.deepEqual(JSON.parse(diff.stdout), [{ file: 'README.md', state: 'modified' }]);
  assert.equal(readFileSync(join(cwd, 'copy', 'README.md'), 'utf8'), 'my edits');
});

test('invalid recipes fail before any writes and name an actionable constraint', (t) => {
  const cwd = scratch(t);
  const bad = [
    [['--mode', 'frontend', '--db', 'postgres'], /need an API/],
    [['--mode', 'backend', '--backend', 'fastapi', '--pm', 'bun'], /uses uv/],
    [['--mode', 'backend', '--deploy', 'render', '--db', 'sqlite'], /stateless containers/],
    [['--architecture', 'microfrontend', '--deploy', 'docker'], /deploy separately/],
    [['--orm', 'drizzle', '--db', 'sqlite'], /postgres/],
    [['--orm', 'sqlalchemy', '--db', 'postgres', '--backend', 'express'], /FastAPI/],
    [['--name', '../escape'], /project name/],
    [['--style', 'tailwid'], /Unsupported style/],
  ];
  for (const [args, expected] of bad) {
    const r = run(['create', 'target', ...args], cwd);
    assert.notEqual(r.status, 0, args);
    assert.match(r.stderr, expected);
    assert.equal(existsSync(join(cwd, 'target')), false);
  }
  for (const badConfig of [{ schemaVersion: 2 }, { catalogVersion: 'unknown' }, { packageManger: 'bun' }, { ci: 'true' }, { mode: null }]) {
    writeFileSync(join(cwd, 'bad.json'), JSON.stringify(badConfig));
    assert.notEqual(run(['create', 'target', '--config', 'bad.json'], cwd).status, 0);
    assert.equal(existsSync(join(cwd, 'target')), false);
  }
});

test('existing directories and files are preserved, even when the directory is empty', (t) => {
  const cwd = scratch(t);
  mkdirSync(join(cwd, 'empty'));
  assert.match(run(['create', 'empty', '--yes'], cwd).stderr, /already exists/);
  writeFileSync(join(cwd, 'existing'), 'mine');
  assert.match(run(['create', 'existing', '--yes'], cwd).stderr, /already exists/);
  assert.equal(readFileSync(join(cwd, 'existing'), 'utf8'), 'mine');
});

test('a Python-only project contains native uv setup with no JavaScript workspace', (t) => {
  const cwd = scratch(t);
  const r = run(['create', 'service', '--mode', 'backend', '--backend', 'fastapi', '--ci', '--json'], cwd);
  assert.equal(r.status, 0, r.stderr);
  const { stack, files, start } = JSON.parse(r.stdout);
  assert.ok(!('pm' in stack));
  assert.ok(!files.includes('package.json'));
  assert.ok(files.includes('pyproject.toml'));
  assert.match(start, /uv run uvicorn/);
});
