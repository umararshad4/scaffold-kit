import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const read = (dir, file) => readFileSync(join(dir, file), 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function run(cwd, ...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 10000 });
  assert.ifError(r.error);
  return r;
}

function project(t, ...options) {
  const sandbox = mkdtempSync(join(tmpdir(), 'scaffold-kit-add-'));
  t.after(() => rmSync(sandbox, { recursive: true, force: true }));
  const r = run(sandbox, 'create', 'sample', ...options);
  assert.equal(r.status, 0, r.stderr);
  return join(sandbox, 'sample');
}

function snapshot(dir) {
  const files = {};
  function visit(file) {
    const path = join(dir, file);
    const stat = lstatSync(path);
    if (stat.isDirectory()) {
      files[file] = 'directory';
      for (const name of readdirSync(path)) visit(join(file, name));
    } else if (stat.isSymbolicLink()) files[file] = 'link ' + readlinkSync(path);
    else files[file] = hash(readFileSync(path));
  }
  visit('.');
  return files;
}

function add(dir, feature, ...flags) {
  const r = run(dir, 'add', feature, '.', '--json', ...flags);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return JSON.parse(r.stdout);
}

test('Tailwind preview identifies bytes to change, apply preserves user CSS and scripts, and replay is empty', t => {
  const dir = project(t, '--preset', 'microfrontends', '--frontend', 'vue', '--pm', 'yarn');
  const css = 'apps/web/src/styles.css';
  const pkg = 'apps/web/package.json';
  const manifest = JSON.parse(read(dir, pkg));
  manifest.scripts['build:client'] = 'vite build --mode client';
  writeFileSync(join(dir, pkg), JSON.stringify(manifest, null, 2) + '\n');
  appendFileSync(join(dir, css), '\n.client-widget { padding: 12px; }\n');
  writeFileSync(join(dir, 'notes.md'), 'private project notes');
  const original = snapshot(dir);
  const preview = add(dir, 'tailwind');
  assert.deepEqual(snapshot(dir), original);
  assert.deepEqual(preview.conflicts, []);
  for (const file of [css, pkg, 'apps/web/vite.config.js', 'stackkit.json', 'README.md']) {
    assert.equal(preview.changes.find(op => op.file === file)?.before, hash(read(dir, file)), file);
  }
  add(dir, 'tailwind', '--apply');
  for (const change of preview.changes) assert.equal(change.after, hash(read(dir, change.file)), change.file);
  assert.match(read(dir, css), /@import ['"]tailwindcss['"]/);
  assert.match(read(dir, css), /\.client-widget \{ padding: 12px; \}/);
  assert.equal(JSON.parse(read(dir, pkg)).scripts['build:client'], manifest.scripts['build:client']);
  assert.match(read(dir, 'README.md'), /Tailwind/);
  assert.equal(read(dir, 'notes.md'), 'private project notes');
  const applied = snapshot(dir);
  assert.deepEqual(add(dir, 'tailwind', '--apply').changes, []);
  assert.deepEqual(snapshot(dir), applied);
});

test('SQLite addition preserves a developer route in a layered Node API', t => {
  const dir = project(t, '--mode', 'backend', '--backend', 'express', '--structure', 'layered');
  const route = 'src/routes/health.mjs';
  const custom = "\nexport function registerMetrics(app) {\n  app.get('/metrics', (_request, response) => response.send('online'));\n}\n";
  appendFileSync(join(dir, route), custom);
  add(dir, 'sqlite', '--apply');
  assert.ok(read(dir, route).includes(custom));
  assert.match(read(dir, route), /await isReady\(\)/);
  assert.match(read(dir, 'README.md'), /SQLITE_PATH/);
  assert.equal(JSON.parse(read(dir, 'stackkit.json')).database, 'sqlite');
  assert.deepEqual(add(dir, 'sqlite', '--apply').changes, []);
});

test('SQLite addition to a standalone FastAPI project matches a clean SQLite recipe', t => {
  const dir = project(t, '--mode', 'backend', '--backend', 'fastapi');
  add(dir, 'sqlite', '--apply');
  const diff = run(dir, 'diff', '.', '--json');
  assert.equal(diff.status, 0, diff.stderr + diff.stdout);
  assert.deepEqual(JSON.parse(diff.stdout), []);
  assert.equal(JSON.parse(read(dir, 'stackkit.json')).database, 'sqlite');
});

test('a conflicting Vite plugin edit refuses the whole plan and leaves developer files intact', t => {
  const dir = project(t, '--preset', 'web');
  const config = 'vite.config.js';
  const source = read(dir, config);
  assert.ok(source.includes('plugins: [react()]'));
  writeFileSync(join(dir, config), source.replace('plugins: [react()]', 'plugins: myPlugins()'));
  const before = snapshot(dir);
  for (const flags of [[], ['--apply']]) {
    const r = run(dir, 'add', 'tailwind', '--json', ...flags);
    assert.notEqual(r.status, 0);
    assert.ok(JSON.parse(r.stdout).conflicts.some(change => change.file === config));
    assert.deepEqual(snapshot(dir), before);
  }
});

test('unsupported recipes and a configured PostgreSQL database cannot be converted by add', t => {
  const dir = project(t, '--mode', 'backend', '--db', 'postgres');
  for (const id of ['tailwind', 'sqlite']) {
    const before = snapshot(dir);
    assert.notEqual(run(dir, 'add', id, '--apply').status, 0);
    assert.deepEqual(snapshot(dir), before);
  }
  const config = JSON.parse(read(dir, 'stackkit.json'));
  config.catalogVersion = 'unavailable';
  writeFileSync(join(dir, 'stackkit.json'), JSON.stringify(config));
  const before = snapshot(dir);
  assert.notEqual(run(dir, 'add', 'sqlite', '--apply').status, 0);
  assert.deepEqual(snapshot(dir), before);
});

test('a symlinked source directory cannot redirect writes outside the project', t => {
  const dir = project(t, '--preset', 'web');
  const source = join(dir, 'src');
  const outside = join(dir, '..', 'unowned-source');
  renameSync(source, outside);
  symlinkSync(outside, source, process.platform === 'win32' ? 'junction' : 'dir');
  const original = snapshot(dir);
  const external = snapshot(outside);
  const r = run(dir, 'add', 'tailwind', '--apply', '--json');
  assert.notEqual(r.status, 0);
  assert.deepEqual(snapshot(outside), external);
  assert.deepEqual(snapshot(dir), original);
});

test('a user-owned file at the new SQLite adapter path blocks the addition', t => {
  const dir = project(t, '--mode', 'backend', '--backend', 'hono', '--structure', 'layered');
  const plan = add(dir, 'sqlite');
  const adapter = plan.changes.find(change => change.file === 'src/data/database.mjs');
  assert.ok(adapter);
  const path = join(dir, adapter.file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from([0, 254, 255]));
  const before = snapshot(dir);
  const r = run(dir, 'add', 'sqlite', '--apply', '--json');
  assert.notEqual(r.status, 0);
  assert.ok(JSON.parse(r.stdout).conflicts.some(change => change.file === adapter.file));
  assert.deepEqual(snapshot(dir), before);
});

test('an existing version choice for the Tailwind plugin is a manifest conflict', t => {
  const dir = project(t, '--preset', 'web');
  const pkg = JSON.parse(read(dir, 'package.json'));
  pkg.devDependencies['@tailwindcss/vite'] = 'file:./custom-plugin';
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  const before = snapshot(dir);
  const r = run(dir, 'add', 'tailwind', '--apply', '--json');
  assert.notEqual(r.status, 0);
  assert.ok(JSON.parse(r.stdout).conflicts.some(change => change.file === 'package.json'));
  assert.deepEqual(snapshot(dir), before);
});

test('a second CLI process resumes a partially written addition without overwriting intervening edits', t => {
  const dir = project(t, '--preset', 'web');
  const preview = add(dir, 'tailwind');
  // Terminate immediately after the first replacement. Keep interruption machinery out of the CLI.
  const interrupt = `
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const rename = fs.renameSync;
    fs.renameSync = (...args) => {
      rename(...args);
      process.exit(73);
    };
    syncBuiltinESMExports();
  `;
  const r = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(interrupt),
    cli, 'add', 'tailwind', '--apply'], { cwd: dir, encoding: 'utf8', timeout: 10000 });
  assert.equal(r.status, 73, r.stderr);
  const modified = preview.changes.filter(c => hash(read(dir, c.file)) === c.after);
  assert.equal(modified.length, 1);
  const resumedPlan = add(dir, 'tailwind');
  assert.deepEqual(resumedPlan.changes.map(c => c.file), preview.changes.filter(c => c !== modified[0]).map(c => c.file));
  const pending = preview.changes.find(c => hash(read(dir, c.file)) === c.before);
  const original = read(dir, pending.file);
  appendFileSync(join(dir, pending.file), '\nintervening edit\n');
  const blocked = run(dir, 'add', 'tailwind', '--apply', '--json');
  assert.notEqual(blocked.status, 0);
  assert.ok(JSON.parse(blocked.stdout).conflicts.some(c => c.file === pending.file));
  assert.equal(read(dir, pending.file), original + '\nintervening edit\n');
  writeFileSync(join(dir, pending.file), original);
  add(dir, 'tailwind', '--apply');
  assert.deepEqual(add(dir, 'tailwind').changes, []);
  for (const c of preview.changes) assert.equal(hash(read(dir, c.file)), c.after, c.file);
  const receipts = new DatabaseSync(join(dir, '.scaffold-kit-add.sqlite'), { readOnly: true });
  try {
    const rows = receipts.prepare('SELECT complete, record FROM receipts').all();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].complete, 1);
    assert.deepEqual(JSON.parse(rows[0].record).changes, preview.changes.map(({ file, before, after }) => ({ file, before, after })));
  } finally { receipts.close(); }
});

