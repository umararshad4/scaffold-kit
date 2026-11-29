import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL in the API environment.');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
await client.connect();
try {
  // Drizzle checks its migration history before applying each batch.
  // Serialize concurrent deploys for this starter on the same connection.
  await client.query('SELECT pg_advisory_lock(196314506, 1)');
  await migrate(drizzle({ client }), { migrationsFolder: './drizzle' });
  console.log('Migrations applied.');
} finally {
  await client.end();
}
