import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(process.env.SQLITE_PATH || 'app.sqlite');
try {
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE');
  db.exec('CREATE TABLE IF NOT EXISTS kit_auth_migrations (version INTEGER PRIMARY KEY)');
  if (!db.prepare('SELECT 1 FROM kit_auth_migrations WHERE version = 1').get()) {
    db.exec(readFileSync(new URL('../migrations/auth/0001_accounts.sql', import.meta.url), 'utf8'));
    db.prepare('INSERT INTO kit_auth_migrations(version) VALUES (?)').run(1);
  }
  db.exec('COMMIT');
  console.log('Account schema ready.');
} catch (error) {
  if (db.isTransaction) db.exec('ROLLBACK');
  throw error;
} finally {
  db.close();
}
