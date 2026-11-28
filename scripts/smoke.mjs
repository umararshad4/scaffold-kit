import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { managers, resolvePlan } from '../src/catalog.mjs';
import { managerCommand } from '../src/disk.mjs';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const profiles = {
  npm: ['--frontend', 'react', '--backend', 'fastify', '--auth', 'bearer', '--ci'],
  pnpm: ['--frontend', 'svelte', '--backend', 'hono', '--sync', 'yjs'],
  yarn: ['--frontend', 'vue', '--backend', 'fastapi', '--db', 'sqlite', '--orm', 'sqlalchemy', '--structure', 'layered', '--deploy', 'docker'],
  bun: ['--frontend', 'solid', '--backend', 'express', '--architecture', 'microfrontend', '--style', 'tailwind'],
};
function run(args, cwd, expectedStatus = 0) {
  const shell = process.platform === 'win32' && ['npm', 'pnpm', 'yarn', 'corepack'].includes(args[0]);
  const r = spawnSync(args[0], args.slice(1), { cwd, encoding: 'utf8', timeout: 240000, shell, maxBuffer: 8 * 1024 * 1024 });
  if (r.status !== expectedStatus) throw Error(args.join(' ') + '\n' + (r.stdout ?? '') + (r.stderr ?? '') + (r.error?.message ?? ''));
  return r.stdout;
}
async function ports() {
  const servers = [createServer(), createServer(), createServer()];
  await Promise.all(servers.map(s => new Promise((res, rej) => s.once('error', rej).listen(0, '127.0.0.1', res))));
  const numbers = servers.map(s => s.address().port);
  await Promise.all(servers.map(s => new Promise(res => s.close(res))));
  return numbers;
}
async function assertDev(p, tool, cwd, editedRoute) {
  const [api, web, remote] = await ports();
  const webOrigin = 'http://localhost:' + web;
  const remoteOrigin = 'http://localhost:' + remote;
  const token = randomBytes(32).toString('hex');
  const env = { ...process.env, PORT: String(api), WEB_PORT: String(web), REMOTE_PORT: String(remote),
    API_ORIGIN: 'http://127.0.0.1:' + api, VITE_REMOTE_URL: remoteOrigin + '/remote.js', REMOTE_HOST_ORIGIN: webOrigin, APP_API_TOKEN: token };
  const windows = process.platform === 'win32';
  const child = spawn(tool[0], [...tool.slice(1), 'run', 'dev'], { cwd, env, detached: !windows,
    shell: windows && ['corepack', 'npm', 'pnpm', 'yarn'].includes(tool[0]), stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  const collect = chunk => { logs = (logs + chunk).slice(-6000); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  const ended = once(child, 'close');
  const url = webOrigin + '/api/health';
  try {
    const deadline = Date.now() + 45000;
    let health;
    while (Date.now() < deadline && child.exitCode === null) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(1200) });
        if (r.ok) { health = await r.json(); break; }
      } catch { /* Services start independently. */ }
      await delay(150);
    }
    assert.deepEqual(health, { status: 'ok', framework: p.backend }, logs);
    assert.equal((await fetch(webOrigin + '/api/ready')).status, 200);
    if (editedRoute) {
      const response = await fetch(webOrigin + '/api/custom-health');
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { team: 'sample' });
      assert.ok(existsSync(join(cwd, p.apiDir, 'app.sqlite')), 'SQLite readiness opened a real database');
    }
    assert.match(await (await fetch(webOrigin)).text(), /id="app"/);
    if (p.auth === 'bearer') {
      assert.equal((await fetch(webOrigin + '/api/private')).status, 401);
      const protectedCall = await fetch(webOrigin + '/api/private', { headers: { Authorization: 'Bearer ' + token } });
      assert.equal(protectedCall.status, 200);
    }
    if (p.remoteDir) {
      const module = await fetch(remoteOrigin + '/remote.js', { headers: { Origin: webOrigin } });
      assert.equal(module.headers.get('access-control-allow-origin'), webOrigin);
      assert.match(await module.text(), /export function mount/);
    }
  } finally {
    if (child.pid && child.exitCode === null) {
      if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      else { try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; } }
    }
    await ended;
  }
}

