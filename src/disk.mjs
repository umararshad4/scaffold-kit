import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { managers, nodeRange, readRecipe } from './catalog.mjs';

export function preflight(target) {
  if (lstatSync(target, { throwIfNoEntry: false })) throw Error('Destination already exists: ' + target + '. Choose a new directory.');
  if (!existsSync(dirname(target))) throw Error('Create the parent directory first: ' + dirname(target));
}

export function readConfig(path, { allowPreview = false } = {}) {
  try {
    const input = JSON.parse(readFileSync(path, 'utf8'));
    return readRecipe(allowPreview && input?.stack && Array.isArray(input.files) ? input.stack : input);
  }
  catch (error) { throw Error(path + ': ' + error.message); }
}

// Reserve the new directory exclusively. Roll back only entries this call created.
export function createDirectory(target, files) {
  try { mkdirSync(target); }
  catch (error) {
    if (error.code === 'EEXIST') throw Error('Destination already exists: ' + target + '. Choose a new directory.');
    throw error;
  }
  const created = [];
  const directories = new Set([target]);
  function ensure(dir) {
    if (directories.has(dir)) return;
    ensure(dirname(dir));
    mkdirSync(dir);
    directories.add(dir);
  }
  try {
    for (const [file, content] of Object.entries(files)) {
      const path = join(target, file);
      ensure(dirname(path));
      const fd = openSync(path, 'wx');
      created.push(path);
      try { writeFileSync(fd, content); } finally { closeSync(fd); }
    }
  } catch (error) {
    for (const path of created.reverse()) { try { unlinkSync(path); } catch { /* Keep the original error. */ } }
    for (const dir of [...directories].reverse()) { try { rmdirSync(dir); } catch { /* Keep concurrent user files. */ } }
    throw error;
  }
}

// Follow no symlinks when comparing a recipe to a user-edited tree.
export function differences(dir, files) {
  const result = [];
  for (const [file, expected] of Object.entries(files)) {
    let current = dir;
    const parts = file.split('/');
    try {
      let unsafe = false;
      for (const [index, part] of parts.entries()) {
        current = join(current, part);
        const stat = lstatSync(current);
        if (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) { unsafe = true; break; }
      }
      if (unsafe || readFileSync(current, 'utf8') !== expected) result.push({ file, state: 'modified' });
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      result.push({ file, state: 'missing' });
    }
  }
  return result.sort((a, b) => a.file.localeCompare(b.file));
}

function command(bin, args, cwd, live = false, env = process.env) {
  // Windows distributes the Node toolchain launchers as .cmd wrappers. Arguments
  // reaching this branch are fixed tool names/flags from the bundled catalog.
  const shell = process.platform === 'win32' && ['npm', 'yarn', 'pnpm', 'corepack'].includes(bin);
  return spawnSync(bin, args, { cwd, shell, encoding: 'utf8', env,
    ...(live ? { stdio: ['inherit', 2, 2] } : { timeout: 15000 }) });
}
function version(bin, cwd) {
  const r = command(bin, ['--version'], cwd);
  return r.status === 0 ? r.stdout.trim().split('\n').at(-1) : undefined;
}
export function compatibleManager(version, pinned) {
  const actual = /^(\d+)\.(\d+)\.(\d+)$/.exec(version || '');
  const [major, minor, patch] = pinned.split('.').map(Number);
  return !!actual && Number(actual[1]) === major && (Number(actual[2]) > minor || (Number(actual[2]) === minor && Number(actual[3]) >= patch));
}
export function managerCommand(p, dir) {
  if (compatibleManager(version(p.pm, dir), p.packageManagerVersion)) return [p.pm];
  if (p.pm !== 'bun' && version('corepack', dir)) return ['corepack', p.pm + '@' + p.packageManagerVersion];
  throw Error('Install ' + p.pm + ' ' + p.packageManagerVersion + (p.pm === 'bun' ? '.' : ', or install Corepack for pinned-tool execution.'));
}

