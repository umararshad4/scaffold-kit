import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { atLeast, workbenchRevision } from './catalog.mjs';

const templates = new Map();
function template(filename) {
  if (!templates.has(filename)) templates.set(filename, readFileSync(new URL('../templates/api/migrations/' + filename, import.meta.url), 'utf8'));
  return templates.get(filename);
}

function drizzleFiles(plan, files, schemaDir) {
  const path = file => posix.join(plan.apiDir, file);
  const sqlite = plan.database === 'sqlite';
  const dialect = sqlite ? 'sqlite' : 'postgresql';
  const schema = 'src/' + schemaDir + '/schema.mjs';
  const pkg = JSON.parse(files[path('package.json')]);
  pkg.devDependencies = { ...pkg.devDependencies, 'drizzle-kit': '0.31.11' };
  pkg.scripts['db:generate'] = 'drizzle-kit generate';
  pkg.scripts['db:migrate'] = (plan.runtime === 'bun' ? 'bun' : 'node --env-file-if-exists=.env') + ' scripts/migrate.mjs';
  files[path('package.json')] = JSON.stringify(pkg, null, 2) + '\n';
  files[path('drizzle.config.ts')] = `import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: '${dialect}',
  schema: './${schema}',
  out: './drizzle',
});
`;
  for (const file of ['0000_initial.sql', 'meta/0000_snapshot.json', 'meta/_journal.json']) {
    files[path('drizzle/' + file)] = template(dialect + '/' + file);
  }
  files[path('scripts/migrate.mjs')] = template(dialect + '/migrate.mjs.tpl');
  if (sqlite) {
    files[path(schema)] = template('sqlite/schema.mjs.tpl');
    files[path('scripts/db.mjs')] = template('sqlite/db.mjs.tpl').replace('{{SCHEMA}}', '../' + schema);
    files[path('ORM.md')] = files[path('ORM.md')].replace('Drizzle PostgreSQL guide](https://orm.drizzle.team/docs/get-started-postgresql)', 'Drizzle Bun SQLite guide](https://orm.drizzle.team/docs/sqlite/connect-bun-sqlite)');
  }
  return `Edit \`${schema}\`, generate a migration, review the generated SQL and commit the entire \`drizzle/\` directory, including its metadata. Run the migration command in each API environment before starting the new application version.

\`\`\`sh
${plan.pm} run db:generate
${plan.pm} run db:migrate
\`\`\``;
}

function alembicFiles(plan, files, schemaDir) {
  const path = file => posix.join(plan.apiDir, file);
  files[path('pyproject.toml')] = files[path('pyproject.toml')].replace('dependencies = [\n', 'dependencies = [\n    "alembic==1.20.1",\n');
  files[path('alembic.ini')] = template('alembic/alembic.ini.tpl');
  files[path('migrations/env.py')] = template('alembic/env.py.tpl').replace('{{SCHEMA}}', 'app.' + schemaDir + '.schema');
  files[path('migrations/script.py.mako')] = template('alembic/script.py.mako.tpl');
  files[path('migrations/versions/0001_examples.py')] = template('alembic/0001_examples.py.tpl');
  return `Apply the migrations in your development database to create the example table and the task collection. The second revision adopts an existing matching task table when you add SQLAlchemy to a database-backed starter. After editing the SQLAlchemy model, generate a revision against that database, review its upgrade and downgrade functions, and commit it. Apply reviewed revisions in each API environment.

\`\`\`sh
uv run alembic upgrade head
uv run alembic revision --autogenerate -m "describe the change"
uv run alembic upgrade head
uv run alembic check
\`\`\`

Autogeneration ignores tables outside the application's model metadata. Write intentional table drops and renames explicitly.`;
}

export function addMigrations(plan, files) {
  if (!atLeast(plan.catalogVersion, workbenchRevision) || plan.orm === 'none') return;
  const schemaDir = plan.structure === 'layered' ? 'data' : 'infrastructure';
  const instructions = plan.orm === 'drizzle' ? drizzleFiles(plan, files, schemaDir) : alembicFiles(plan, files, schemaDir);
  const guide = posix.join(plan.apiDir, 'ORM.md');
  files[guide] += '\n## Schema migrations\n\n' + instructions + '\n\nThe baseline creates the example table on a fresh database. It also accepts the original starter table created by the example initializer. If the existing table has different columns or a different primary key, the baseline stops for manual reconciliation. Migrations leave example data alone. Run the initializer separately to seed the welcome row.\n';
}
