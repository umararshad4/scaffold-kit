// Every revision a recipe may record, oldest first. Newer revisions only add choices.
export const catalogRevisions = ['2026-11-29.1', '2026-11-29.2', '2026-11-29.3', '2026-11-29.4', '2026-11-30.1'];
export const previousCatalogVersion = catalogRevisions[0];
export const catalogVersion = catalogRevisions.at(-1);
// The revision that introduced the workspace home, typed tasks API and tooling options.
export const workbenchRevision = '2026-11-29.4';
export function atLeast(revision, minimum) {
  return revision !== undefined && catalogRevisions.indexOf(revision) >= catalogRevisions.indexOf(minimum);
}
export const nodeRange = '^24.15.0 || >=26.0.0';

export const managers = {
  npm: { version: '12.2.3', lock: 'package-lock.json', frozen: ['ci'] },
  pnpm: { version: '12.23.0', lock: 'pnpm-lock.yaml', frozen: ['install', '--frozen-lockfile'] },
  yarn: { version: '4.19.0', lock: 'yarn.lock', frozen: ['install', '--immutable'] },
  bun: { version: '1.4.5', lock: 'bun.lock', frozen: ['install', '--frozen-lockfile'] },
};

export const choices = {
  mode: ['frontend', 'backend', 'fullstack'],
  frontend: ['react', 'vue', 'svelte', 'preact', 'solid', 'vanilla', 'none'],
  backend: ['fastify', 'express', 'hono', 'fastapi', 'none'],
  pm: Object.keys(managers),
  language: ['javascript', 'typescript'],
  router: ['none', 'react-router', 'tanstack-router'],
  ui: ['none', 'base-ui', 'radix', 'shadcn-base', 'shadcn-radix'],
  runtime: ['node', 'bun'],
  release: ['none', 'tags', 'release-please', 'changesets'],
  architecture: ['single', 'workspace', 'microfrontend'],
  structure: ['feature', 'layered'],
  lint: ['none', 'biome', 'eslint', 'oxlint', 'ruff'],
  testing: ['none', 'vitest'],
  style: ['css', 'tailwind', 'none'],
  database: ['none', 'sqlite', 'postgres'],
  orm: ['none', 'drizzle', 'sqlalchemy'],
  sync: ['none', 'yjs'],
  auth: ['none', 'bearer', 'session'],
  deploy: ['none', 'docker', 'netlify', 'render', 'vercel', 'cloudflare', 'fly', 'railway'],
  query: ['none', 'tanstack-query'],
  payments: ['none', 'stripe', 'polar'],
  hooks: ['none', 'husky', 'lefthook', 'pre-commit'],
  license: ['none', 'mit', 'apache-2.0', 'isc'],
  updates: ['none', 'renovate', 'dependabot'],
};
// Independent project essentials. A recipe records any subset as a sorted list.
export const extraIds = ['turborepo', 'editorconfig', 'vscode', 'nvmrc', 'devcontainer', 'commitlint', 'coverage', 'mypy',
  'community', 'codeowners', 'codeql', 'gitleaks'];
function extraProblem(id, p) {
  if (id === 'turborepo' && (p.architecture === 'single' || p.python || !p.hasJs)) return 'Turborepo orchestrates JavaScript workspaces. Choose a workspace without a Python API.';
  if (id === 'nvmrc' && !p.hasJs) return 'Node version files need a JavaScript project.';
  if (id === 'commitlint' && !['husky', 'lefthook'].includes(p.hooks)) return 'commitlint runs from a commit-msg hook. Choose --hooks husky or lefthook.';
  if (id === 'coverage' && p.testing !== 'vitest') return 'Coverage reports need --testing vitest.';
  if (id === 'mypy' && !p.python) return 'mypy checks a FastAPI project.';
}
export const extraLabels = { turborepo: 'Turborepo', editorconfig: 'EditorConfig', vscode: 'VS Code settings', nvmrc: 'Node version files',
  devcontainer: 'Dev container', commitlint: 'commitlint', coverage: 'Test coverage', mypy: 'mypy', community: 'Community files',
  codeowners: 'CODEOWNERS', codeql: 'CodeQL scanning', gitleaks: 'gitleaks secret scan' };
