import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { atLeast, workbenchRevision, managers } from './catalog.mjs';

const layouts = {
  feature: { health: 'features/health/routes', private: 'features/private/routes', data: 'infrastructure' },
  layered: { health: 'routes/health', private: 'routes/private', data: 'data' },
};

const nodeFrameworks = {
  express: {
    dependencies: { express: '5.3.0', helmet: '8.3.0' },
    imports: "import express from 'express';\nimport helmet from 'helmet';",
    setup: `  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });`,
  },
  fastify: {
    dependencies: { fastify: '5.12.8', '@fastify/helmet': '13.2.0' },
    imports: "import Fastify from 'fastify';\nimport helmet from '@fastify/helmet';",
    setup: `  const app = Fastify();
  await app.register(helmet);
  app.addHook('onSend', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });`,
  },
  hono: {
    dependencies: { hono: '4.13.23', '@hono/node-server': '2.1.11' },
    imports: "import { Hono } from 'hono';\nimport { secureHeaders } from 'hono/secure-headers';",
    setup: `  const app = new Hono();
  app.use('*', secureHeaders());
  app.use('*', async (context, next) => {
    await next();
    context.header('Cache-Control', 'no-store');
  });`,
  },
};

function template(file, values = {}) {
  const source = readFileSync(new URL('../templates/api/' + file + '.tpl', import.meta.url), 'utf8');
  return source.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error('Missing API template value ' + key);
    return values[key];
  });
}

function serverLifecycle(backend, bun) {
  if (bun) return {
    listen: '  const server = Bun.serve({ hostname: host, port, fetch: app.fetch });',
    port: 'server.port', close: 'server.stop()',
  };
  if (backend === 'fastify') return {
    listen: '  await app.listen({ host, port });',
    port: 'app.server.address().port', close: 'app.close()',
  };
  const listener = backend === 'hono' ? 'getRequestListener(app.fetch)' : 'app';
  return {
    listen: `  const server = createServer(${listener});
  server.listen({ host, port });
  await once(server, 'listening');`,
    port: 'server.address().port', close: 'server[Symbol.asyncDispose]()',
  };
}

function jsApplication(backend, routes, databasePath, privateRoutes, bun, tasks, session) {
  const { imports, setup } = nodeFrameworks[backend];
  const fastify = backend === 'fastify';
  const adapterImport = backend === 'hono' && !bun ? "\nimport { getRequestListener } from '@hono/node-server';" : '';
  const httpImports = fastify || bun ? '' : "import { once } from 'node:events';\nimport { createServer } from 'node:http';\n";
  const dbImport = databasePath ? "import { createDatabase } from './" + databasePath + "';\n" : '';
  const privateImport = privateRoutes ? "import { registerPrivateRoute } from './" + privateRoutes + "';\n" : '';
  const accountImport = session ? "import { registerAccountRoutes } from './auth/session.mjs';\n" : '';
  const taskImports = tasks ? "import { registerTasks } from './" + tasks.routes + "';\n" +
    "import { " + (databasePath ? 'createTasks' : 'createMemoryTasks as createTasks') + " } from './" + tasks.store + "';\n" : '';
  const options = [
    "  host = '127.0.0.1',", '  port = 3001,',
    ...(databasePath ? ['  databaseEnv = process.env,'] : []),
    ...(tasks ? ['  taskStore = createTasks(' + (databasePath ? 'databaseEnv' : '') + '),'] : []),
    ...(privateRoutes ? ['  authToken = process.env.APP_API_TOKEN,'] : []),
  ].join('\n');
  const dbSetup = databasePath ? '  const database = createDatabase(databaseEnv);\n' : '';
  const { listen, port, close } = serverLifecycle(backend, bun);
  const cleanup = [databasePath && 'database.close()', tasks && 'taskStore.close()', session && 'closeAccounts()'].filter(Boolean);
  const closeBody = cleanup.length
    ? `      try {
        await ${close};
      } finally {
        await ${cleanup.length === 1 ? cleanup[0] : 'Promise.all([' + cleanup.join(', ') + '])'};
      }`
    : '      await ' + close + ';';

  return `${httpImports}${imports}${adapterImport}
import { registerRoutes } from './${routes}';
${dbImport}${privateImport}${taskImports}${accountImport}
export async function startApi({
${options}
} = {}) {
${setup}
${dbSetup}${session ? '  const closeAccounts = registerAccountRoutes(app, databaseEnv);\n' : ''}  registerRoutes(app${databasePath ? ', database.isReady' : ''});
${tasks ? '  registerTasks(app, taskStore);\n' : ''}${privateRoutes ? '  registerPrivateRoute(app, authToken);\n' : ''}${listen}
  return {
    port: ${port},
    async close() {
${closeBody}
    },
  };
}
`;
}

