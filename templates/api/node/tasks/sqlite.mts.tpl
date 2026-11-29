import { randomUUID } from 'node:crypto';
{{DRIVER}}
import { z } from 'zod';
import type { TaskStore } from './model.mts';

const row = z.object({ id: z.string(), title: z.string(), done: z.number().transform(Boolean) });

export function createTasks(env = process.env): TaskStore {
  let db: Database | undefined;
  function connection() {
    if (!db) {
      const opened = {{OPEN_DATABASE}};
      try {
        opened.exec('CREATE TABLE IF NOT EXISTS kit_tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, done INTEGER NOT NULL)');
      } catch (error) {
        opened.close();
        throw error;
      }
      db = opened;
    }
    return db;
  }
  return {
    list: () => connection().prepare('SELECT * FROM kit_tasks ORDER BY rowid').all().map(item => row.parse(item)),
    get(id) {
      const found = connection().prepare('SELECT * FROM kit_tasks WHERE id = ?').get(id);
      return found ? row.parse(found) : undefined;
    },
    create({ title, done = false }) {
      const id = randomUUID();
      connection().prepare('INSERT INTO kit_tasks (id, title, done) VALUES (?, ?, ?)').run(id, title, Number(done));
      return { id, title, done };
    },
    replace(id, { title, done = false }) {
      const result = connection().prepare('UPDATE kit_tasks SET title = ?, done = ? WHERE id = ?').run(title, Number(done), id);
      return result.changes ? { id, title, done } : undefined;
    },
    remove: id => Boolean(connection().prepare('DELETE FROM kit_tasks WHERE id = ?').run(id).changes),
    close: () => db?.close(),
  };
}
