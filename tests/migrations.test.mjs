import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolvePlan } from '../src/catalog.mjs';
import { render } from '../src/project.mjs';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const pg = { backend: 'hono', database: 'postgres', orm: 'drizzle' };
const sqlite = { ...pg, runtime: 'bun', database: 'sqlite' };

test('Drizzle baseline uses the API schema and matching dialect in workspaces and standalone services', () => {
  for (const [profile, structure, schemaDir] of [[pg, 'feature', 'infrastructure'], [sqlite, 'layered', 'data']]) {
    const p = resolvePlan({ ...profile, structure, mode: profile === pg ? 'fullstack' : 'backend' });
    const f = render(p);
    const api = key => f[p.apiDir ? p.apiDir + '/' + key : key];
    const journal = JSON.parse(api('drizzle/meta/_journal.json'));
    assert.equal(journal.dialect, profile.database === 'postgres' ? 'postgresql' : 'sqlite');
    assert.ok(api('drizzle/' + journal.entries[0].tag + '.sql').includes('scaffold_kit_examples'));
    assert.ok(api('drizzle.config.ts').includes('src/' + schemaDir + '/schema.mjs'));
    assert.match(api('ORM.md'), /db:generate/);
    assert.ok(JSON.parse(api('package.json')).devDependencies['drizzle-kit']);
  }
  assert.throws(() => resolvePlan({ ...sqlite, mode: 'backend', catalogVersion: '2026-11-29.3' }), /Drizzle/);
  assert.throws(() => resolvePlan({ ...sqlite, runtime: 'node', mode: 'backend' }), /Drizzle/);
  const legacy = render(resolvePlan({ ...pg, mode: 'backend', catalogVersion: '2026-11-29.3' }));
  assert.equal(legacy['drizzle.config.ts'], undefined);
});

test('Alembic points both layouts at the active model and ships an initial revision', () => {
  for (const structure of ['layered', 'feature']) {
    const p = resolvePlan({ mode: 'backend', backend: 'fastapi', database: 'sqlite', orm: 'sqlalchemy', structure });
    const files = render(p);
    assert.ok(files['migrations/env.py'].includes((structure === 'layered' ? 'app.data' : 'app.infrastructure') + '.schema import Base'));
    assert.match(files['migrations/versions/0001_examples.py'], /scaffold_kit_examples/);
    assert.match(files['pyproject.toml'], /alembic==/);
    assert.ok(files['migrations/script.py.mako']);
    assert.match(files['ORM.md'], /alembic revision --autogenerate/);
  }
});

function run(dir, command, args, env = {}) {
  return execFileSync(command, args, { cwd: dir, encoding: 'utf8', stdio: 'pipe', timeout: 120_000, env: { ...process.env, ...env } });
}

function fixture(root, name, backend, database) {
  const args = ['--mode', 'backend', '--backend', backend, '--database', database];
  if (backend === 'hono') args.push('--pm', 'bun', '--runtime', database === 'sqlite' ? 'bun' : 'node', '--orm', 'drizzle');
  else args.push('--orm', 'sqlalchemy');
  run(root, process.execPath, [cli, 'create', name, ...args]);
  const dir = join(root, name);
  run(dir, backend === 'hono' ? 'bun' : 'uv', [backend === 'hono' ? 'install' : 'sync']);
  return dir;
}

// The fixture owns this database. Simulate an unrelated table with the starter's name.
function rejectIncompatibleBaseline(query, migrate) {
  query("CREATE TABLE scaffold_kit_examples (id text PRIMARY KEY, label integer NOT NULL)");
  query("INSERT INTO scaffold_kit_examples VALUES ('local-row', 42)");
  assert.throws(migrate, /baseline/i);
  assert.match(query("SELECT label FROM scaffold_kit_examples WHERE id='local-row'"), /42/);
  query("DROP TABLE scaffold_kit_examples");
}

