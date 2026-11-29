import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before initializing the task table.');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
await client.connect();
try {
  await client.query('CREATE TABLE IF NOT EXISTS kit_tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, done BOOLEAN NOT NULL)');
  console.log('Task table ready.');
} finally {
  await client.end();
}
