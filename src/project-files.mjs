import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { resolvePlan } from './catalog.mjs';

// Safe reads, reviewable patches and atomic writes shared by additions, upgrades and packs.
const hash = value => value === null ? null : createHash('sha256').update(value).digest('hex');
const stat = path => lstatSync(path, { throwIfNoEntry: false });

export function inspect(root, file) {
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

export function git(scratch, args, statuses) {
  const r = spawnSync('git', args, { cwd: scratch, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (!statuses.includes(r.status)) throw Error(r.error?.message || r.stderr.trim() || 'Overlapping edits. Reconcile this file and preview again.');
  return r.stdout;
}

export function filePatch(scratch, file, current, desired) {
  const dir = mkdtempSync(join(scratch, 'patch-'));
  for (const [side, body] of [['a', current], ['b', desired]]) {
    const path = join(dir, side, file);
    mkdirSync(dirname(path), { recursive: true });
    if (body !== null) writeFileSync(path, body);
  }
  return git(dir, ['diff', '--no-index', '--no-prefix', '--no-color', '--no-ext-diff', '--no-textconv', '--', 'a', 'b'], [0, 1]);
}

export function replace(root, change) {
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