test('the add journal cannot take ownership of an unrelated SQLite database', t => {
  const dir = project(t, '--preset', 'web');
  const userDb = new DatabaseSync(join(dir, '.scaffold-kit-add.sqlite'));
  try {
    userDb.exec("CREATE TABLE client_notes (body TEXT); INSERT INTO client_notes VALUES ('owned by developer')");
  } finally { userDb.close(); }
  const before = snapshot(dir);
  const result = run(dir, 'add', 'tailwind', '--apply', '--json');
  assert.notEqual(result.status, 0);
  assert.deepEqual(snapshot(dir), before);
});

test('a malformed package manifest blocks Tailwind before changing the project', t => {
  const dir = project(t, '--preset', 'web');
  writeFileSync(join(dir, 'package.json'), '[]\n');
  const before = snapshot(dir);
  const r = run(dir, 'add', 'tailwind', '--apply', '--json');
  assert.notEqual(r.status, 0);
  assert.ok(JSON.parse(r.stdout).conflicts.some(c => c.file === 'package.json'));
  assert.deepEqual(snapshot(dir), before);
});

test('adding Drizzle preserves custom dependencies and scripts and refuses conflicting versions', t => {
  const dir = project(t, '--mode', 'backend', '--backend', 'hono');
  const pkg = JSON.parse(read(dir, 'package.json'));
  pkg.dependencies['my-driver'] = 'file:../my-driver';
  pkg.scripts['client:test'] = 'node test-client.mjs';
  pkg.scripts['db:init'] = 'node custom-init.mjs';
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
  const before = snapshot(dir);
  const conflict = run(dir, 'add', 'drizzle', '--json', '--apply');
  assert.notEqual(conflict.status, 0);
  assert.match(JSON.parse(conflict.stdout).conflicts[0].reason, /scripts.db:init/);
  assert.deepEqual(snapshot(dir), before);
  delete pkg.scripts['db:init'];
  pkg.devDependencies = { pg: 'custom' };
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
  assert.match(JSON.parse(run(dir, 'add', 'drizzle', '--json').stdout).conflicts[0].reason, /pg/);
  delete pkg.devDependencies.pg;
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
  const preview = add(dir, 'drizzle');
  assert.deepEqual(preview.changes, add(dir, 'drizzle', '--apply').changes);
  const changed = JSON.parse(read(dir, 'package.json'));
  assert.ok(changed.dependencies.pg && changed.dependencies['drizzle-orm']);
  assert.equal(changed.dependencies['my-driver'], 'file:../my-driver');
  assert.equal(changed.scripts['client:test'], pkg.scripts['client:test']);
  assert.ok(changed.scripts['db:init']);
  assert.deepEqual(add(dir, 'drizzle').changes, []);
});

