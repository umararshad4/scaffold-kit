import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { catalogVersion, resolvePlan } from './catalog.mjs';
import { render } from './project.mjs';

const hash = value => value === null ? null : createHash('sha256').update(value).digest('hex');
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const stateFile = '.scaffold-kit-add.sqlite';

function inspect(root, file) {
  let path = root;
  for (const part of file.split('/')) {
    path = join(path, part);
    const s = stat(path);
    if (!s) return null;
    if (path === join(root, file) ? !s.isFile() : !s.isDirectory()) throw Error('Expected a regular project path: ' + file);
  }
  const bytes = readFileSync(path);
  if (!Buffer.from(bytes.toString()).equals(bytes)) throw Error('Expected UTF-8 text: ' + file);
  return bytes.toString();
}

export function readProjectPlan(root) {
  const contents = inspect(root, 'stackkit.json');
  if (contents === null) throw Error('No stackkit.json in ' + root + '. Choose a recipe-generated project.');
  const saved = JSON.parse(contents);
  const plan = resolvePlan(saved);
  if (!isDeepStrictEqual(saved, plan.stack)) throw Error('Expected a complete versioned stackkit.json from Scaffold Kit.');
  return plan;
}

function target(base, id) {
  if (id === 'catalog-upgrade') return resolvePlan({ ...base.stack, catalogVersion });
  if (id === 'tailwind') return resolvePlan({ ...base.stack, style: 'tailwind' });
  if (id !== 'sqlite') throw Error('Choose tailwind or sqlite.');
  if (base.database === 'postgres') throw Error('A PostgreSQL database is already configured.');
  return resolvePlan({ ...base.stack, database: 'sqlite' });
}