function jsRoutes(backend, hasDatabase, bun) {
  const args = hasDatabase ? 'app, isReady' : 'app';
  const status = hasDatabase ? "    const available = await isReady();\n" : '';
  const body = hasDatabase ? "{ status: available ? 'ready' : 'unavailable' }" : "{ status: 'ready' }";
  const code = hasDatabase ? 'available ? 200 : 503' : '200';
  const runtime = bun ? ", runtime: process.versions.bun ? 'bun' : 'node'" : '';
  const health = "{ status: 'ok', framework: '" + backend + "'" + runtime + " }";
  const handlers = {
    express: `  app.get('/api/health', (_request, response) => response.json(${health}));
  app.get('/api/ready', async (_request, response) => {
${status}    response.status(${code}).json(${body});
  });`,
    fastify: `  app.get('/api/health', async () => (${health}));
  app.get('/api/ready', async (_request, reply) => {
${status}    return reply.code(${code}).send(${body});
  });`,
    hono: `  app.get('/api/health', (context) => context.json(${health}));
  app.get('/api/ready', async (context) => {
${status}    return context.json(${body}, ${code});
  });`,
  };
  return 'export function registerRoutes(' + args + ') {\n' + handlers[backend] + '\n}\n';
}

const bearerHandlers = {
  express: `  app.get('/api/private', (request, response) => {
    if (authorized(request.get('authorization'))) return response.json({ status: 'authorized' });
    response.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'unauthorized' });
  });`,
  fastify: `  app.get('/api/private', async (request, reply) => {
    if (authorized(request.headers.authorization)) return { status: 'authorized' };
    return reply.header('WWW-Authenticate', 'Bearer').code(401).send({ error: 'unauthorized' });
  });`,
  hono: `  app.get('/api/private', (context) => {
    if (authorized(context.req.header('authorization'))) return context.json({ status: 'authorized' });
    context.header('WWW-Authenticate', 'Bearer');
    return context.json({ error: 'unauthorized' }, 401);
  });`,
};

