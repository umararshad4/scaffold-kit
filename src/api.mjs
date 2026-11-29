import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { managers } from './catalog.mjs';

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

function jsApplication(backend, routes, databasePath, privateRoutes, bun) {
  const { imports, setup } = nodeFrameworks[backend];
  const fastify = backend === 'fastify';
  const adapterImport = backend === 'hono' && !bun ? "\nimport { getRequestListener } from '@hono/node-server';" : '';
  const httpImports = fastify || bun ? '' : "import { once } from 'node:events';\nimport { createServer } from 'node:http';\n";
  const dbImport = databasePath ? "import { createDatabase } from './" + databasePath + "';\n" : '';
  const privateImport = privateRoutes ? "import { registerPrivateRoute } from './" + privateRoutes + "';\n" : '';
  const options = [
    "  host = '127.0.0.1',", '  port = 3001,',
    ...(databasePath ? ['  databaseEnv = process.env,'] : []),
    ...(privateRoutes ? ['  authToken = process.env.APP_API_TOKEN,'] : []),
  ].join('\n');
  const dbSetup = databasePath ? '  const database = createDatabase(databaseEnv);\n' : '';
  const { listen, port, close } = serverLifecycle(backend, bun);
  const closeBody = databasePath
    ? `      try {
        await ${close};
      } finally {
        await database.close();
      }`
    : '      await ' + close + ';';

  return `${httpImports}${imports}${adapterImport}
import { registerRoutes } from './${routes}';
${dbImport}${privateImport}
export async function startApi({
${options}
} = {}) {
${setup}
${dbSetup}  registerRoutes(app${databasePath ? ', database.isReady' : ''});
${privateRoutes ? '  registerPrivateRoute(app, authToken);\n' : ''}${listen}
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

function nodeFiles({ name, backend, database, structure, auth, orm, pm, runtime }) {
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
  const files = {
    'package.json': JSON.stringify(manifest, null, 2) + '\n',
    'src/app.mjs': jsApplication(backend, routes, dbPath, privateRoutes, bun),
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
