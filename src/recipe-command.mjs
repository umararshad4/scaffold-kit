import { catalogVersion, choices, resolvePlan } from './catalog.mjs';

// POSIX shell escaping is only needed for a caller-supplied destination.
export function shellWord(value) {
  return /^[a-z0-9_./:-]+$/i.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
}

export function recipeCommand(stack, { destination = stack.name, action = 'create', install = false } = {}) {
  const keys = [...Object.keys(choices), 'ci', 'extras'];
  const same = (a, b) => Array.isArray(a) ? Array.isArray(b) && a.join() === b.join() : a === b;
  const settings = Object.fromEntries(keys.filter(key => stack[key] !== undefined).map(key => [key, stack[key]]));
  // Keep only flags needed to reproduce the resolved stack, including implied defaults and prerequisites.
  for (const key of keys) {
    if (!(key in settings)) continue;
    const candidate = { ...settings };
    delete candidate[key];
    try {
      const replay = resolvePlan({ ...candidate, catalogVersion: stack.catalogVersion }).stack;
      if (keys.every(field => same(stack[field], replay[field]))) delete settings[key];
    } catch { /* The flag is a prerequisite for another selection. */ }
  }
  const dir = destination.startsWith('-') ? './' + destination : destination;
  const args = ['scaffold-kit', action, shellWord(dir)];
  if (stack.catalogVersion !== catalogVersion) args.push('--catalog-version', stack.catalogVersion);
  if (dir.replaceAll('\\', '/').split('/').filter(Boolean).at(-1) !== stack.name) args.push('--name', stack.name);
  for (const [key, value] of Object.entries(settings)) {
    if (Array.isArray(value)) { if (value.length) args.push('--' + key, value.join(',')); }
    else if (typeof value === 'boolean') args.push(value ? '--' + key : '--no-' + key);
    else args.push('--' + key, value);
  }
  if (install && action === 'create') args.push('--install');
  if (args.length === 3 && action === 'create') args.push('--yes');
  return args.join(' ');
}

// Resolve prerequisites first and keep all downstream choices that still fit the new recipe.
export function changeSetting(stack, field, value) {
  const order = ['mode', 'frontend', 'backend', 'pm', 'runtime', 'ui', 'router', 'language',
    'architecture', 'structure', 'database', 'orm', 'style', 'sync', 'auth', 'deploy', 'ci', 'release', ...Object.keys(choices), 'extras'];
  const input = { name: stack.name, catalogVersion: stack.catalogVersion };
  for (const key of new Set(order)) {
    const desired = key === field ? value : stack[key];
    if (desired === undefined) continue;
    try {
      resolvePlan({ ...input, [key]: desired });
      input[key] = desired;
    } catch (error) {
      if (key === field) throw error;
      // After an upstream change, keep each extra the new recipe still accepts.
      if (key === 'extras') input.extras = desired.filter(id => { try { resolvePlan({ ...input, extras: [id] }); return true; } catch { return false; } });
    }
  }
  return resolvePlan(input).stack;
}
