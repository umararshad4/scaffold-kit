import pg from 'pg';

export function createDatabase(env = process.env) {
  let pool;

  async function isReady() {
    if (!env.DATABASE_URL) return false;
    try {
      if (!pool) {
        pool = new pg.Pool({
          connectionString: env.DATABASE_URL,
          connectionTimeoutMillis: 3_000,
          statement_timeout: 3_000,
          max: 5,
        });
        pool.on('error', () => console.error('Idle PostgreSQL connection lost.'));
      }
      const { rows } = await pool.query('SELECT 1 AS ready');
      return rows[0]?.ready === 1;
    } catch {
      return false;
    }
  }

  return { isReady, close: () => pool?.end() };
}
