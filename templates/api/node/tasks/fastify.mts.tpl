import type { FastifyInstance } from 'fastify';
import { taskInput, type TaskStore } from '{{MODEL}}';

export function registerTasks(app: FastifyInstance, store: TaskStore) {
  type Item = { Params: { id: string } };
  app.get('/api/tasks', () => store.list());
  app.post('/api/tasks', async (req, reply) => {
    const body = taskInput.safeParse(req.body);
    if (!body.success) return reply.code(422).send({ error: 'Invalid task', issues: body.error.issues });
    return reply.code(201).send(await store.create(body.data));
  });
  app.get<Item>('/api/tasks/:id', async (req, reply) => {
    const task = await store.get(req.params.id);
    return task ?? reply.code(404).send({ error: 'Task not found' });
  });
  app.put<Item>('/api/tasks/:id', async (req, reply) => {
    const body = taskInput.safeParse(req.body);
    if (!body.success) return reply.code(422).send({ error: 'Invalid task', issues: body.error.issues });
    const task = await store.replace(req.params.id, body.data);
    return task ?? reply.code(404).send({ error: 'Task not found' });
  });
  app.delete<Item>('/api/tasks/:id', async (req, reply) => {
    return await store.remove(req.params.id)
      ? reply.code(204).send()
      : reply.code(404).send({ error: 'Task not found' });
  });
}