function verifyDrizzle(dir, env) {
  const script = name => run(dir, 'bun', ['run', 'db:' + name], env);
  const query = env.SQLITE_PATH
    ? sql => run(dir, 'bun', ['-e', "import { Database } from 'bun:sqlite'; const db = new Database(process.env.SQLITE_PATH, {create:true}); console.log(db.query(process.argv[1]).all()); db.close();", sql], env)
    : sql => run(dir, process.execPath, ['--input-type=module', '-e', "import pg from 'pg'; const client = new pg.Client({connectionString:process.env.DATABASE_URL}); await client.connect(); try { console.log((await client.query(process.argv[1])).rows); } finally { await client.end(); }", sql], env);
  rejectIncompatibleBaseline(query, () => script('migrate'));
  script('init'); // Adoption of an app seeded before its first migration.
  script('migrate');
  script('migrate');
  assert.match(script('example'), /Hello from your database/);
  script('generate');
  const sqlFiles = () => readdirSync(join(dir, 'drizzle')).filter(f => f.endsWith('.sql'));
  assert.equal(sqlFiles().length, 1, 'the committed snapshot must match the generator');
  const schema = join(dir, 'src/infrastructure/schema.mjs');
  writeFileSync(schema, readFileSync(schema, 'utf8').replace("  label: text('label')", "  note: text('note'),\n  label: text('label')"));
  script('generate');
  assert.equal(sqlFiles().length, 2);
  script('migrate');
  const row = JSON.parse(script('example').trim());
  assert.equal(row.note, null);
  assert.equal(row.id, 'welcome');
}

function verifyAlembic(dir, env) {
  const uv = (...args) => run(dir, 'uv', ['run', ...args], env);
  const query = sql => uv('python', '-c', 'import sys\nfrom app.db import open_engine\nwith open_engine("migrate").begin() as connection:\n    result = connection.exec_driver_sql(sys.argv[1])\n    if result.returns_rows: print(result.all())', sql);
  rejectIncompatibleBaseline(query, () => uv('alembic', 'upgrade', 'head'));
  uv('python', '-m', 'app.db', 'init');
  uv('alembic', 'upgrade', 'head');
  uv('alembic', 'upgrade', 'head');
  uv('alembic', 'check');
  const schema = join(dir, 'app/infrastructure/schema.py');
  writeFileSync(schema, readFileSync(schema, 'utf8') + '\n    note: Mapped[str | None] = mapped_column(Text, nullable=True)\n');
  uv('alembic', 'revision', '--autogenerate', '-m', 'add note');
  const revision = readdirSync(join(dir, 'migrations/versions')).find(f => f.endsWith('add_note.py'));
  assert.match(readFileSync(join(dir, 'migrations/versions', revision), 'utf8'), /add_column/);
  uv('alembic', 'upgrade', 'head');
  uv('alembic', 'check');
  assert.match(uv('python', '-m', 'app.db', 'example'), /Hello from your database/);
}

test('installed migration generators advance SQLite and PostgreSQL, keep data, and accept repeat runs', {
  skip: !process.env.SCAFFOLD_MIGRATIONS_E2E && 'Set SCAFFOLD_MIGRATIONS_E2E=1 with Bun, uv and Docker available',
  timeout: 600_000,
}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'scaffold-migrations-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  verifyDrizzle(fixture(root, 'bun-sqlite', 'hono', 'sqlite'), { SQLITE_PATH: 'test.sqlite' });
  verifyAlembic(fixture(root, 'python-sqlite', 'fastapi', 'sqlite'), { SQLITE_PATH: 'test.sqlite' });
  const docker = args => execFileSync('docker', args, { encoding: 'utf8', timeout: 120_000 });
  const container = docker(['run', '--detach', '--rm', '--publish', '127.0.0.1::5432', '--env', 'POSTGRES_PASSWORD=scaffold-test', 'postgres:17']).trim();
  t.after(() => docker(['rm', '--force', container]));
  for (let i = 0; i < 60; i++) {
    try { docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']); break; }
    catch (error) { if (i === 59) throw error; await setTimeout(250); }
  }
  const port = docker(['port', container, '5432/tcp']).trim().split(':').at(-1);
  for (const [db, backend, verify] of [['js', 'hono', verifyDrizzle], ['py', 'fastapi', verifyAlembic]]) {
    docker(['exec', container, 'createdb', '-U', 'postgres', db]);
    verify(fixture(root, backend + '-postgres', backend, 'postgres'), { DATABASE_URL: 'postgresql://postgres:scaffold-test@127.0.0.1:' + port + '/' + db });
  }
});
