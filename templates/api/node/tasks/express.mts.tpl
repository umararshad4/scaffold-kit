import express, { type Express } from 'express';
import { taskInput, type TaskStore } from '{{MODEL}}';

export function registerTasks(app: Express, store: TaskStore) {
  const tasks = express.Router();
  tasks.use(express.json({ limit: '64kb' }));
  tasks.get('/', async (_req, res) => res.json(await store.list()));
  tasks.post('/', async (req, res) => {
    const body = taskInput.safeParse(req.body);
    if (!body.success) return res.status(422).json({ error: 'Invalid task', issues: body.error.issues });
    return res.status(201).json(await store.create(body.data));
  });
  tasks.get('/:id', async (req, res) => {
    const task = await store.get(req.params.id);
    return task ? res.json(task) : res.status(404).json({ error: 'Task not found' });
  });
  tasks.put('/:id', async (req, res) => {
    const body = taskInput.safeParse(req.body);
    if (!body.success) return res.status(422).json({ error: 'Invalid task', issues: body.error.issues });
    const task = await store.replace(req.params.id, body.data);
    return task ? res.json(task) : res.status(404).json({ error: 'Task not found' });
  });
  tasks.delete('/:id', async (req, res) => {
    return await store.remove(req.params.id)
      ? res.sendStatus(204)
      : res.status(404).json({ error: 'Task not found' });
  });
  app.use('/api/tasks', tasks);
}