export function install(p, dir) {
  const commands = [];
  let launcher;
  if (p.hasJs) {
    const manager = managers[p.pm];
    const foreign = foreignLocks(dir, manager.lock);
    if (foreign.length) throw Error('Conflicting lockfile(s): ' + foreign.join(', ') + '. Review the selected manager before installing.');
    const args = existsSync(join(dir, manager.lock)) ? manager.frozen : ['install'];
    launcher = managerCommand(p, dir);
    commands.push({ cwd: dir, args: [...launcher, ...args] });
  }
  if (p.python) {
    const cwd = join(dir, p.apiDir);
    commands.push({ cwd, args: existsSync(join(cwd, 'uv.lock')) ? ['uv', 'sync', '--locked'] : ['uv', 'sync'] });
  }
  for (const { cwd, args } of commands) {
    console.error('Installing in ' + (relative(dir, cwd) || basename(dir)) + ' with ' + args.join(' '));
    const initialYarn = p.pm === 'yarn' && !existsSync(join(dir, 'yarn.lock'));
    const env = initialYarn ? { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' } : process.env;
    const r = command(args[0], args.slice(1), cwd, true, env);
    if (r.status !== 0) throw Error('Install failed in ' + cwd + ': ' + (r.error?.message ?? r.signal ?? 'exit ' + r.status) +
      '. Generated files are available. Correct the dependency or tool problem and retry the install command.');
  }
  return launcher?.join(' ');
}

function foreignLocks(dir, lock) {
  return [...Object.values(managers).map(m => m.lock), 'bun.lockb', 'npm-shrinkwrap.json']
    .filter(other => other !== lock && existsSync(join(dir, other)));
}

export function diagnose(p, dir) {
  const checks = [];
  function check(item, ok, detail) { checks.push({ item, ok: Boolean(ok), detail }); }
  const [major, minor] = process.versions.node.split('.').map(Number);
  check('node', major >= 26 || (major === 24 && minor >= 15), process.version + ' (requires ' + nodeRange + ')');
  check('git', version('git', dir), 'Git is required for three-way merges during maintenance.');
  if (p.hasJs) {
    const v = version(p.pm, dir);
    let available = compatibleManager(v, p.packageManagerVersion);
    let detail = p.pm + ' ' + (v ?? 'missing') + ', recipe ' + p.packageManagerVersion;
    if (!available && p.pm !== 'bun') {
      const spec = p.pm + '@' + p.packageManagerVersion;
      const cached = command('corepack', [spec, '--version'], dir, false, { ...process.env, COREPACK_ENABLE_NETWORK: '0' });
      if (cached.status === 0 && cached.stdout.trim() === p.packageManagerVersion) {
        available = true;
        detail += '. Use corepack ' + spec + ' to run the pinned version.';
      }
    }
    check('manager', available, detail);
    if (p.runtime === 'bun') {
      const runtime = p.pm === 'bun' ? v : version('bun', dir);
      check('runtime', compatibleManager(runtime, managers.bun.version),
        'Bun ' + (runtime ?? 'missing') + ', API runtime requires ' + managers.bun.version);
    }
    const lock = managers[p.pm].lock;
    check('lockfile', existsSync(join(dir, lock)), lock + ' is created by the first install');
    check('dependencies', existsSync(join(dir, 'node_modules')), 'Install JavaScript dependencies at the project root.');
    const foreign = foreignLocks(dir, lock);
    check('single-lockfile', !foreign.length, foreign.length ? 'Other root lockfiles: ' + foreign.join(', ') : 'One package-manager family selected');
  }
  if (p.python) {
    const v = version('uv', dir);
    check('uv', v, v ?? 'Install uv to run Python.');
    check('python-lockfile', existsSync(join(dir, p.apiDir, 'uv.lock')), 'Run uv sync in ' + (p.apiDir || '.'));
    check('python-environment', existsSync(join(dir, p.apiDir, '.venv')), 'Default uv environment ' + join(p.apiDir, '.venv'));
  }
  return checks;
}