function nodeFiles({ name, backend, database, structure, auth, orm, pm, runtime, catalogVersion: revision }) {
  const bun = runtime === 'bun';
  const dependencies = { ...nodeFrameworks[backend].dependencies };
  if (bun) delete dependencies['@hono/node-server'];
  const layout = layouts[structure];
  const routes = layout.health + '.mjs';
  const privateRoutes = auth === 'bearer' ? layout.private + '.mjs' : '';
  const dbPath = database === 'none' ? '' : layout.data + '/database.mjs';
  if (database === 'postgres') dependencies.pg = '8.23.1';
  const manifest = {
    name: name + '-api',
    version: '0.1.0',
    private: true,
    type: 'module',
    engines: bun ? { bun: managers.bun.version } : { node: '>=24' },
    scripts: bun ? {
      dev: 'bun --watch src/server.mjs',
      build: 'bun build src/server.mjs --target=bun --packages=external --outfile=dist/server.mjs',
      start: 'bun dist/server.mjs',
      test: 'bun test',
    } : {
      dev: 'node --watch --env-file-if-exists=.env src/server.mjs',
      start: 'node --env-file-if-exists=.env src/server.mjs',
      build: `node --check src/server.mjs && node --input-type=module -e "await import('./src/app.mjs')"`,
      test: 'node --test',
    },
    dependencies,
  };
  const testOptions = {
    none: '',
    sqlite: ", databaseEnv: { SQLITE_PATH: ':memory:' }",
    postgres: ", databaseEnv: { DATABASE_URL: process.env.TEST_DATABASE_URL }",
  };
  const tasks = atLeast(revision, workbenchRevision) ? taskPaths(structure, database) : null;
  const files = {
    'package.json': JSON.stringify(manifest, null, 2) + '\n',
    'src/app.mjs': jsApplication(backend, routes, dbPath, privateRoutes, bun, tasks, auth === 'session'),
    'src/server.mjs': template('node/server.mjs'),
    ['src/' + routes]: jsRoutes(backend, Boolean(dbPath), bun),
    'tests/http.test.mjs': template('node/http.test.mjs', {
      TEST_OPTIONS: testOptions[database],
      EXPECTED: database === 'postgres' ? 'Boolean(process.env.TEST_DATABASE_URL)' : 'true',
      FRAMEWORK: backend,
      RUNTIME_ASSERTION: bun ? ", runtime: 'bun'" : '',
    }),
  };
  if (dbPath) {
    const family = bun && database === 'sqlite' ? 'bun' : 'node';
    files['src/' + dbPath] = template(family + '/' + database + '.mjs');
  }
  if (privateRoutes) {
    files['src/' + privateRoutes] = template('node/private.mjs', { HANDLER: bearerHandlers[backend] });
    files['tests/bearer.test.mjs'] = template('node/bearer.test.mjs');
  }
  if (orm === 'drizzle') {
    const schema = 'src/' + posix.join(posix.dirname(dbPath), 'schema.mjs');
    manifest.dependencies['drizzle-orm'] = '0.45.4';
    const dbCommand = bun ? 'bun scripts/db.mjs' : 'node --env-file-if-exists=.env scripts/db.mjs';
    manifest.scripts['db:init'] = dbCommand + ' init';
    manifest.scripts['db:example'] = dbCommand + ' example';
    files['package.json'] = JSON.stringify(manifest, null, 2) + '\n';
    files[schema] = template('node/drizzle-schema.mjs');
    files['scripts/db.mjs'] = template('node/drizzle-cli.mjs', { SCHEMA: '../' + schema });
    files['ORM.md'] = ormGuide({
      orm: 'Drizzle', database, schema,
      init: pm + ' run db:init', example: pm + ' run db:example',
      source: '[Drizzle PostgreSQL guide](https://orm.drizzle.team/docs/get-started-postgresql)',
    });
  }
  if (tasks) addTaskResource({ backend, database, bun, pm }, tasks, manifest, files);
  return files;
}

function ormGuide({ orm, database, schema, init, example, source }) {
  const connection = database === 'sqlite'
    ? 'SQLite uses `app.sqlite` by default. Set `SQLITE_PATH` to select another persistent file.'
    : 'Set `DATABASE_URL` to your PostgreSQL connection URL in the API environment or its private `.env` file. Initialization needs permission to create a table in the active schema.';
  return `# ${orm} example

Run these commands from the API directory after installing the project dependencies. ${connection}

\`\`\`sh
${init}
${example}
\`\`\`

The explicit initializer creates \`scaffold_kit_examples\` and inserts one row with the key \`welcome\`. Running it again preserves existing rows, including edits to that row. The example command reads the row through ${orm}. A fresh initialization returns this data.

\`\`\`json
{"id":"welcome","label":"Hello from your database"}
\`\`\`

The editable model lives in \`${schema}\`. API startup and readiness leave application tables alone. Introduce a reviewed migration for later schema changes. The initializer only handles first setup. ${source}
`;
}

