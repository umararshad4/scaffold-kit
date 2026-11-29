import { randomUUID } from 'node:crypto';
import type { Task, TaskStore } from './model.mts';

export function createMemoryTasks(): TaskStore {
  const rows = new Map<string, Task>();
  return {
    list: () => [...rows.values()],
    get: id => rows.get(id),
    create({ title, done = false }) {
      const task = { id: randomUUID(), title, done };
      rows.set(task.id, task);
      return task;
    },
    replace(id, { title, done = false }) {
      if (!rows.has(id)) return;
      const task = { id, title, done };
      rows.set(id, task);
      return task;
    },
    remove: id => rows.delete(id),
    close: () => rows.clear(),
  };
}
