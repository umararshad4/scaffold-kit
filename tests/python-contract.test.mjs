import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolvePlan } from '../src/catalog.mjs';
import { render } from '../src/project.mjs';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const profiles = [
  ['none', 'none', 'none'], ['sqlite', 'none', 'bearer'], ['sqlite', 'sqlalchemy', 'none'],
  ['postgres', 'none', 'none'], ['postgres', 'sqlalchemy', 'bearer'],
];

test('modern FastAPI contracts cover each persistence backend and selected authentication', () => {
  for (const [database, orm, auth] of profiles) {
    const p = resolvePlan({ mode: 'fullstack', backend: 'fastapi', database, orm, auth });
    const files = render(p);
    assert.ok(files['apps/api/API.md']);
    assert.match(files['apps/api/app/export_openapi.py'], /app\.openapi\(\)/);
    assert.equal(files['apps/web/src/api/schema.d.ts'].includes('"/api/private"'), auth === 'bearer');
    for (const route of ['/api/tasks', '/api/tasks/{task_id}', '/api/health', '/api/ready']) {
      assert.ok(files['apps/web/src/api/schema.d.ts'].includes('"' + route + '"'));
    }
    assert.equal(Boolean(files['apps/api/migrations/versions/0002_tasks.py']), orm === 'sqlalchemy');
    assert.equal(Boolean(files['apps/api/app/task_store.py'].includes('import psycopg')), database === 'postgres' && orm === 'none');
  }
  const legacy = render(resolvePlan({ mode: 'fullstack', backend: 'fastapi', catalogVersion: '2026-11-29.3' }));
  assert.equal(legacy['apps/api/app/tasks.py'], undefined);
});

function run(dir, command, args, env = {}) {
  return execFileSync(command, args, { cwd: dir, env: { ...process.env, ...env }, stdio: 'pipe', encoding: 'utf8', timeout: 120_000 });
}

async function serve(api, env, exercise) {
  const python = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python';
  const script = 'import socket,uvicorn\ns=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1], flush=True)\nuvicorn.Server(uvicorn.Config("main:app",log_level="warning")).run(sockets=[s])';
  const child = spawn(join(api, python), ['-c', script], { cwd: api, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = once(child, 'exit');
  let stderr = '';
  child.stderr.on('data', text => { stderr += text; });
  const lines = createInterface({ input: child.stdout });
  try {
    const port = await Promise.race([once(lines, 'line').then(([line]) => Number(line)), exited.then(() => { throw new Error(stderr || 'API exited during startup'); })]);
    const url = 'http://127.0.0.1:' + port;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(stderr || 'API exited during startup');
      try { if ((await fetch(url + '/api/health', { signal: AbortSignal.timeout(1000) })).ok) break; } catch {}
      await setTimeout(40);
    }
    return await exercise(url);
  } finally {
    lines.close();
    child.kill('SIGTERM');
    await exited;
  }
}

test('installed FastAPI profiles serve requests, regenerate matching clients and preserve tasks on persistent stores', {
  skip: !process.env.SCAFFOLD_FASTAPI_E2E && 'Set SCAFFOLD_FASTAPI_E2E=1 with Bun, uv and Docker available',
  timeout: 600_000,
}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'scaffold-fastapi-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const docker = args => execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe', timeout: 120_000 }).trim();
  const container = docker(['run', '--detach', '--rm', '--publish', '127.0.0.1::5432', '--env', 'POSTGRES_PASSWORD=kit-test', 'postgres:17']);
  t.after(() => docker(['rm', '--force', container]));
  for (let i = 0; i < 80; i++) {
    try { docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']); break; }
    catch (error) { if (i === 79) throw error; await setTimeout(250); }
  }
  const port = docker(['port', container, '5432/tcp']).split(':').at(-1);
  const url = 'postgresql://postgres:kit-test@127.0.0.1:' + port + '/postgres';

  const existing = new Map();
  for (const [database, orm, auth] of profiles) {
    const name = database + '-' + orm;
    run(root, process.execPath, [cli, 'create', name, '--mode', 'fullstack', '--backend', 'fastapi', '--database', database, '--orm', orm, '--auth', auth, '--pm', 'bun']);
    const dir = join(root, name);
    const api = join(dir, 'apps/api');
    const web = join(dir, 'apps/web');
    const env = { SQLITE_PATH: join(root, 'test.sqlite'), DATABASE_URL: url, TEST_DATABASE_URL: url };
    run(dir, 'bun', ['install']);
    run(api, 'uv', ['sync']);
    run(web, 'bun', ['run', 'api:check']);
    run(web, 'bun', ['run', 'build']);
    run(api, 'uv', ['run', 'python', '-m', 'unittest', 'discover', '-s', 'tests'], env);
    if (orm === 'sqlalchemy') {
      run(api, 'uv', ['run', 'alembic', 'upgrade', 'head'], env);
      run(api, 'uv', ['run', 'alembic', 'check'], env);
    } else if (database === 'postgres') run(api, 'uv', ['run', 'python', '-m', 'app.task_store'], env);

    const id = await serve(api, env, async url => {
      const bundle = join(dir, 'test-client.mjs');
      run(web, 'bun', ['build', 'src/api/client.ts', '--target=node', '--format=esm', '--outfile=' + bundle, '--define', 'import.meta.env.VITE_API_ORIGIN=' + JSON.stringify(url)]);
      const client = await import(pathToFileURL(bundle).href);
      if (existing.has(database)) {
        assert.ok((await client.listTasks()).data.some(task => task.id === existing.get(database)), 'the ORM migration must retain existing tasks');
      }
      const created = await client.createTask(name);
      assert.equal(created.response.status, 201);
      const id = created.data.id;
      assert.equal((await client.updateTask(id, 'Updated', true)).data.done, true);
      assert.ok((await client.listTasks()).data.some(task => task.id === id));
      const extra = await client.createTask('Remove me');
      assert.equal((await client.deleteTask(extra.data.id)).response.status, 204);
      return id;
    });
    await serve(api, env, async url => {
      const response = await fetch(url + '/api/tasks');
      assert.equal(response.status, 200);
      assert.equal((await response.json()).some(task => task.id === id), database !== 'none');
    });

    if (database !== 'none') existing.set(database, id);
    if (database === 'none') {
      appendFileSync(join(api, 'main.py'), '\n@app.get("/api/version")\ndef version() -> str:\n    return "dev"\n');
      const before = readFileSync(join(web, 'src/api/schema.d.ts'), 'utf8');
      assert.throws(() => run(web, 'bun', ['run', 'api:check']), /API types have changed/);
      assert.equal(readFileSync(join(web, 'src/api/schema.d.ts'), 'utf8'), before);
      run(web, 'bun', ['run', 'api:types']);
      assert.match(readFileSync(join(web, 'src/api/schema.d.ts'), 'utf8'), /"\/api\/version"/);
      run(web, 'bun', ['run', 'api:check']);
    }
  }
});
