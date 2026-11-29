import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

const filename = process.env.SQLITE_PATH || 'app.sqlite';
if (filename === ':memory:') throw new Error('Set SQLITE_PATH to a persistent file.');
const client = new Database(filename, { create: true });
try {
  client.exec('PRAGMA busy_timeout = 5000');
  migrate(drizzle({ client }), { migrationsFolder: './drizzle' });
  console.log('Migrations applied.');
} finally {
  client.close();
}
