import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { atLeast, workbenchRevision } from './catalog.mjs';

const templates = new Map();
function template(file) {
  if (!templates.has(file)) templates.set(file, readFileSync(new URL('../templates/api/contracts/' + file, import.meta.url), 'utf8'));
  return templates.get(file);
}

function taskTests(p) {
  const pg = p.database === 'postgres';
  const orm = p.orm === 'sqlalchemy';
  const imports = [
    ...(p.database !== 'none' ? ['import os'] : []),
    'import unittest', 'from contextlib import contextmanager',
    ...(p.database === 'sqlite' ? ['from pathlib import Path', 'from tempfile import TemporaryDirectory'] : []),
    ...(p.database !== 'none' ? ['from unittest.mock import patch'] : []),
    ...(pg ? ['from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit', 'from uuid import uuid4'] : []),
    '', ...(pg ? ['import psycopg'] : []),
    ...(orm ? ['from alembic import command', 'from alembic.config import Config'] : []),
    'from fastapi.testclient import TestClient', ...(pg ? ['from psycopg import sql'] : []),
    '', ...(pg && !orm ? ['from app.task_store import initialize'] : []), 'from main import app',
  ].join('\n');
  let fixture = '    yield';
  if (p.database !== 'none') {
    const init = orm ? 'command.upgrade(Config("alembic.ini"), "head")' : 'initialize()';
    if (pg) {
      fixture = `    url = os.environ["TEST_DATABASE_URL"]
    schema = "kit_test_" + uuid4().hex
    parts = urlsplit(url)
    params = [(key, value) for key, value in parse_qsl(parts.query) if key != "options"]
    params.append(("options", "-csearch_path=" + schema))
    test_url = urlunsplit(parts._replace(query=urlencode(params)))
    with psycopg.connect(url, autocommit=True) as db:
        db.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            with psycopg.connect(test_url) as check:
                if check.execute("SELECT current_schema()").fetchone() != (schema,):
                    raise RuntimeError("Could not isolate the PostgreSQL test schema")
            with patch.dict(os.environ, {"DATABASE_URL": test_url}):
                ${init}
                yield
        finally:
            db.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))`;
    } else {
      fixture = `    with TemporaryDirectory() as tmp, patch.dict(os.environ, {"SQLITE_PATH": str(Path(tmp) / "test.sqlite")}):
${orm ? '        ' + init + '\n' : ''}        yield`;
    }
  }
  return template('test_tasks.py').replace('{{TEST_IMPORTS}}', imports)
    .replace('{{DATABASE_FIXTURE}}', fixture)
    .replace('{{PG_SKIP}}', pg ? '    @unittest.skipUnless(os.environ.get("TEST_DATABASE_URL"), "Set TEST_DATABASE_URL to exercise PostgreSQL")\n' : '');
}

function storeFor(p, files, api) {
  if (p.orm === 'sqlalchemy') {
    const schema = p.structure === 'feature' ? 'app/infrastructure/schema' : 'app/data/schema';
    const model = api(schema + '.py');
    files[model] = files[model].replace('from sqlalchemy import Text', 'from sqlalchemy import Boolean, Integer, Text') + `

class TaskRecord(Base):
    __tablename__ = "kit_tasks"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    done: Mapped[bool] = mapped_column(Boolean().with_variant(Integer, "sqlite"), nullable=False)
`;
    files[api('migrations/versions/0002_tasks.py')] = template('0002_tasks.py.tpl');
    return template('sqlalchemy.py.tpl').replace('{{SCHEMA}}', schema.replaceAll('/', '.'));
  }
  // Catalog 2026-11-30.1 annotates the store so mypy accepts the generated API.
  if (p.database === 'none') return atLeast(p.catalogVersion, '2026-11-30.1')
    ? template('memory.py.tpl').replace('rows = {}', 'rows: dict[str, dict[str, object]] = {}') : template('memory.py.tpl');
  return template(p.database + '.py.tpl') + template('queries.py.tpl').replaceAll('{{P}}', p.database === 'sqlite' ? '?' : '%s');
}

