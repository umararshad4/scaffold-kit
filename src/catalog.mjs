export const previousCatalogVersion = '2026-11-29.1';
export const catalogVersion = '2026-11-29.4';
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
  lint: ['none', 'biome', 'ruff'],
  testing: ['none', 'vitest'],
  style: ['css', 'tailwind', 'none'],
  database: ['none', 'sqlite', 'postgres'],
  orm: ['none', 'drizzle', 'sqlalchemy'],
  sync: ['none', 'yjs'],
  auth: ['none', 'bearer', 'session'],
  deploy: ['none', 'docker', 'netlify', 'render'],
};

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
  const allowed = ['name', 'schemaVersion', 'catalogVersion', 'ci', ...Object.keys(choices)];
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) throw Error(`Unknown recipe field: ${key}.`);
  }
  if (input.schemaVersion !== undefined && input.schemaVersion !== 1)
    throw Error('Unsupported recipe schema. This release reads schemaVersion 1.');
  if (input.catalogVersion !== undefined && ![previousCatalogVersion, '2026-11-29.2', '2026-11-29.3', catalogVersion].includes(input.catalogVersion))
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
  const modern = revision === catalogVersion;
  const profiles = modern || revision === '2026-11-29.3';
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
  if (deploy === 'netlify' && mode !== 'frontend') throw Error('The Netlify recipe serves static frontend projects. Choose Docker for a full stack.');
  if (deploy === 'render' && mode !== 'backend') throw Error('The Render recipe serves a standalone backend. Choose Docker for a full stack.');
  if (deploy === 'render' && database === 'sqlite') throw Error('The Render recipe has no persistent disk. Choose postgres, or Docker with a SQLite volume.');
  const lint = input.lint ?? 'none';
  const testing = input.testing ?? 'none';
  if (lint === 'ruff' && backend !== 'fastapi') throw Error('Ruff requires a Python API.');
  if (lint === 'biome' && !hasJs) throw Error('Biome requires JavaScript.');
  if (testing === 'vitest' && !hasWeb) throw Error('Vitest requires a web app.');
  const pm = hasJs ? input.pm ?? 'npm' : undefined;
  const stack = { schemaVersion: 1, catalogVersion: input.catalogVersion ?? catalogVersion, name, mode, frontend, backend, ...(pm && { pm }),
    architecture, structure, style, database, orm, sync, auth, deploy, ci,
    ...(profiles && { release }), ...(modern && { lint, testing }),
    ...(modern && hasWeb && frontend !== 'vanilla' && { language }), ...(react && profiles && { language, router, ui }),
    ...(jsApi && profiles && { runtime }) };
  return { ...stack, stack, hasJs, hasWeb, hasApi, python: backend === 'fastapi',
    packageManagerVersion: pm ? managers[pm].version : undefined,
    webDir: hasWeb && architecture !== 'single' ? 'apps/web' : '',
    apiDir: hasApi && architecture !== 'single' ? 'apps/api' : '',
    remoteDir: architecture === 'microfrontend' ? 'apps/remote' : '' };
}
