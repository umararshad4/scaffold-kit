import { Database } from 'bun:sqlite';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { examples } from '{{SCHEMA}}';

const command = process.argv[2];
const filename = process.env.SQLITE_PATH || 'app.sqlite';
if (!['init', 'example'].includes(command) || filename === ':memory:') {
  throw new Error('Use init or example with a persistent SQLITE_PATH.');
}

const client = new Database(filename, command === 'init' ? { create: true } : { readonly: true });
try {
  client.exec('PRAGMA busy_timeout = 5000');
  const db = drizzle({ client });
  if (command === 'init') {
    db.transaction(tx => {
      tx.run(sql`CREATE TABLE IF NOT EXISTS ${examples} (id text PRIMARY KEY NOT NULL, label text NOT NULL)`);
      tx.insert(examples).values({ id: 'welcome', label: 'Hello from your database' })
        .onConflictDoNothing({ target: examples.id }).run();
    }, { behavior: 'immediate' });
    console.log('Initialized scaffold_kit_examples.');
  } else {
    const row = db.select().from(examples).where(eq(examples.id, 'welcome')).get();
    if (!row) throw new Error('Run db:init to seed the example.');
    console.log(JSON.stringify(row));
  }
} finally {
  client.close();
}