function apiGuide(p, typed) {
  const backend = {
    none: 'Tasks live in this process. Restarting the service clears the example data.',
    sqlite: 'Tasks persist in the SQLite file selected by `SQLITE_PATH` (default `app.sqlite`).',
    postgres: 'Set `DATABASE_URL` in the API’s private `.env` file or environment to use PostgreSQL.',
  }[p.database];
  const setup = p.orm === 'sqlalchemy' ? 'Run `uv run alembic upgrade head` before starting the API. The task model and migrations use SQLAlchemy. See [ORM.md](./ORM.md) for changing the schema.' :
    p.database === 'postgres' ? 'Run `uv run python -m app.task_store` once to create the task table. Repeating it preserves existing tasks.' :
    p.database === 'sqlite' ? 'The first task request creates the table.' : '';
  return `# Task API

From the API directory, run \`uv sync\`. ${backend} ${setup}

Start the server with \`uv run uvicorn main:app --port 3001 --reload\` and open [the interactive reference](http://127.0.0.1:3001/docs). The sample task collection is shared and publicly writable.${p.auth === 'bearer' ? ' The separate \`/api/private\` route demonstrates bearer authentication.' : ''}

| Method | Path | Result |
| --- | --- | --- |
| GET | \`/api/tasks\` | List tasks |
| POST | \`/api/tasks\` | Create a task, returning its ID |
| PUT | \`/api/tasks/{id}\` | Replace its title and completion status |
| DELETE | \`/api/tasks/{id}\` | Delete a task |

\`\`\`sh
curl -X POST http://127.0.0.1:3001/api/tasks -H 'Content-Type: application/json' -d '{"title":"Ship the first feature"}'
curl http://127.0.0.1:3001/api/tasks
\`\`\`

Task titles accept 1–120 characters after trimming. Mutations on missing tasks return 404. Invalid IDs and invalid request bodies return 422.

Run \`uv run python -m unittest discover -s tests\` to exercise the HTTP lifecycle.${p.database === 'postgres' ? ' Set TEST_DATABASE_URL to a disposable PostgreSQL database to enable the persistence test. The test creates and removes a unique schema. Its user needs permission to create schemas.' : ''}

Export the running application's route contract without launching a server with \`uv run python -m app.export_openapi > openapi.json\`.${typed ? `

## TypeScript client

Import \`listTasks\`, \`createTask\`, \`updateTask\`, or \`deleteTask\` from the web app’s \`src/api/client.ts\`. The client uses the current origin, or \`VITE_API_ORIGIN\` when configured. For cross-origin browser requests, configure CORS on the API for your web origin. After changing routes or models, run \`${p.pm} run api:types\` from the web directory, review the new declarations, and commit them with the server changes. Run the web package’s \`api:check\` script to check for drift without updating files.` : ''}
`;
}

export function addPythonContract(p, files) {
  if (!atLeast(p.catalogVersion, workbenchRevision) || !p.python) return;
  const api = file => posix.join(p.apiDir, file);
  const typed = p.hasWeb && p.language === 'typescript';
  files[api('app/tasks.py')] = template('tasks.py');
  files[api('app/task_store.py')] = storeFor(p, files, api);
  files[api('app/export_openapi.py')] = template('export.py');
  files[api('main.py')] = files[api('main.py')].replace(/(?:^from app\.[^\n]+ import router[^\n]*\n)+/m, routes => routes + 'from app.tasks import router as tasks_router\n') + '\napp.include_router(tasks_router)\n';
  if (p.orm === 'sqlalchemy') {
    const main = api('main.py');
    const db = api('app/db.py');
    files[db] = files[db].replace('from sqlalchemy.engine import Engine, URL', 'from sqlalchemy.engine import URL, Engine');
    files[main] = 'from contextlib import asynccontextmanager\n' + files[main]
      .replace('from app.tasks import', 'from app.task_store import close_connections\nfrom app.tasks import')
      .replace('app = FastAPI(title=', '@asynccontextmanager\nasync def lifespan(app: FastAPI):\n    try:\n        yield\n    finally:\n        close_connections()\n\n\napp = FastAPI(lifespan=lifespan, title=');
  }
  files[api('tests/test_tasks.py')] = taskTests(p);
  files[api('API.md')] = apiGuide(p, typed);
  if (!typed) return;
  const web = file => posix.join(p.webDir, file);
  const pkg = JSON.parse(files[web('package.json')]);
  pkg.dependencies['openapi-fetch'] = '0.17.0';
  pkg.devDependencies.typescript = '5.9.3'; // openapi-typescript 7's supported compiler range.
  pkg.devDependencies['openapi-typescript'] = '7.13.0';
  pkg.scripts['api:types'] = 'node scripts/generate-api.mjs';
  pkg.scripts['api:check'] = 'node scripts/generate-api.mjs --check';
  files[web('package.json')] = JSON.stringify(pkg, null, 2) + '\n';
  files[web('src/api/client.ts')] = template('client.ts');
  files[web('src/api/schema.d.ts')] = template(p.auth === 'bearer' ? 'schema-bearer.d.ts' : 'schema.d.ts');
  files[web('scripts/generate-api.mjs')] = template('generate.mjs');
}
