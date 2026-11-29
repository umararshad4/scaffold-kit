import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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

const integrationOptions = {
  tailwind: { label: 'Tailwind CSS', settings: { style: 'tailwind' } },
  sqlite: { label: 'SQLite database', settings: { database: 'sqlite' } },
  postgres: { label: 'PostgreSQL database', settings: { database: 'postgres' } },
  drizzle: { label: 'Drizzle ORM', settings: { orm: 'drizzle' } },
  sqlalchemy: { label: 'SQLAlchemy ORM', settings: { orm: 'sqlalchemy' } },
  session: { label: 'User sessions', settings: { auth: 'session' } },
  auth: { label: 'Bearer authentication', settings: { auth: 'bearer' } },
  docker: { label: 'Docker Compose', settings: { deploy: 'docker' } },
  ci: { label: 'GitHub Actions CI', settings: { ci: true } },
  shadcn: { label: 'shadcn/ui', settings: { language: 'typescript', style: 'tailwind' } },
  'shadcn-base': { label: 'shadcn/ui with Base UI', settings: { language: 'typescript', style: 'tailwind', ui: 'shadcn-base' } },
  'shadcn-radix': { label: 'shadcn/ui with Radix', settings: { language: 'typescript', style: 'tailwind', ui: 'shadcn-radix' } },
  biome: { label: 'Biome lint and format', settings: { lint: 'biome' } },
  ruff: { label: 'Ruff lint and format', settings: { lint: 'ruff' } },
  vitest: { label: 'Vitest frontend tests', settings: { testing: 'vitest' } },
};
export const additions = Object.keys(integrationOptions);

function target(base, id) {
  if (id === 'catalog-upgrade') return resolvePlan({ ...base.stack, catalogVersion });
  if (!Object.hasOwn(integrationOptions, id)) throw Error('Choose an integration: ' + additions.join(', '));
  const settings = { ...integrationOptions[id].settings };
  if (id === 'shadcn') settings.ui = ['base-ui', 'shadcn-base'].includes(base.ui) ? 'shadcn-base' : 'shadcn-radix';
  if (id === 'session' && base.database === 'none') settings.database = 'sqlite';
  if (id === 'drizzle' && base.database === 'none') settings.database = 'postgres';
  if (id === 'sqlalchemy' && base.database === 'none') settings.database = 'sqlite';
  for (const key of ['database', 'orm', 'auth', 'deploy', 'lint', 'testing']) {
    if (settings[key] && base[key] && base[key] !== 'none' && base[key] !== settings[key])
      throw Error('Cannot replace configured ' + key + ' (' + base[key] + ') with add.');
  }
  if (settings.ui && base.ui && base.ui !== 'none' && base.ui !== settings.ui &&
      !(base.ui === 'base-ui' && settings.ui === 'shadcn-base') && !(base.ui === 'radix' && settings.ui === 'shadcn-radix'))
    throw Error('Cannot replace configured UI primitives (' + base.ui + ') with add.');
  return resolvePlan({ ...base.stack, ...settings });
}