function pythonFiles({ name, database, structure, auth, orm }) {
  const hasDatabase = database !== 'none';
  const layout = layouts[structure];
  const routes = 'app/' + layout.health;
  const privateRoutes = auth === 'bearer' ? 'app/' + layout.private : '';
  const usesEnv = hasDatabase || Boolean(privateRoutes);
  const databaseModule = 'app/' + layout.data + '/database';
  const packages = ['fastapi==0.165.0', 'uvicorn==0.55.0'];
  if (usesEnv) packages.push('python-dotenv==1.2.4');
  if (database === 'postgres') packages.push('psycopg[binary]==3.3.9');
  if (orm === 'sqlalchemy') packages.push('SQLAlchemy==2.1.9');

  const testContext = {
    none: '        with TestClient(app) as client:',
    sqlite: '        with patch.dict(os.environ, {"SQLITE_PATH": ":memory:"}), TestClient(app) as client:',
    postgres: `        url = os.environ.get("TEST_DATABASE_URL", "")
        with patch.dict(os.environ, {"DATABASE_URL": url}), TestClient(app) as client:`,
  };
  const testAssertion = database === 'postgres'
    ? `        self.assertEqual(response.status_code, 200 if url else 503)
        self.assertEqual(response.json(), {"status": "ready" if url else "unavailable"})`
    : `        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ready"})`;
  const files = {
    'pyproject.toml': `[project]
name = "${name}-api"
version = "0.1.0"
requires-python = ">=3.11"
dependencies = [
${packages.map((value) => '    "' + value + '",').join('\n')}
]

[dependency-groups]
dev = ["httpx2==2.16.2"]

[tool.uv]
package = false
`,
    'main.py': template('python/main.py', {
      NAME: name,
      ROUTES: routes.replaceAll('/', '.'),
      ENV_IMPORT: usesEnv ? 'from pathlib import Path\n\nfrom dotenv import load_dotenv\n' : '',
      LOAD_ENV: usesEnv ? '\nload_dotenv(Path(__file__).resolve().parent / ".env")\n' : '',
      PRIVATE_IMPORT: privateRoutes ? '\nfrom ' + privateRoutes.replaceAll('/', '.') + ' import router as private_router' : '',
      PRIVATE_REGISTER: privateRoutes ? '\napp.include_router(private_router)' : '',
    }),
    [routes + '.py']: template('python/health.py', {
      DB_IMPORT: hasDatabase ? '\nfrom ' + databaseModule.replaceAll('/', '.') + ' import database_ready\n' : '',
      READY_RESPONSE: (hasDatabase ? '    if not database_ready():\n        return JSONResponse({"status": "unavailable"}, status_code=503)\n' : '') +
        '    return JSONResponse({"status": "ready"})',
    }),
    'tests/test_health.py': template('python/test_health.py', {
      OS_IMPORT: hasDatabase ? 'import os\n' : '',
      PATCH_IMPORT: hasDatabase ? 'from unittest.mock import patch\n' : '',
      READINESS_TEST: testContext[database] + '\n            response = client.get("/api/ready")\n' + testAssertion,
    }),
  };
  if (hasDatabase) files[databaseModule + '.py'] = template('python/' + database + '.py');
  if (privateRoutes) {
    files[privateRoutes + '.py'] = template('python/private.py');
    files['tests/test_bearer.py'] = template('python/test_bearer.py');
  }
  if (orm === 'sqlalchemy') {
    const schemaModule = posix.join(posix.dirname(databaseModule), 'schema');
    const sqlite = database === 'sqlite';
    files[schemaModule + '.py'] = template('python/sqlalchemy-schema.py');
    files['app/db.py'] = template('python/sqlalchemy-cli.py', {
      SCHEMA: schemaModule.replaceAll('/', '.'),
      DIALECT: sqlite ? 'sqlite' : 'postgresql',
      ENGINE_IMPORT: sqlite ? 'Engine, URL' : 'Engine, make_url',
      OPEN_ENGINE: sqlite
        ? `    filename = os.environ.get("SQLITE_PATH") or "app.sqlite"
    if filename == ":memory:":
        raise ValueError("Select a persistent SQLite file")
    if command == "example":
        target = URL.create("sqlite", database=Path(filename).resolve().as_uri(), query={"mode": "ro", "uri": "true"})
    else:
        target = URL.create("sqlite", database=filename)
    return create_engine(target, connect_args={"timeout": 5, "isolation_level": None})`
        : `    url = os.environ.get("DATABASE_URL")
    if not url:
        raise ValueError("Set DATABASE_URL")
    target = make_url(url)
    if target.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise ValueError("Expected a PostgreSQL URL")
    return create_engine(target.set(drivername="postgresql+psycopg"), connect_args={"connect_timeout": 5})`,
      LOCK: sqlite
        ? '        connection.exec_driver_sql("BEGIN IMMEDIATE")'
        : '        connection.exec_driver_sql("SET LOCAL statement_timeout = 10000")\n        connection.exec_driver_sql("SELECT pg_advisory_xact_lock(196314506, 1)")',
    });
    files['ORM.md'] = ormGuide({
      orm: 'SQLAlchemy', database, schema: schemaModule + '.py',
      init: 'uv run python -m app.db init', example: 'uv run python -m app.db example',
      source: '[SQLAlchemy ORM guide](https://docs.sqlalchemy.org/en/21/orm/quickstart.html)',
    });
  }
  for (const path of Object.keys(files).filter((file) => file.startsWith('app/'))) {
    let dir = posix.dirname(path);
    while (dir !== '.') {
      files[dir + '/__init__.py'] = '';
      dir = posix.dirname(dir);
    }
  }
  return files;
}