test('Python dependency additions merge by requirement name, preserve formatting, and refuse conflicting pins', t => {
  const dir = project(t, '--mode', 'backend', '--backend', 'fastapi');
  const before = read(dir, 'pyproject.toml');
  const edit = before.replace('dependencies = [', 'dependencies = [\n    "example-lib>=2",  # team choice');
  writeFileSync(join(dir, 'pyproject.toml'), edit.replace('"example-lib>=2"', '"PSYCOPG[binary]~=3.0"'));
  const conflict = run(dir, 'add', 'postgres', '--apply', '--json');
  assert.notEqual(conflict.status, 0);
  assert.match(JSON.parse(conflict.stdout).conflicts[0].reason, /psycopg/i);
  writeFileSync(join(dir, 'pyproject.toml'), edit);
  add(dir, 'postgres', '--apply');
  add(dir, 'sqlalchemy', '--apply');
  assert.ok(read(dir, 'pyproject.toml').includes('"example-lib>=2",  # team choice'));
  assert.match(read(dir, 'pyproject.toml'), /psycopg\[binary\]/);
  assert.match(read(dir, 'pyproject.toml'), /SQLAlchemy/);
  assert.deepEqual(add(dir, 'sqlalchemy').changes, []);
});

test('Docker, CI and bearer authentication additions reproduce the corresponding workspace', t => {
  const dir = project(t, '--preset', 'fullstack');
  for (const id of ['auth', 'docker', 'ci']) {
    const preview = add(dir, id);
    assert.ok(preview.changes.length > 0);
    assert.deepEqual(preview.changes, add(dir, id, '--apply').changes);
    assert.deepEqual(add(dir, id).changes, []);
  }
  assert.deepEqual(JSON.parse(run(dir, 'diff', '--json').stdout), []);
  const stack = JSON.parse(read(dir, 'stackkit.json'));
  assert.equal(stack.auth, 'bearer');
  assert.equal(stack.deploy, 'docker');
  assert.equal(stack.ci, true);
});

