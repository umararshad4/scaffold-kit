import { z } from 'zod';

export const taskInput = z.strictObject({
  title: z.string().trim().min(1).max(120),
  done: z.boolean().optional(),
});

export type TaskInput = z.infer<typeof taskInput>;
export type Task = { id: string; title: string; done: boolean };

type Result<T> = T | Promise<T>;

export interface TaskStore {
  list(): Result<Task[]>;
  get(id: string): Result<Task | undefined>;
  create(input: TaskInput): Result<Task>;
  replace(id: string, input: TaskInput): Result<Task | undefined>;
  remove(id: string): Result<boolean>;
  close(): Result<void>;
}