export function readExtras(value) {
  if (value === undefined) return [];
  const list = typeof value === 'string' ? value.split(',').map(item => item.trim()).filter(Boolean) : value;
  if (!Array.isArray(list) || list.some(item => typeof item !== 'string')) throw Error('extras must be a list of names.');
  for (const item of list) if (!extraIds.includes(item)) throw Error(`Unknown extra '${item}'. Choose ${extraIds.join(', ')}.`);
  if (new Set(list).size !== list.length) throw Error('List each extra once.');
  return extraIds.filter(id => list.includes(id));
}
// Choices added by a revision. Older recipes reject them and omit them from stackkit.json.
const introduced = { query: '2026-11-30.1', payments: '2026-11-30.1', hooks: '2026-11-30.1', license: '2026-11-30.1', updates: '2026-11-30.1', extras: '2026-11-30.1' };
const introducedValues = { lint: { eslint: '2026-11-30.1', oxlint: '2026-11-30.1' }, deploy: { vercel: '2026-11-30.1', cloudflare: '2026-11-30.1', fly: '2026-11-30.1', railway: '2026-11-30.1' } };
export const queryFrontends = ['react', 'vue', 'svelte', 'preact'];
const staticHosts = ['netlify', 'vercel', 'cloudflare'];
const apiHosts = ['render', 'fly', 'railway'];

export const presets = {
  web: { mode: 'frontend', frontend: 'react' },
  api: { mode: 'backend', backend: 'fastify' },
  fullstack: { mode: 'fullstack', frontend: 'react', backend: 'fastify' },
  'python-web': { mode: 'fullstack', frontend: 'vue', backend: 'fastapi', database: 'sqlite' },
  'local-first': { mode: 'frontend', frontend: 'svelte', sync: 'yjs' },
  microfrontends: { mode: 'frontend', frontend: 'react', architecture: 'microfrontend' },
};

export function readRecipe(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('A recipe must be a JSON object.');
  const allowed = ['name', 'schemaVersion', 'catalogVersion', 'ci', 'extras', ...Object.keys(choices)];
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) throw Error(`Unknown recipe field: ${key}.`);
  }
  if (input.schemaVersion !== undefined && input.schemaVersion !== 1)
    throw Error('Unsupported recipe schema. This release reads schemaVersion 1.');
  if (input.catalogVersion !== undefined && !catalogRevisions.includes(input.catalogVersion))
    throw Error(`Catalog mismatch. This release ships ${catalogVersion}; use the toolkit version recorded with your recipe.`);
  return input;
}

export function validateName(name) {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,62}$/.test(name) || name.endsWith('-')
      || /^(con|prn|aux|nul|com[1-9]|lpt[1-9]|node_modules)$/i.test(name))
    throw Error('Use a project name of 1–63 lowercase letters, digits or hyphens, starting with a letter and ending with a letter or digit. Avoid reserved device names.');
  return name;
}