test('adding shadcn previews the JSX-to-TSX migration, guards edited files and replays cleanly', t => {
  const dir = project(t, '--preset', 'web', '--language', 'javascript');
  const entry = join(dir, 'src/main.jsx');
  const body = readFileSync(entry, 'utf8');
  appendFileSync(entry, '\n// local entry point\n');
  const before = snapshot(dir);
  const conflict = run(dir, 'add', 'shadcn', '--apply', '--json');
  assert.notEqual(conflict.status, 0);
  assert.ok(JSON.parse(conflict.stdout).conflicts.some(c => c.file === 'src/main.jsx' && c.reason.includes('removed')));
  assert.deepEqual(snapshot(dir), before);
  writeFileSync(entry, body);
  const preview = add(dir, 'shadcn');
  assert.equal(preview.changes.find(c => c.file === 'src/main.jsx').after, null);
  const patch = preview.changes.map(c => c.diff).join('');
  const checked = spawnSync('git', ['apply', '--check', '-'], { cwd: dir, input: patch, encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr);
  add(dir, 'shadcn', '--apply');
  assert.deepEqual(JSON.parse(run(dir, 'diff', '--json').stdout), []);
  assert.equal(lstatSync(entry, { throwIfNoEntry: false }), undefined);
  assert.equal(JSON.parse(read(dir, 'stackkit.json')).ui, 'shadcn-radix');
  assert.deepEqual(add(dir, 'shadcn-radix', '--apply').changes, []);
  const applied = snapshot(dir);
  assert.notEqual(run(dir, 'add', 'shadcn-base', '--apply').status, 0);
  assert.deepEqual(snapshot(dir), applied);
});

test('tooling additions install runnable scripts and preserve unrelated developer dependencies', t => {
  const dir = project(t, '--preset', 'web');
  let manifest = JSON.parse(read(dir, 'package.json'));
  manifest.scripts['test:e2e'] = 'node tests/e2e.js';
  manifest.devDependencies['team-helper'] = 'file:./tools/helper';
  writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest, null, 2));
  for (const feature of ['biome', 'vitest']) {
    const preview = add(dir, feature);
    assert.ok(preview.changes.some(c => c.file === 'package.json'), feature);
    add(dir, feature, '--apply');
    assert.deepEqual(add(dir, feature).changes, []);
  }
  manifest = JSON.parse(read(dir, 'package.json'));
  assert.ok(manifest.devDependencies['@biomejs/biome'] && manifest.devDependencies.vitest);
  assert.equal(manifest.scripts['test:e2e'], 'node tests/e2e.js');
  assert.equal(manifest.devDependencies['team-helper'], 'file:./tools/helper');
  assert.ok(Object.values(manifest.scripts).some(cmd => cmd.includes('vitest')));
});

test('Ruff addition retains existing Python development tools', t => {
  const dir = project(t, '--mode', 'backend', '--backend', 'fastapi');
  const file = 'pyproject.toml';
  const custom = read(dir, file).replace('dev = [', 'dev = ["ipython", ');
  writeFileSync(join(dir, file), custom);
  const result = add(dir, 'ruff', '--apply');
  assert.ok(result.changes.some(c => c.file.endsWith('pyproject.toml')));
  assert.match(read(dir, file), /"ruff==/i);
  assert.match(read(dir, file), /"ipython"/);
  assert.deepEqual(add(dir, 'ruff').changes, []);
});