export function availableAdditions(plan) {
  return additions.flatMap(id => {
    try {
      const next = target(plan, id);
      return [{ value: id, label: integrationOptions[id].label, hint: isDeepStrictEqual(plan.stack, next.stack) ? 'Configured' : 'Preview changes' }];
    } catch { return []; }
  });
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

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const dependencyFields = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

// Merge changed recipe keys. User-owned keys, deleted scripts and untouched version pins survive.
function mergeJson(old, current, next, file) {
  const [base, local, target] = [old, current, next].map(text => JSON.parse(text));
  if (![base, local, target].every(object)) throw Error('Expected an object in ' + file);
  if (basename(file) === 'package.json') {
    for (const field of dependencyFields) {
      for (const name of Object.keys(target[field] ?? {})) {
        if (Object.hasOwn(base[field] ?? {}, name)) continue;
        const other = dependencyFields.find(key => key !== field && Object.hasOwn(local[key] ?? {}, name));
        if (other) throw Error('Existing ' + other + ' entry for ' + name);
      }
    }
  }
  function merge(before, ours, desired, path) {
    if (isDeepStrictEqual(before, desired) || isDeepStrictEqual(ours, desired)) return ours;
    if (isDeepStrictEqual(before, ours)) return desired;
    if ((before === undefined || object(before)) && object(ours) && object(desired)) {
      const result = { ...ours };
      const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(desired)]);
      for (const key of keys) {
        const value = merge(before?.[key], ours[key], desired[key], path ? path + '.' + key : key);
        if (value === undefined) delete result[key];
        else result[key] = value;
      }
      return result;
    }
    throw Error('Conflicting project edit at ' + path);
  }
  const result = merge(base, local, target, '');
  return isDeepStrictEqual(result, local) ? current : JSON.stringify(result, null, 2) + '\n';
}

function mergePyproject(old, current, next) {
  const script = fileURLToPath(new URL('../templates/maintenance/merge_pyproject.py', import.meta.url));
  for (const [command, ...prefix] of [['python3'], ['python'], ...(process.platform === 'win32' ? [['py', '-3']] : [])]) {
    const result = spawnSync(command, [...prefix, '-I', script], {
      input: JSON.stringify([old, current, next]), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
    if (result.error?.code === 'ENOENT' || result.status === 78) continue;
    if (result.status !== 0) throw Error(result.stderr?.trim() || 'Could not merge Python project dependencies.');
    return result.stdout;
  }
  throw Error('Merging developer edits in pyproject.toml requires Python 3.11+ on PATH.');
}

function propose(root, id, scratch, base, pending) {
  const next = target(base, id);
  const oldFiles = render(base);
  const changes = [], conflicts = [];
  // Commit the new manifest after every source, config and guide file.
  const nextFiles = render(next);
  const paths = [...new Set([...Object.keys(nextFiles), ...Object.keys(oldFiles)])]
    .sort((a, b) => Number(a === 'stackkit.json') - Number(b === 'stackkit.json'));
  for (const file of paths) {
    const desired = nextFiles[file] ?? null;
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
        if (desired === null) throw Error('A developer-edited file would be removed. Move its edits before applying.');
        if (file.endsWith('.json')) body = mergeJson(old, current, desired, file);
        else if (basename(file) === 'pyproject.toml') body = mergePyproject(old, current, desired);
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
  if (body === null) { unlinkSync(dest); return; }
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

export function addCommand(args, upgrade = false) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true,
    options: { apply: { type: 'boolean' }, json: { type: 'boolean' } } });
  if (upgrade && positionals.length > 1) throw Error('Usage: scaffold-kit upgrade [directory] [--apply] [--json]');
  if (!upgrade && (!additions.includes(positionals[0]) || positionals.length > 2)) throw Error('Usage: scaffold-kit add <integration> [directory] [--apply] [--json]. Choose: ' + additions.join(', '));
  const dir = positionals[upgrade ? 0 : 1] ?? '.';
  const result = recipeChange(dir, upgrade ? 'catalog-upgrade' : positionals[0], { apply: values.apply });
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const c of result.changes) console.log(c.file + '\n' + c.diff.trimEnd());
    for (const c of result.conflicts) console.error('Conflict in ' + c.file + ': ' + c.reason);
    if (!result.conflicts.length) console.log(result.interrupted ? 'Interrupted operation. Repeat with --apply to resume.' :
      !result.changes.length ? 'Already configured.' : result.applied
      ? 'Applied. Review README.md.' + (result.changes.some(c => /(?:^|\/)(?:package\.json|pyproject\.toml)$/.test(c.file)) ? ' Refresh the project lockfiles with the install commands in README.md.' : '')
      : 'Preview only. Repeat with --apply to write these changes.');
  }
  if (result.conflicts.length) process.exitCode = 1;
}