export function apiFiles(plan) {
  if (plan.backend === 'none') return {};
  const files = plan.backend === 'fastapi' ? pythonFiles(plan) : nodeFiles(plan);
  if (plan.database === 'postgres') {
    files['.env.example'] = '# Server-only PostgreSQL connection string.\nDATABASE_URL=\n';
  } else if (plan.database === 'sqlite') {
    files['.env.example'] = '# Create the parent directory before choosing a custom file.\nSQLITE_PATH=app.sqlite\n';
  }
  if (plan.auth === 'bearer') {
    const dbEnv = files['.env.example'];
    files['.env.example'] = (dbEnv ? dbEnv + '\n' : '') +
      '# Set a private, high-entropy service token on the API server.\nAPP_API_TOKEN=\n';
  }
  return Object.fromEntries(Object.entries(files).map(([path, content]) => [
    posix.join(plan.apiDir, path), content,
  ]));
}

function taskPaths(structure, database) {
  const feature = structure === 'feature';
  const data = feature ? 'features/tasks' : 'data/tasks';
  return {
    routes: feature ? data + '/routes.mts' : 'routes/tasks.mts',
    model: data + '/model.mts',
    memory: data + '/memory.mts',
    store: data + '/' + (database === 'none' ? 'memory' : database) + '.mts',
  };
}

function relativeModule(from, to) {
  const path = posix.relative(posix.dirname(from), to);
  return path.startsWith('.') ? path : './' + path;
}

