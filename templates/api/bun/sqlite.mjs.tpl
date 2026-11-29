import { Database } from 'bun:sqlite';

export function createDatabase(env = process.env) {
  let connection;

  async function isReady() {
    try {
      connection ??= new Database(env.SQLITE_PATH || 'app.sqlite', { create: true });
      connection.query('SELECT name FROM sqlite_schema LIMIT 1').all();
      return true;
    } catch {
      connection?.close();
      connection = undefined;
      return false;
    }
  }

  return { isReady, close: () => connection?.close() };
}
