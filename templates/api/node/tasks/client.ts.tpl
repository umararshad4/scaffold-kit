import { hc } from 'hono/client';
import type { TaskRoutes } from '{{ROUTES}}';

export function createTasksClient(origin: string | URL) {
  return hc<TaskRoutes>(new URL('/api', origin).href).tasks;
}
