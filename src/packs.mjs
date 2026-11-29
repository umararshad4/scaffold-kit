import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { filePatch, inspect, readProjectPlan, replace } from './project-files.mjs';

// A pack is data only: files, package.json entries and .gitignore lines. Nothing in it executes.
export const packManifest = 'scaffold-pack.json';
export const packRecord = '.scaffold-kit/packs.json';
const targets = ['root', 'web', 'api'];
const dependencyFields = ['dependencies', 'devDependencies'];
const reserved = /^(stackkit\.json|scaffold-native\.json|\.scaffold-kit(\/|$)|\.scaffold-kit-add\.sqlite|\.git(\/|$)|node_modules(\/|$)|(.*\/)?node_modules\/)/;
const placeholders = ['name', 'pm', 'frontend', 'backend', 'webDir', 'apiDir'];
const maxBytes = 2 * 1024 * 1024;
const hash = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function walk(dir, prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const rel = prefix ? prefix + '/' + entry.name : entry.name;
    const stat = lstatSync(join(dir, entry.name));
    if (stat.isSymbolicLink()) throw Error('Packs cannot contain symbolic links: ' + rel);
    if (stat.isDirectory()) out.push(...walk(join(dir, entry.name), rel));
    else if (stat.isFile()) out.push(rel);
    else throw Error('Packs contain only regular files: ' + rel);
  }
  return out;
}

export function readPack(dir) {
  const root = resolve(dir);
  const stat = lstatSync(join(root, packManifest), { throwIfNoEntry: false });
  if (!stat?.isFile()) throw Error('No ' + packManifest + ' in ' + root + '. Create one with scaffold-kit pack init <dir>.');
  const manifest = JSON.parse(readFileSync(join(root, packManifest), 'utf8'));
  const allowed = ['$schema', 'schemaVersion', 'name', 'version', 'description', 'requires', 'files', 'packages', 'gitignore', 'notes'];
  for (const key of Object.keys(manifest)) if (!allowed.includes(key)) throw Error('Unknown pack field: ' + key + '.');
  if (manifest.schemaVersion !== 1) throw Error('Pack schemaVersion must be 1.');
  if (typeof manifest.name !== 'string' || !/^[a-z][a-z0-9-]{0,62}$/.test(manifest.name)) throw Error('Pack name must be lowercase letters, digits or hyphens.');
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw Error('Pack version must be MAJOR.MINOR.PATCH.');
  if (manifest.requires !== undefined && !object(manifest.requires)) throw Error('requires maps recipe fields to allowed values.');
  for (const [key, value] of Object.entries(manifest.requires ?? {}))
    if (!(typeof value === 'boolean' || (Array.isArray(value) && value.every(v => typeof v === 'string')))) throw Error('requires.' + key + ' must be true, false or a list of values.');
  if (manifest.packages !== undefined && !object(manifest.packages)) throw Error('packages maps root, web or api to package.json entries.');
  for (const [where, entries] of Object.entries(manifest.packages ?? {})) {
    if (!targets.includes(where)) throw Error('packages keys are root, web or api.');
    for (const [field, values] of Object.entries(entries)) {
      if (![...dependencyFields, 'scripts'].includes(field) || !object(values) || Object.values(values).some(v => typeof v !== 'string'))
        throw Error('packages.' + where + ' accepts dependencies, devDependencies and scripts as string maps.');
    }
  }
  if (manifest.gitignore !== undefined && !(Array.isArray(manifest.gitignore) && manifest.gitignore.every(l => typeof l === 'string' && !l.includes('\n'))))
    throw Error('gitignore must be a list of single-line patterns.');
  const filesDir = join(root, manifest.files ?? 'files');
  const files = {};
  let bytes = 0;
  if (lstatSync(filesDir, { throwIfNoEntry: false })?.isDirectory()) {
    for (const rel of walk(filesDir)) {
      const [where, ...rest] = rel.split('/');
      if (!targets.includes(where) || !rest.length) throw Error('Put pack files under files/root, files/web or files/api: ' + rel);
      const body = readFileSync(join(filesDir, rel));
      if (!Buffer.from(body.toString()).equals(body)) throw Error('Pack files must be UTF-8 text: ' + rel);
      bytes += body.length;
      if (bytes > maxBytes) throw Error('Packs are limited to 2 MB of files.');
      files[rel] = body.toString();
    }
  }
  return { ...manifest, files };
}

function fill(text, plan) {
  return placeholders.reduce((out, key) => out.replaceAll('{{' + key + '}}', String(plan[key] ?? '')), text);
}

