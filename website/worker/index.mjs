import { createHash } from 'node:crypto';
import { choices, resolvePlan } from '../../src/catalog.mjs';
import { render } from '../../src/project.mjs';

// Only bounded recipe inputs reach the renderer. Nothing executes, reads project directories or writes a project.
export function previewRecipe(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const url = new URL(request.url);
  if (url.search.length > 2048) return new Response(null, { status: 414 });
  const recipe = Object.create(null);
  let plan;
  try {
    for (const [key, value] of url.searchParams) {
      if (Object.hasOwn(recipe, key) || !(Object.hasOwn(choices, key) || key === 'ci' || key === 'name' || key === 'catalogVersion'))
        throw Error('Unknown or repeated recipe setting.');
      recipe[key] = key === 'ci' && ['true', 'false'].includes(value) ? value === 'true' : value;
    }
    plan = resolvePlan(recipe);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  const files = Object.entries(render(plan)).sort(([a], [b]) => a.localeCompare(b, 'en')).map(([path, body]) =>
    ({ path, hash: createHash('sha256').update(body).digest('hex') }));
  return Response.json({ stack: plan.stack, files }, { headers: { 'Cache-Control': 'no-cache' } });
}

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === '/api/plan') return previewRecipe(request);
    return env.ASSETS.fetch(request);
  },
};
