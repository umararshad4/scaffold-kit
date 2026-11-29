import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BACK, openTerminal } from '../src/terminal.mjs';
import { resolvePlan } from '../src/catalog.mjs';
import { editChoices } from '../src/wizard.mjs';

const edit = (stack, key, value) => {
  const choice = editChoices(stack, key).find(option => option.value === value);
  assert.ok(choice, key + ' should offer ' + value);
  return choice.stack;
};

test('the editor carries compatible settings through a change of runtime', () => {
  const before = resolvePlan({ mode: 'backend', backend: 'fastapi', database: 'postgres', orm: 'sqlalchemy', auth: 'bearer' }).stack;
  const stack = edit(before, 'backend', 'hono');
  assert.equal(stack.database, 'postgres');
  assert.equal(stack.auth, 'bearer');
  assert.equal(stack.orm, 'none');
  assert.equal(stack.pm, 'npm');
  assert.ok(editChoices(stack, 'orm').some(o => o.value === 'drizzle'));
  assert.ok(!editChoices(stack, 'orm').some(o => o.value === 'sqlalchemy'));
  assert.deepEqual(resolvePlan(stack).stack, stack);
});

test('the editor prunes incompatible downstream choices', () => {
  const before = resolvePlan({ mode: 'frontend', pm: 'bun', architecture: 'microfrontend', sync: 'yjs' }).stack;
  const api = edit(edit(before, 'mode', 'backend'), 'backend', 'fastapi');
  assert.equal(api.architecture, 'single');
  assert.equal(api.frontend, 'none');
  assert.equal(api.sync, 'none');
  assert.equal(api.pm, undefined);
  assert.deepEqual(editChoices(api, 'pm'), []);
  const sqlite = edit(api, 'database', 'sqlite');
  assert.ok(!editChoices(sqlite, 'deploy').some(o => o.value === 'render'));
  assert.deepEqual(resolvePlan(sqlite).stack, sqlite);
});

test('terminal patch viewer strips file-supplied escapes and retains marked diff lines', async t => {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = enabled => { input.isRaw = enabled; };
  const transcript = [];
  const output = new Writable({ write(chunk, _encoding, cb) { transcript.push(String(chunk)); cb(); } });
  Object.assign(output, { isTTY: true, columns: 80, rows: 20, getColorDepth: () => 8 });
  const saved = process.env.TERM;
  const previousColor = process.env.NO_COLOR;
  process.env.TERM = 'xterm-256color';
  delete process.env.NO_COLOR;
  t.after(() => {
    if (saved === undefined) delete process.env.TERM; else process.env.TERM = saved;
    if (previousColor === undefined) delete process.env.NO_COLOR; else process.env.NO_COLOR = previousColor;
  });

  const ui = openTerminal({ input, output, title: 'Patch review' });
  try {
    const done = ui.read({ title: 'README.md', section: 'Recipe change', format: 'diff',
      lines: ['@@ -1 +1 @@', '-old', '+new\x1b[2J', '\x1b]0;unexpected-window-title\x07'] });
    input.write('\r');
    assert.equal(await done, BACK);
  } finally { ui.close(); input.destroy(); }
  const raw = transcript.join('');
  assert.ok(raw.includes('\x1b[38;5;114m+new'));
  assert.ok(raw.includes('\x1b[38;5;210m-old'));
  assert.ok(!raw.includes('\x1b[2J'));
  assert.ok(!raw.includes('unexpected-window-title'));
  assert.ok(raw.endsWith('\x1b[?1049l'));
  assert.equal(input.isRaw, false);
});

test('headless callers get help or JSON and never enter the terminal UI', t => {
  const dir = mkdtempSync(join(tmpdir(), 'scaffold-headless-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8', timeout: 3000 });
  const bare = run();
  assert.equal(bare.status, 0);
  assert.match(bare.stdout, /Existing projects/);
  assert.ok(!bare.stdout.includes('\x1b'));
  const wizard = run('create', 'preview', '--wizard');
  assert.equal(wizard.status, 1);
  assert.match(wizard.stderr, /needs a terminal/);
  const plan = run('plan', 'preview', '--preset', 'web', '--json');
  assert.equal(plan.status, 0);
  assert.equal(JSON.parse(plan.stdout).stack.frontend, 'react');
  assert.ok(!existsSync(join(dir, 'preview')));
});

test('the editor explains unavailable options and retains compatible lint choices', () => {
  const stack = resolvePlan({ mode: 'backend', backend: 'fastapi', lint: 'ruff' }).stack;
  assert.equal(edit(stack, 'database', 'sqlite').lint, 'ruff');
  assert.match(editChoices(stack, 'runtime', true).find(o => o.value === 'bun').disabled, /JavaScript API/);
  assert.match(editChoices(stack, 'testing', true).find(o => o.value === 'vitest').disabled, /web app/);
});

test('the displayed POSIX command replays a resolved plan with a quoted destination', { skip: process.platform === 'win32' }, async t => {
  const { recipeCommand } = await import('../src/recipe-command.mjs');
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'scaffold-replay-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const stack = resolvePlan({ name: 'widget', backend: 'hono', runtime: 'bun', pm: 'pnpm',
    database: 'postgres', orm: 'drizzle', ui: 'shadcn-base', router: 'tanstack-router', ci: true }).stack;
  const replay = recipeCommand(stack, { destination: "a folder's app", action: 'plan' });
  assert.match(replay, /^scaffold-kit plan /);
  const result = spawnSync('/bin/sh', ['-c', replay.replace(/^scaffold-kit /, '"$NODE" "$CLI" ') + ' --json'], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, NODE: process.execPath, CLI: cli },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).stack, stack);
});