function git(scratch, args, statuses) {
  const r = spawnSync('git', args, { cwd: scratch, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (!statuses.includes(r.status)) throw Error(r.error?.message || r.stderr.trim() || 'Overlapping edits. Reconcile this file and preview again.');
  return r.stdout;
}

function filePatch(scratch, file, current, desired) {
  const dir = mkdtempSync(join(scratch, 'patch-'));
  for (const [side, body] of [['a', current], ['b', desired]]) {
    const path = join(dir, side, file);
    mkdirSync(dirname(path), { recursive: true });
    if (body !== null) writeFileSync(path, body);
  }
  return git(dir, ['diff', '--no-index', '--no-prefix', '--no-color', '--no-ext-diff', '--no-textconv', '--', 'a', 'b'], [0, 1]);
}

// Apply only dependency additions belonging to this recipe. Preserve custom scripts and dependency pins.
function mergePackage(old, current, next) {
  const pkg = JSON.parse(current);
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw Error('Expected a package.json object.');
  const previous = JSON.parse(old).devDependencies ?? {};
  const deps = Object.hasOwn(pkg, 'devDependencies') ? pkg.devDependencies : (pkg.devDependencies = {});
  if (!deps || typeof deps !== 'object' || Array.isArray(deps)) throw Error('Expected a devDependencies object.');
  for (const [key, value] of Object.entries(JSON.parse(next).devDependencies)) {
    if (Object.hasOwn(previous, key)) continue;
    for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
      if (Object.hasOwn(pkg[field] ?? {}, key)) throw Error('Existing ' + field + ' entry for ' + key);
    }
    if (Object.hasOwn(deps, key) && deps[key] !== value) throw Error('Conflicting dependency version for ' + key);
    deps[key] = value;
  }
  return JSON.stringify(pkg, null, 2) + '\n';
}

function propose(root, id, scratch, base, pending) {
  const next = target(base, id);
  const oldFiles = render(base);
  const changes = [], conflicts = [];
  // Commit the new manifest after every source, config and guide file.
  const entries = Object.entries(render(next)).sort(([a], [b]) => Number(a === 'stackkit.json') - Number(b === 'stackkit.json'));
  for (const [file, desired] of entries) {
    const old = oldFiles[file] ?? null;
    if (old === desired) continue;
    try {
      const current = inspect(root, file);
      const before = hash(current);
      const expected = pending?.changes.find(c => c.file === file);
      if (pending && !expected) continue;
      if (expected && before === expected.after) continue;
      if (expected && before !== expected.before) throw Error('File changed during an interrupted add. Restore its reviewed contents to resume.');
      if (current === desired) continue;
      let body = desired;
      if (current !== old) {
        if (old === null || current === null) throw Error(old === null ? 'Destination already exists.' : 'Recipe-owned file was removed.');
        if (basename(file) === 'package.json') body = mergePackage(old, current, desired);
        else {
          writeFileSync(join(scratch, 'local'), current);
          writeFileSync(join(scratch, 'base'), old);
          writeFileSync(join(scratch, 'recipe'), desired);
          body = git(scratch, ['merge-file', '-p', 'local', 'base', 'recipe'], [0]);
        }
      }
      if (body === current) continue;
      const after = hash(body);
      if (expected && after !== expected.after) throw Error('Cannot reproduce the pending edit.');
      const diff = filePatch(scratch, file, current, body);
      changes.push({ file, before, after, diff, body });
    } catch (error) { conflicts.push({ file, reason: error.message }); }
  }
  return { changes, conflicts };
}

function replace(root, change) {
  const { file, body, before } = change;
  if (hash(inspect(root, file)) !== before) throw Error('Concurrent edit to ' + file + '. Run add again.');
  const dest = join(root, file);
  mkdirSync(dirname(dest), { recursive: true });
  const temp = join(dirname(dest), '.scaffold-kit-' + randomUUID());
  try {
    writeFileSync(temp, body, { flag: 'wx', mode: 0o600 });
    chmodSync(temp, stat(dest)?.mode ?? (0o666 & ~process.umask()));
    if (before === null) linkSync(temp, dest);
    else renameSync(temp, dest);
  } finally { rmSync(temp, { force: true }); }
}

// Reserve the journal name exclusively. An unrelated database at this path belongs to its owner.
const journalId = 0x534b4131;
function openJournal(path, readOnly) {
  const db = new DatabaseSync(path, { readOnly });
  try {
    if (db.prepare('PRAGMA application_id').get().application_id !== journalId)
      throw Error('Unrecognized file at ' + path);
    return db;
  } catch (error) { db.close(); throw error; }
}

function createJournal(path) {
  const staging = path + '.' + randomUUID();
  try {
    const db = new DatabaseSync(staging);
    try {
      db.exec('PRAGMA application_id=' + journalId);
      db.exec('CREATE TABLE receipts (id INTEGER PRIMARY KEY, record TEXT NOT NULL, complete INTEGER NOT NULL)');
    } finally { db.close(); }
    try { linkSync(staging, path); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  } finally { rmSync(staging, { force: true }); }
  return openJournal(path, false);
}

const fingerprints = changes => changes.map(({ file, before, after }) => ({ file, before, after }));

function run(root, id, apply, scratch, reviewed) {
  const path = join(root, stateFile);
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    const s = stat(path + suffix);
    if (s && (!s.isFile() || s.nlink !== 1)) throw Error('Unsafe add journal: ' + stateFile + suffix);
  }
  if (!stat(path) && ['-journal', '-wal', '-shm'].some(suffix => stat(path + suffix)))
    throw Error('Unexpected SQLite sidecar at the add journal path.');
  let db;
  try {
    if (stat(path)) db = openJournal(path, !apply);
    const readPending = () => {
      if (!db) return;
      const row = db.prepare('SELECT record FROM receipts WHERE complete=0').get();
      if (row) return JSON.parse(row.record);
    };
    function plan() {
      const saved = readProjectPlan(root);
      const pending = readPending();
      if (pending && pending.id !== id) throw Error('Resume the interrupted operation first: scaffold-kit ' + (pending.id === 'catalog-upgrade' ? 'upgrade' : 'add ' + pending.id));
      const base = pending ? resolvePlan(pending.stack) : saved;
      if (pending && ![base.stack, target(base, id).stack].some(s => isDeepStrictEqual(s, saved.stack)))
        throw Error('Manifest changed since the interrupted add.');
      const proposed = propose(root, id, scratch, base, pending);
      if (reviewed && (reviewed.integration !== id || reviewed.conflicts.length || proposed.conflicts.length ||
        !isDeepStrictEqual(fingerprints(proposed.changes), fingerprints(reviewed.changes))))
        throw Error('The project changed since your preview. Review the current changes before applying.');
      return { ...proposed, base, pending };
    }
    let p = plan();
    if (apply && !p.conflicts.length && (p.changes.length || p.pending)) {
      db ??= createJournal(path);
      db.exec('BEGIN IMMEDIATE');
      p = plan();
      if (!p.conflicts.length && !p.pending && p.changes.length) {
        const record = { id, stack: p.base.stack, changes: fingerprints(p.changes) };
        db.prepare('INSERT INTO receipts(record,complete) VALUES(?,0)').run(JSON.stringify(record));
      }
      db.exec('COMMIT');
      // Persist intent before the first rename. SQLite releases its writer lock on process exit.
      db.exec('BEGIN IMMEDIATE');
      p = plan();
      if (!p.conflicts.length && p.pending) {
        for (const change of p.changes) replace(root, change);
        db.exec('UPDATE receipts SET complete=1 WHERE complete=0');
      }
      db.exec('COMMIT');
    }
    return { integration: id, applied: apply && !p.conflicts.length, ...(p.pending && !apply && { interrupted: true }),
      changes: p.changes.map(({ body, ...change }) => change), conflicts: p.conflicts };
  } finally { db?.close(); }
}

export function recipeChange(dir, id, { apply = false, reviewed } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), 'scaffold-kit-plan-'));
  try { return run(realpathSync(dir), id, apply, scratch, reviewed); }
  finally { rmSync(scratch, { recursive: true, force: true }); }
}

export const additions = ['tailwind', 'sqlite'];

export function addCommand(args, upgrade = false) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true,
    options: { apply: { type: 'boolean' }, json: { type: 'boolean' } } });
  if (upgrade && positionals.length > 1) throw Error('Usage: scaffold-kit upgrade [directory] [--apply] [--json]');
  if (!upgrade && (!additions.includes(positionals[0]) || positionals.length > 2)) throw Error('Usage: scaffold-kit add tailwind|sqlite [directory] [--apply] [--json]');
  const dir = positionals[upgrade ? 0 : 1] ?? '.';
  const result = recipeChange(dir, upgrade ? 'catalog-upgrade' : positionals[0], { apply: values.apply });
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const c of result.changes) console.log(c.file + '\n' + c.diff.trimEnd());
    for (const c of result.conflicts) console.error('Conflict in ' + c.file + ': ' + c.reason);
    if (!result.conflicts.length) console.log(result.interrupted ? 'Interrupted operation. Repeat with --apply to resume.' :
      !result.changes.length ? 'Already configured.' : result.applied
      ? 'Applied. Review README.md.' + (result.integration === 'tailwind' ? ' Run your selected package manager install to update its lockfile.' : '')
      : 'Preview only. Repeat with --apply to write these changes.');
  }
  if (result.conflicts.length) process.exitCode = 1;
}
