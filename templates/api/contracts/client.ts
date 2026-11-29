import createClient from 'openapi-fetch';
import type { paths } from './schema';

export const api = createClient<paths>({ baseUrl: import.meta.env.VITE_API_ORIGIN || location.origin });
export function listTasks() { return api.GET('/api/tasks'); }
export function createTask(title: string) { return api.POST('/api/tasks', { body: { title, done: false } }); }
export function updateTask(id: string, title: string, done: boolean) {
  return api.PUT('/api/tasks/{task_id}', { params: { path: { task_id: id } }, body: { title, done } });
}
export function deleteTask(id: string) {
  return api.DELETE('/api/tasks/{task_id}', { params: { path: { task_id: id } } });
}
