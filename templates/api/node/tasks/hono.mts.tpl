import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { taskInput, type TaskStore } from '{{MODEL}}';

export function taskRoutes(store: TaskStore) {
  const body = zValidator('json', taskInput, (result, c) => {
    if (!result.success) return c.json({ error: 'Invalid task', issues: result.error.issues }, 422);
  });
  return new Hono()
    .get('/tasks', async c => c.json(await store.list()))
    .post('/tasks', body, async c => c.json(await store.create(c.req.valid('json')), 201))
    .get('/tasks/:id', async c => {
      const task = await store.get(c.req.param('id'));
      return task ? c.json(task, 200) : c.json({ error: 'Task not found' }, 404);
    })
    .put('/tasks/:id', body, async c => {
      const task = await store.replace(c.req.param('id'), c.req.valid('json'));
      return task ? c.json(task, 200) : c.json({ error: 'Task not found' }, 404);
    })
    .delete('/tasks/:id', async c => {
      return await store.remove(c.req.param('id'))
        ? c.body(null, 204)
        : c.json({ error: 'Task not found' }, 404);
    });
}

export type TaskRoutes = ReturnType<typeof taskRoutes>;

export function registerTasks(app: Hono, store: TaskStore) {
  app.route('/api', taskRoutes(store));
}