function addTaskResource({ backend, database, bun, pm }, paths, pkg, files) {
  const taskTemplate = (file, values) => template('node/tasks/' + file, values);
  pkg.dependencies.zod = '4.6.7';
  if (backend === 'hono') pkg.dependencies['@hono/zod-validator'] = '0.9.1';
  pkg.devDependencies = { ...pkg.devDependencies, typescript: '7.0.2', '@types/node': '24.19.4' };
  if (backend === 'express') pkg.devDependencies['@types/express'] = '5.0.6';
  if (database === 'postgres') pkg.devDependencies['@types/pg'] = '8.23.1';
  const bunSqlite = bun && database === 'sqlite';
  if (bunSqlite) pkg.devDependencies['@types/bun'] = '1.4.5';
  pkg.scripts.typecheck = 'tsc --noEmit';
  pkg.scripts.build = 'tsc --noEmit && ' + pkg.scripts.build;
  files['tsconfig.json'] = JSON.stringify({ compilerOptions: {
    target: 'ES2022', module: 'NodeNext', noEmit: true, strict: true, skipLibCheck: true,
    allowImportingTsExtensions: true, types: bunSqlite ? ['node', 'bun'] : ['node'],
  }, include: ['src/**/*.mts'] }, null, 2) + '\n';
  files['src/' + paths.model] = taskTemplate('model.mts');
  if (database !== 'sqlite') files['src/' + paths.memory] = taskTemplate('memory.mts');
  files['src/' + paths.routes] = taskTemplate(backend + '.mts', { MODEL: relativeModule(paths.routes, paths.model) });
  if (database === 'sqlite') {
    files['src/' + paths.store] = taskTemplate('sqlite.mts', {
      DRIVER: bun ? "import { Database } from 'bun:sqlite';" : "import { DatabaseSync as Database } from 'node:sqlite';",
      OPEN_DATABASE: bun ? "new Database(env.SQLITE_PATH || 'app.sqlite', { create: true })" : "new Database(env.SQLITE_PATH || 'app.sqlite')",
    });
  } else if (database === 'postgres') {
    files['src/' + paths.store] = taskTemplate('postgres.mts');
    files['scripts/init-tasks.mjs'] = taskTemplate('init-postgres.mjs');
    pkg.scripts['tasks:init'] = (bun ? 'bun' : 'node --env-file-if-exists=.env') + ' scripts/init-tasks.mjs';
  }
  files['package.json'] = JSON.stringify(pkg, null, 2) + '\n';
  // Run SQL-backed HTTP tests against an isolated database. PostgreSQL can use an
  // explicitly configured test instance; the default suite requires no service.
  files['tests/tasks.test.mjs'] = taskTemplate('tasks.test.mjs', {
    TEST_IMPORTS: database === 'postgres' ? "import { createMemoryTasks } from '../src/" + paths.memory + "';\n" : '',
    TEST_OPTIONS: database === 'postgres'
      ? ', ...(process.env.TEST_TASKS_DATABASE_URL ? { databaseEnv: { DATABASE_URL: process.env.TEST_TASKS_DATABASE_URL } } : { taskStore: createMemoryTasks() })'
      : database === 'sqlite' ? ", databaseEnv: { SQLITE_PATH: ':memory:' }" : '',
  });
  const storage = database === 'postgres'
    ? 'Set `DATABASE_URL` and run `' + pm + ' run tasks:init` once from the API directory. It creates the kit_tasks table. Set `TEST_TASKS_DATABASE_URL` to a separate, initialized database to exercise PostgreSQL in the HTTP tests.'
    : database === 'sqlite' ? 'The first task request creates the kit_tasks table in `SQLITE_PATH` (default `app.sqlite`). The HTTP tests use a separate in-memory database.'
      : 'Tasks live in memory for the lifetime of this server process.';
  files['API.md'] = [
    '# Task API', '', 'Start the API and send your first request.', '',
    ...(database === 'postgres' ? [storage, ''] : []),
    '~~~sh', "curl -i http://127.0.0.1:3001/api/tasks -H 'Content-Type: application/json' -d '{\"title\":\"Ship a release\"}'", '~~~', '',
    '| Method | Path | Response |', '| --- | --- | --- |',
    '| GET | /api/tasks | 200 · list tasks |', '| POST | /api/tasks | 201 · create a task |',
    '| GET | /api/tasks/:id | 200 · read a task |', '| PUT | /api/tasks/:id | 200 · replace a task |',
    '| DELETE | /api/tasks/:id | 204 · delete a task |', '',
    'POST and PUT accept a trimmed title of 1–120 characters and an optional boolean done (default false). Invalid task bodies return 422. Unknown IDs return 404. The example routes are public.', '',
    ...(database === 'postgres' ? [] : [storage, '']),
    'Edit the contract in `src/' + paths.model + '` and the handlers in `src/' + paths.routes + '`. ' +
      'From the API directory, run `' + pm + ' run typecheck` and `' + pm + ' run test`.', '',
  ].join('\n');
}

export function addHonoClient(plan, files) {
  if (!atLeast(plan.catalogVersion, workbenchRevision) || plan.backend !== 'hono' || !plan.hasWeb || plan.language !== 'typescript') return;
  const path = posix.join(plan.webDir, 'src/api/client.ts');
  const routes = posix.join(plan.apiDir, 'src', taskPaths(plan.structure, plan.database).routes);
  files[path] = template('node/tasks/client.ts', { ROUTES: relativeModule(path, routes) });
  const manifest = posix.join(plan.webDir, 'package.json');
  const pkg = JSON.parse(files[manifest]);
  pkg.dependencies = { ...pkg.dependencies, hono: nodeFrameworks.hono.dependencies.hono };
  files[manifest] = JSON.stringify(pkg, null, 2) + '\n';
  const config = posix.join(plan.webDir, 'tsconfig.json');
  const tsconfig = JSON.parse(files[config]);
  tsconfig.compilerOptions.allowImportingTsExtensions = true;
  files[config] = JSON.stringify(tsconfig, null, 2) + '\n';
  files[posix.join(plan.apiDir, 'API.md')] += [
    '', '## Call the API from the web app', '',
    'The generated Hono client infers request and response types from the route handlers. From the web src directory, use the client with your API origin.', '',
    '~~~ts', "import { createTasksClient } from './api/client';",
    'const tasks = createTasksClient(import.meta.env.VITE_API_ORIGIN || location.origin);',
    "const response = await tasks.$post({ json: { title: 'Ship the first release' } });",
    'if (response.status === 201) console.log((await response.json()).id);', '~~~', '',
  ].join('\n');
}
