import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { examples } from '{{SCHEMA}}';

async function run(command, db) {
  if (command === 'init') {
    await db.transaction(async (tx) => {
      // Serialize initializers for this table, including other copies of this starter.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(196314506, 1)`);
      await tx.execute(sql`CREATE TABLE IF NOT EXISTS ${examples} (id text PRIMARY KEY, label text NOT NULL)`);
      await tx.insert(examples)
        .values({ id: 'welcome', label: 'Hello from your database' })
        .onConflictDoNothing({ target: examples.id });
    });
    console.log('Initialized scaffold_kit_examples.');
    return;
  }

  const [example] = await db.select().from(examples).where(eq(examples.id, 'welcome'));
  if (!example) throw new Error('MissingExample');
  console.log(JSON.stringify(example));
}

const command = process.argv[2];
if (!['init', 'example'].includes(command)) {
  console.error('Usage: node scripts/db.mjs init|example');
  process.exitCode = 1;
} else if (!process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL in the API environment first.');
  process.exitCode = 1;
} else {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    max: 1,
  });
  try {
    await run(command, drizzle({ client: pool }));
  } catch {
    console.error('Database command failed. Check the API database connection, table, and permissions. Run db:init before db:example.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