function location(plan, where) {
  if (where === 'web' && !plan.hasWeb) throw Error('This pack writes web files but the project has no frontend.');
  if (where === 'api' && !plan.hasApi) throw Error('This pack writes API files but the project has no API.');
  return where === 'web' ? plan.webDir : where === 'api' ? plan.apiDir : '';
}

export function packProblems(pack, plan) {
  const problems = [];
  for (const [key, rule] of Object.entries(pack.requires ?? {})) {
    const value = plan[key];
    if (typeof rule === 'boolean' ? Boolean(value) !== rule : !rule.includes(String(value)))
      problems.push(key + ' must be ' + (typeof rule === 'boolean' ? String(rule) : rule.join(' or ')) + ' (project has ' + value + ')');
  }
  return problems;
}

// The files the pack wants, keyed by project path. Each value is the complete desired content.
export function packTargets(pack, plan, read) {
  const problems = packProblems(pack, plan);
  if (problems.length) throw Error('Pack ' + pack.name + ' does not fit this project: ' + problems.join('; ') + '.');
  const desired = {};
  for (const [rel, body] of Object.entries(pack.files)) {
    const [where, ...rest] = rel.split('/');
    const path = posix.normalize(posix.join(location(plan, where), fill(rest.join('/'), plan)));
    if (path.startsWith('../') || path.startsWith('/') || reserved.test(path)) throw Error('Packs cannot write ' + path + '.');
    desired[path] = fill(body, plan);
  }
  for (const [where, entries] of Object.entries(pack.packages ?? {})) {
    const path = posix.join(location(plan, where), 'package.json');
    const current = desired[path] ?? read(path);
    if (current === null) throw Error('Pack ' + pack.name + ' changes ' + path + ' but that file does not exist.');
    const pkg = JSON.parse(current);
    for (const field of [...dependencyFields, 'scripts']) {
      for (const [name, value] of Object.entries(entries[field] ?? {})) {
        const owner = field === 'scripts' ? [field] : dependencyFields;
        const existing = owner.map(f => pkg[f]?.[name]).find(v => v !== undefined);
        if (existing !== undefined && existing !== value) throw Error(path + ' already sets ' + (field === 'scripts' ? 'script ' : '') + name + ' to ' + existing + '; the pack wants ' + value + '.');
        if (existing === undefined) pkg[field] = Object.fromEntries(Object.entries({ ...pkg[field], [name]: value }).sort(([a], [b]) => field === 'scripts' ? 0 : a.localeCompare(b, 'en')));
      }
    }
    desired[path] = json(pkg);
  }
  if (pack.gitignore?.length) {
    const current = desired['.gitignore'] ?? read('.gitignore') ?? '';
    const lines = current.split('\n');
    const missing = pack.gitignore.filter(line => !lines.includes(line));
    if (missing.length) desired['.gitignore'] = current.replace(/\n*$/, '\n') + missing.join('\n') + '\n';
  }
  return desired;
}

// Apply packs while creating a project. Any conflict stops creation before files are written.
export function overlayPacks(plan, files, dirs = []) {
  const record = { schemaVersion: 1, packs: {} };
  for (const dir of dirs) {
    const pack = readPack(dir);
    if (record.packs[pack.name]) throw Error('Pack ' + pack.name + ' is listed twice.');
    const desired = packTargets(pack, plan, path => files[path] ?? null);
    for (const [path, body] of Object.entries(desired)) {
      const owned = path.endsWith('package.json') || path === '.gitignore';
      if (Object.hasOwn(files, path) && files[path] !== body && !owned) throw Error('Pack ' + pack.name + ' would replace generated ' + path + '. Rename the pack file or use add after creation to review a merge.');
      files[path] = body;
    }
    record.packs[pack.name] = { version: pack.version, files: Object.fromEntries(Object.keys(desired).sort().map(path => [path, hash(desired[path])])) };
  }
  if (dirs.length) files[packRecord] = json(record);
  return files;
}

function readRecord(root) {
  const text = inspect(root, packRecord);
  if (text === null) return { schemaVersion: 1, packs: {} };
  const record = JSON.parse(text);
  if (record.schemaVersion !== 1 || !object(record.packs)) throw Error('Unrecognized ' + packRecord + '.');
  return record;
}

