import { DatabaseSync } from 'node:sqlite';

export function createDatabase(env = process.env) {
  let connection;

  async function isReady() {
    try {
      connection ??= new DatabaseSync(env.SQLITE_PATH || 'app.sqlite');
      connection.prepare('SELECT name FROM sqlite_schema LIMIT 1').all();
      return true;
    } catch {
      connection?.close();
      connection = undefined;
      return false;
    }
  }

  return { isReady, close: () => connection?.close() };
}