function addToInstalledProject(cwd) {
  const route = 'apps/api/src/features/health/routes.mjs';
  const path = join(cwd, route);
  const original = readFileSync(path, 'utf8');
  assert.ok(original.endsWith('}\n'));
  writeFileSync(path, original.slice(0, -2) + "  app.get('/api/custom-health', async () => ({ team: 'sample' }));\n}\n");
  const lock = join(cwd, managers.npm.lock);
  const before = readFileSync(lock);
  for (const feature of ['tailwind', 'sqlite']) {
    const add = [process.execPath, cli, 'add', feature, cwd, '--json'];
    const preview = JSON.parse(run(add, cwd));
    assert.ok(preview.changes.length > 0);
    assert.deepEqual(preview.conflicts, []);
    assert.deepEqual(JSON.parse(run([...add, '--apply'], cwd)).changes, preview.changes);
    assert.deepEqual(JSON.parse(run([...add, '--apply'], cwd)).changes, []);
  }
  assert.deepEqual(readFileSync(lock), before, 'Offline additions preserve the installed lockfile');
  return route;
}

const selected = process.argv.slice(2);
for (const pm of selected.length ? selected : Object.keys(profiles)) {
  if (!Object.hasOwn(profiles, pm)) throw Error('Choose one of: ' + Object.keys(profiles).join(', '));
  const scratch = mkdtempSync(join(tmpdir(), 'scaffold-kit-smoke-'));
  const cwd = join(scratch, 'sample');
  try {
    run([process.execPath, cli, 'create', 'sample', '--pm', pm, ...profiles[pm], '--install'], scratch);
    const editedRoute = pm === 'npm' ? addToInstalledProject(cwd) : undefined;
    const p = resolvePlan(JSON.parse(readFileSync(join(cwd, 'stackkit.json'), 'utf8')));
    const tool = managerCommand(p, cwd);
    if (editedRoute) {
      assert.equal(p.style, 'tailwind');
      assert.equal(p.database, 'sqlite');
      run([...tool, 'install'], cwd);
    }
    run([...tool, ...managers[pm].frozen], cwd);
    if (p.python) run(['uv', 'sync', '--locked'], join(cwd, p.apiDir));
    run([...tool, 'run', 'build'], cwd);
    run([...tool, 'run', 'test'], cwd);
    assert.ok(existsSync(join(cwd, p.webDir, 'dist/index.html')));
    run([process.execPath, cli, 'doctor', cwd], scratch);
    const diff = run([process.execPath, cli, 'diff', cwd, '--json'], scratch, editedRoute ? 1 : 0);
    assert.deepEqual(JSON.parse(diff), editedRoute ? [{ file: editedRoute, state: 'modified' }] : []);
    if (editedRoute) {
      const assets = join(cwd, p.webDir, 'dist/assets');
      const sheets = readdirSync(assets).filter(name => name.endsWith('.css'));
      assert.ok(sheets.some(name => readFileSync(join(assets, name), 'utf8').includes('tailwindcss v4')));
    }
    await assertDev(p, tool, cwd, editedRoute);
    const lockPath = join(cwd, managers[pm].lock);
    const locked = readFileSync(lockPath);
    const manifestPath = join(cwd, 'package.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    mkdirSync(join(cwd, 'lock-probe'));
    writeFileSync(join(cwd, 'lock-probe/package.json'), '{"name":"lock-probe","version":"1.0.0"}');
    manifest.devDependencies = { ...manifest.devDependencies, 'lock-probe': 'file:./lock-probe' };
    writeFileSync(manifestPath, JSON.stringify(manifest));
    assert.throws(() => run([process.execPath, cli, 'install', cwd], scratch), /Install failed/);
    assert.deepEqual(readFileSync(lockPath), locked);
    console.log('PASS ' + pm + ' ' + p.packageManagerVersion + ' · ' + p.frontend + ' + ' + p.backend +
      (editedRoute ? ' · day-two Tailwind + SQLite and custom route' : '') +
      ' · install, frozen retry, build, API tests, doctor, diff, live dev proxy and stale-lock refusal');
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}