export function packChange(projectDir, packDir, { apply = false } = {}) {
  const root = realpathSync(projectDir);
  const plan = readProjectPlan(root);
  const pack = readPack(packDir);
  const record = readRecord(root);
  const previous = record.packs[pack.name];
  const read = path => inspect(root, path);
  const desired = packTargets(pack, plan, read);
  const scratch = mkdtempSync(join(tmpdir(), 'scaffold-kit-pack-'));
  try {
    const changes = [], conflicts = [];
    for (const [file, body] of Object.entries(desired).sort(([a], [b]) => a.localeCompare(b, 'en'))) {
      const current = read(file);
      if (current === body) continue;
      const managed = file.endsWith('package.json') || file === '.gitignore';
      // A file this pack wrote before may be updated if nobody edited it since.
      const untouched = current !== null && previous?.files?.[file] === hash(current);
      if (current !== null && !managed && !untouched) { conflicts.push({ file, reason: 'Exists with different content. Move your edits or remove the file, then preview again.' }); continue; }
      changes.push({ file, before: current === null ? null : hash(current), after: hash(body), diff: filePatch(scratch, file, current, body), body });
    }
    const entry = { version: pack.version, files: Object.fromEntries(Object.keys(desired).sort().map(path => [path, hash(desired[path])])) };
    if (!isDeepStrictEqual(previous, entry) && (changes.length || !previous)) {
      const next = json({ ...record, packs: { ...record.packs, [pack.name]: entry } });
      const current = read(packRecord);
      changes.push({ file: packRecord, before: current === null ? null : hash(current), after: hash(next), diff: filePatch(scratch, packRecord, current, next), body: next });
    }
    const applied = apply && !conflicts.length;
    if (applied) for (const change of changes) replace(root, change);
    return { pack: pack.name, version: pack.version, applied, notes: (pack.notes ?? []).map(note => fill(note, plan)),
      changes: changes.map(({ body, ...change }) => change), conflicts };
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

const examplePack = {
  manifest: { $schema: 'https://scaffold-kit-docs.mumararshad4444.workers.dev/scaffold-pack.schema.json', schemaVersion: 1,
    name: 'team-standards', version: '1.0.0', description: 'Shared conventions for our projects.',
    requires: { hasJs: true },
    packages: { root: { scripts: { 'check:docs': 'node scripts/check-docs.mjs' } } },
    gitignore: ['.cache/'],
    notes: ['Run {{pm}} run check:docs to confirm the team docs are present.'] },
  files: {
    'files/root/docs/TEAM.md': '# {{name}} team notes\n\nDocument ownership, on-call and release steps here.\n',
    'files/root/scripts/check-docs.mjs': "import { existsSync } from 'node:fs';\n\nif (!existsSync('docs/TEAM.md')) {\n  console.error('docs/TEAM.md is missing.');\n  process.exit(1);\n}\nconsole.log('Team docs present.');\n",
  },
};

export function packCommand(args) {
  const [action, ...rest] = args;
  const { positionals, values } = parseArgs({ args: rest, allowPositionals: true, options: { json: { type: 'boolean' } } });
  if (action === 'init' && positionals.length === 1) {
    const dir = resolve(positionals[0]);
    if (lstatSync(dir, { throwIfNoEntry: false })) throw Error('Destination already exists: ' + dir);
    for (const [file, body] of Object.entries({ [packManifest]: json(examplePack.manifest), ...examplePack.files })) {
      mkdirSync(join(dir, posix.dirname(file)), { recursive: true });
      writeFileSync(join(dir, file), body, { flag: 'wx' });
    }
    console.log('Created ' + dir + '. Edit ' + packManifest + ' and files/, then preview it with: scaffold-kit add ' + positionals[0] + ' <project>');
    return;
  }
  if (action === 'check' && positionals.length === 1) {
    const pack = readPack(positionals[0]);
    const summary = { name: pack.name, version: pack.version, description: pack.description ?? '', requires: pack.requires ?? {},
      files: Object.keys(pack.files), packages: pack.packages ?? {}, gitignore: pack.gitignore ?? [] };
    console.log(values.json ? JSON.stringify(summary, null, 2) : [pack.name + ' ' + pack.version + (pack.description ? ' · ' + pack.description : ''),
      ...summary.files.map(f => '  file     ' + f), ...Object.entries(summary.packages).map(([w, e]) => '  package  ' + w + ': ' + Object.keys(e).join(', '))].join('\n'));
    return;
  }
  throw Error('Usage: scaffold-kit pack init <new-dir> | pack check <pack-dir> [--json]');
}

export function isPackDirectory(value) {
  return typeof value === 'string' && lstatSync(join(resolve(value), packManifest), { throwIfNoEntry: false })?.isFile() === true;
}
