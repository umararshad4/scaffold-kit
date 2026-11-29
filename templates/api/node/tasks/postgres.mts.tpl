import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { Task, TaskStore } from './model.mts';

export function createTasks(env = process.env): TaskStore {
  let pool: pg.Pool | undefined;
  function connection() {
    if (!env.DATABASE_URL) throw new Error('Set DATABASE_URL before using the task resource.');
    if (!pool) {
      pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 5, connectionTimeoutMillis: 3000 });
      pool.on('error', () => console.error('Idle task database connection lost.'));
    }
    return pool;
  }
  return {
    async list() {
      return (await connection().query<Task>('SELECT id, title, done FROM kit_tasks ORDER BY id')).rows;
    },
    async get(id) {
      return (await connection().query<Task>('SELECT id, title, done FROM kit_tasks WHERE id = $1', [id])).rows[0];
    },
    async create({ title, done = false }) {
      const id = randomUUID();
      await connection().query('INSERT INTO kit_tasks (id, title, done) VALUES ($1, $2, $3)', [id, title, done]);
      return { id, title, done };
    },
    async replace(id, { title, done = false }) {
      return (await connection().query<Task>(
        'UPDATE kit_tasks SET title = $2, done = $3 WHERE id = $1 RETURNING id, title, done', [id, title, done],
      )).rows[0];
    },
    async remove(id) {
      return Boolean((await connection().query('DELETE FROM kit_tasks WHERE id = $1', [id])).rowCount);
    },
    close: async () => { await pool?.end(); },
  };
}