export function resolvePlan(input = {}) {
  readRecipe(input);
  const name = validateName(input.name ?? 'my-app');
  for (const [key, values] of Object.entries(choices)) {
    if (Object.hasOwn(input, key) && !values.includes(input[key]))
      throw Error(`Unsupported ${key} '${input[key]}'. Choose ${values.join(', ')}.`);
  }
  if (input.ci !== undefined && typeof input.ci !== 'boolean') throw Error('ci must be true or false.');
  const mode = input.mode ?? (input.frontend === 'none' ? 'backend' : input.backend === 'none' ? 'frontend' : 'fullstack');
  const hasWeb = mode !== 'backend';
  const hasApi = mode !== 'frontend';
  const frontend = input.frontend ?? (hasWeb ? 'react' : 'none');
  const backend = input.backend ?? (hasApi ? 'fastify' : 'none');
  if (hasWeb !== (frontend !== 'none')) throw Error(`Mode ${mode} ${hasWeb ? 'requires a web frontend' : 'requires --frontend none'}.`);
  if (hasApi !== (backend !== 'none')) throw Error(`Mode ${mode} ${hasApi ? 'requires an API backend' : 'requires --backend none'}.`);
  const architecture = input.architecture ?? (mode === 'fullstack' ? 'workspace' : 'single');
  const structure = input.structure ?? 'feature';
  const revision = input.catalogVersion ?? catalogVersion;
  const react = frontend === 'react';
  const jsApi = hasApi && backend !== 'fastapi';
  const reactOptions = ['language', 'router', 'ui'];
  const modern = atLeast(revision, workbenchRevision);
  const profiles = atLeast(revision, '2026-11-29.3');
  const current = atLeast(revision, '2026-11-30.1');
  for (const [key, since] of Object.entries(introduced))
    if (Object.hasOwn(input, key) && !atLeast(revision, since)) throw Error(`Upgrade the catalog to ${since} before selecting ${key}.`);
  for (const [key, values] of Object.entries(introducedValues))
    if (values[input[key]] && !atLeast(revision, values[input[key]])) throw Error(`Upgrade the catalog to ${values[input[key]]} before selecting ${key} ${input[key]}.`);
  if (!modern && (input.lint || input.testing)) throw Error('Upgrade the catalog before selecting tooling.');
  if (!profiles && [...reactOptions, 'runtime', 'release'].some(key => Object.hasOwn(input, key)))
    throw Error('Upgrade the catalog before selecting these options.');
  if (!react && (modern && hasWeb && frontend !== 'vanilla' ? ['router', 'ui'] : reactOptions).some(key => Object.hasOwn(input, key))) throw Error('Language, router and component options require React.');
  if (!jsApi && input.runtime) throw Error('Select a JavaScript API before selecting its runtime.');
  const runtime = input.runtime ?? 'node';
  if (runtime === 'bun' && backend !== 'hono') throw Error('The Bun runtime profile requires Hono.');
  const router = input.router ?? 'none';
  const ui = input.ui ?? 'none';
  const needsTypes = router !== 'none' || ui !== 'none';
  const language = input.language ?? (needsTypes || modern ? 'typescript' : 'javascript');
  if (needsTypes && language !== 'typescript') throw Error('Router and UI profiles require TypeScript.');
  const needsTailwind = ui.startsWith('shadcn-');
  const style = input.style ?? (needsTailwind ? 'tailwind' : hasWeb ? 'css' : 'none');
  if (needsTailwind && style !== 'tailwind') throw Error('shadcn/ui profiles require Tailwind.');
  const database = input.database ?? 'none';
  const orm = input.orm ?? 'none';
  const sync = input.sync ?? 'none';
  const auth = input.auth ?? 'none';
  if (auth === 'session' && (!modern || backend !== 'hono' || runtime !== 'node' || database !== 'sqlite'))
    throw Error('Session authentication requires the current catalog, Hono on Node.js, and --database sqlite.');
  const deploy = input.deploy ?? 'none';
  const ci = input.ci ?? false;
  const hasJs = hasWeb || backend !== 'fastapi';
  if (mode === 'fullstack' && architecture === 'single') throw Error('Full-stack projects have independently runnable apps. Choose workspace or microfrontend.');
  if (!hasWeb && architecture === 'microfrontend') throw Error('A microfrontend needs a web host. Choose workspace or single for a backend.');
  const release = input.release ?? 'none';
  if (release === 'changesets' && !hasJs) throw Error('Changesets needs a JavaScript package. Choose tags or release-please for Python.');
  if (!hasJs && architecture !== 'single') throw Error('A standalone Python API uses a single uv project. Choose single, or add a web frontend for a mixed workspace.');
  if (!hasJs && input.pm) throw Error('Standalone FastAPI uses uv. Omit --pm, or add a JavaScript frontend.');
  if (!hasWeb && (style !== 'none' || sync !== 'none')) throw Error('Styling and browser sync need a frontend.');
  if (hasWeb && style === 'none') throw Error('Choose css or tailwind for a web app.');
  if (!hasApi && (database !== 'none' || auth !== 'none')) throw Error('Server databases and bearer authentication need an API. Choose backend or fullstack.');
  const drizzleSqlite = modern && backend === 'hono' && runtime === 'bun' && database === 'sqlite';
  if (orm === 'drizzle' && (!jsApi || (database !== 'postgres' && !drizzleSqlite)))
    throw Error(modern ? 'Drizzle needs --database postgres for a JavaScript API, or --database sqlite with Hono on Bun.' : 'The Drizzle recipe needs a JavaScript API and --database postgres.');
  if (orm === 'sqlalchemy' && (backend !== 'fastapi' || database === 'none'))
    throw Error('The SQLAlchemy recipe needs FastAPI with SQLite or PostgreSQL.');
  if (architecture === 'microfrontend' && deploy !== 'none') throw Error('Microfrontend hosts and remotes deploy separately. Choose --deploy none and follow the two-site guide.');
  const host = { netlify: 'Netlify', vercel: 'Vercel', cloudflare: 'Cloudflare Workers', render: 'Render', fly: 'Fly.io', railway: 'Railway' }[deploy];
  if (staticHosts.includes(deploy) && mode !== 'frontend') throw Error(`The ${host} recipe serves static frontend projects. Choose Docker for a full stack.`);
  if (apiHosts.includes(deploy) && mode !== 'backend') throw Error(`The ${host} recipe serves a standalone backend. Choose Docker for a full stack.`);
  if (apiHosts.includes(deploy) && database === 'sqlite') throw Error(`The ${host} recipe runs stateless containers. Choose postgres, or Docker with a SQLite volume.`);
  const query = input.query ?? 'none';
  if (query !== 'none' && !queryFrontends.includes(frontend))
    throw Error('TanStack Query needs a React, Vue, Svelte or Preact frontend. Its Solid adapter does not support Solid 2 yet.');
  const payments = input.payments ?? 'none';
  if (payments !== 'none' && !jsApi) throw Error('Payments need a JavaScript API (Fastify, Express or Hono). Choose backend or fullstack.');
  const lint = input.lint ?? 'none';
  const testing = input.testing ?? 'none';
  if (lint === 'ruff' && backend !== 'fastapi') throw Error('Ruff requires a Python API.');
  if (['biome', 'eslint', 'oxlint'].includes(lint) && !hasJs) throw Error(`${{ biome: 'Biome', eslint: 'ESLint', oxlint: 'Oxlint' }[lint]} requires JavaScript.`);
  const hooks = input.hooks ?? 'none';
  if ((hooks === 'husky' || hooks === 'lefthook') && !hasJs) throw Error('Husky and Lefthook install through package.json. Choose pre-commit for a Python project.');
  if ((hooks === 'husky' || hooks === 'lefthook') && !['biome', 'eslint', 'oxlint'].includes(lint)) throw Error('Git hooks run your JavaScript linter on staged files. Choose --lint biome, eslint or oxlint first.');
  const license = input.license ?? 'none';
  const updates = input.updates ?? 'none';
  if (testing === 'vitest' && !hasWeb) throw Error('Vitest requires a web app.');
  const pm = hasJs ? input.pm ?? 'npm' : undefined;
  const stack = { schemaVersion: 1, catalogVersion: input.catalogVersion ?? catalogVersion, name, mode, frontend, backend, ...(pm && { pm }),
    architecture, structure, style, database, orm, sync, auth, deploy, ci,
    ...(profiles && { release }), ...(modern && { lint, testing }), ...(current && { query, payments, hooks, license, updates, extras: [] }),
    ...(modern && hasWeb && frontend !== 'vanilla' && { language }), ...(react && profiles && { language, router, ui }),
    ...(jsApi && profiles && { runtime }) };
  if (current) {
    stack.extras = readExtras(input.extras);
    for (const id of stack.extras) {
      const problem = extraProblem(id, { ...stack, hasJs, python: backend === 'fastapi' });
      if (problem) throw Error(problem);
    }
  }
  return { ...stack, stack, hasJs, hasWeb, hasApi, python: backend === 'fastapi',
    packageManagerVersion: pm ? managers[pm].version : undefined,
    webDir: hasWeb && architecture !== 'single' ? 'apps/web' : '',
    apiDir: hasApi && architecture !== 'single' ? 'apps/api' : '',
    remoteDir: architecture === 'microfrontend' ? 'apps/remote' : '' };
}
