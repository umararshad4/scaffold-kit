// Install fresh project fixtures and exercise the generated servers, clients and database contracts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { managers } from '../src/catalog.mjs';
import { managerCommand } from '../src/disk.mjs';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'scaffold-typed-api-'));
const env = { ...process.env, PATH: dirname(process.execPath) + delimiter + process.env.PATH };
function run(dir, cmd, args, extra = {}) {
  execFileSync(cmd, args, { cwd: dir, stdio: 'inherit', env: { ...env, ...extra }, timeout: 180000 });
}

try {
  const cases = [
    { backend: 'express', database: 'none', structure: 'layered' },
    { backend: 'fastify', database: 'sqlite', structure: 'feature' },
    { backend: 'hono', database: 'none', structure: 'layered', web: 'vue' },
    { backend: 'hono', database: 'sqlite', structure: 'feature', runtime: 'bun', web: 'react' },
    { backend: 'hono', database: 'postgres', structure: 'feature' },
  ];
  for (const [index, profile] of cases.entries()) {
    const { backend, database, structure, runtime = 'node', web } = profile;
    const dir = join(root, 'tasks-' + index);
    run(root, process.execPath, [cli, 'create', dir, '--mode', web ? 'fullstack' : 'backend', '--backend', backend,
      '--structure', structure, '--database', database, '--runtime', runtime, ...(web ? ['--frontend', web] : [])]);
    run(root, process.execPath, [cli, 'install', dir]);
    const [cmd, ...prefix] = managerCommand({ pm: 'npm', packageManagerVersion: managers.npm.version }, dir);
    const script = (cwd, name, extra) => run(cwd, cmd, [...prefix, 'run', name], extra);
    const api = web ? join(dir, 'apps/api') : dir;
    if (database === 'postgres' && env.TEST_TASKS_DATABASE_URL) {
      script(api, 'tasks:init', { DATABASE_URL: env.TEST_TASKS_DATABASE_URL });
    }
    script(dir, 'build');
    script(dir, 'test');

    if (web) {
      // Executing the real client crosses a TCP socket. Compiling the same file
      // also verifies that changing a request or response type breaks the contract.
      const checker = join(dir, 'apps/web/src/rpc-check.ts');
      writeFileSync(checker, [
        "import { createTasksClient } from './api/client.ts';",
        'export async function check(origin: string) {',
        '  const client = createTasksClient(origin);',
        "  const created = await client.$post({ json: { title: 'From the RPC client' } });",
        "  if (created.status !== 201) throw new Error('create failed');",
        '  const task = await created.json();',
        "  if (task.done || !task.id) throw new Error('wrong response');",
        "  const result = await client[':id'].$delete({ param: { id: task.id } });",
        "  if (result.status !== 204) throw new Error('delete failed');",
        '}', '',
        'export function checkTypes(client: ReturnType<typeof createTasksClient>) {',
        '  // @ts-expect-error title must be a string',
        '  return client.$post({ json: { title: 42 } });',
        '}', '',
      ].join('\n'));
      script(dirname(dirname(checker)), 'typecheck');
      writeFileSync(join(dir, 'verify.mts'), [
        "import { check } from './apps/web/src/rpc-check.ts';",
        "import { startApi } from './apps/api/src/app.mjs';",
        "const api = await startApi({ port: 0, databaseEnv: { SQLITE_PATH: ':memory:' } });",
        "try { await check('http://127.0.0.1:' + api.port); } finally { await api.close(); }",
      ].join('\n'));
      run(dir, runtime === 'bun' ? 'bun' : process.execPath, ['verify.mts']);
    }

    if (database === 'sqlite' || database === 'postgres' && env.TEST_TASKS_DATABASE_URL) {
      writeFileSync(join(api, 'verify-persistence.mts'), [
        "import assert from 'node:assert/strict';", "import { startApi } from './src/app.mjs';",
        "const api = await startApi({ port: 0 });",
        'let task;', 'try {',
        "  const response = await fetch('http://127.0.0.1:' + api.port + '/api/tasks', { method: 'POST',",
        "    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Persist me' }) });",
        '  assert.equal(response.status, 201); task = await response.json();', '} finally { await api.close(); }',
        'const reopened = await startApi({ port: 0 });', 'try {',
        "  const url = 'http://127.0.0.1:' + reopened.port + '/api/tasks/' + task.id;",
        '  assert.deepEqual(await (await fetch(url)).json(), task);',
        "  assert.equal((await fetch(url, { method: 'DELETE' })).status, 204);", '} finally { await reopened.close(); }',
      ].join('\n'));
      run(api, runtime === 'bun' ? 'bun' : process.execPath, ['verify-persistence.mts'],
        database === 'sqlite' ? { SQLITE_PATH: join(dir, 'fixture.sqlite') } : { DATABASE_URL: env.TEST_TASKS_DATABASE_URL });
    }
    assert.ok(readFileSync(join(api, 'API.md'), 'utf8').includes('/api/tasks'));
    console.log('PASS', backend, runtime, database, web ?? 'standalone');
  }
  if (!env.TEST_TASKS_DATABASE_URL) console.log('PostgreSQL live persistence requires an isolated TEST_TASKS_DATABASE_URL.');
} finally {
  rmSync(root, { recursive: true, force: true });
}
