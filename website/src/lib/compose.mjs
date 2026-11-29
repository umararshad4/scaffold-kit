import { choices, resolvePlan } from '../../../src/catalog.mjs';
import { recipeCommand } from '../../../src/recipe-command.mjs';
import pkg from '../../../package.json' with { type: 'json' };

export const starter = { name: 'atlas', frontend: 'react', backend: 'fastapi', pm: 'pnpm', database: 'sqlite' };
export const examples = {
  python: starter,
  hono: { name: 'atlas', frontend: 'react', backend: 'hono', runtime: 'bun', pm: 'bun', database: 'postgres', orm: 'drizzle' },
  web: { name: 'atlas', mode: 'frontend', frontend: 'svelte', sync: 'yjs' },
};
const keys = [...Object.keys(choices), 'ci', 'extras'];
export { changeSetting } from '../../../src/recipe-command.mjs';

export function queryFor(stack) {
  const query = new URLSearchParams({ name: stack.name, catalogVersion: stack.catalogVersion });
  for (const key of keys) {
    if (Array.isArray(stack[key])) { if (stack[key].length) query.set(key, stack[key].join(',')); }
    else if (stack[key] !== undefined) query.set(key, String(stack[key]));
  }
  return query;
}

export function readShared(search) {
  const entries = Object.entries(Object.fromEntries(new URLSearchParams(search))).filter(([key]) => key === 'name' || key === 'catalogVersion' || keys.includes(key));
  if (!entries.length) return resolvePlan(starter).stack;
  const input = Object.fromEntries(entries.map(([k, v]) => [k, k === 'ci' && ['true','false'].includes(v) ? v === 'true' : v]));
  return resolvePlan(input).stack;
}

export function runnerCommand(stack) {
  return recipeCommand(stack).replace(/^scaffold-kit create /, 'npx ' + pkg.name + '@' + pkg.version + ' ');
}
