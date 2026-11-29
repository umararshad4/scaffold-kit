import { choices, presets } from './catalog.mjs';
import { nativeStarters } from './native.mjs';
import { publicationTargets } from './releases.mjs';
import { additions } from './add.mjs';

export const fields = {
  lint: 'Code quality', testing: 'Frontend tests', mode: 'Project type', frontend: 'Frontend framework', backend: 'Backend framework', pm: 'JS package manager',
  runtime: 'API runtime', ui: 'UI components', router: 'Router', language: 'Web language',
  architecture: 'Architecture', structure: 'Source layout', database: 'Database', orm: 'ORM',
  style: 'Styling', sync: 'Browser sync', auth: 'API authentication', deploy: 'Deployment files', ci: 'GitHub Actions', release: 'Release policy',
};
export const names = {
  frontend: 'Frontend', backend: 'API', fullstack: 'Full stack', none: 'None',
  react: 'React', vue: 'Vue', svelte: 'Svelte', preact: 'Preact', solid: 'Solid', vanilla: 'Vanilla JavaScript',
  tags: 'Tagged GitHub Releases', 'release-please': 'Release Please', changesets: 'Changesets',
  biome: 'Biome', ruff: 'Ruff', vitest: 'Vitest', python: 'Python', uv: 'uv', pypi: 'PyPI', container: 'GitHub Container Registry',
  node: 'Node.js', typescript: 'TypeScript', javascript: 'JavaScript', 'tanstack-router': 'TanStack Router', 'react-router': 'React Router',
  'shadcn-base': 'shadcn/ui (Base UI)', 'shadcn-radix': 'shadcn/ui (Radix)', 'base-ui': 'Base UI', radix: 'Radix Primitives',
  fastify: 'Fastify', express: 'Express', hono: 'Hono', fastapi: 'FastAPI',
  npm: 'npm', pnpm: 'pnpm', yarn: 'Yarn Modern', bun: 'Bun',
  single: 'Single app', workspace: 'Workspace', microfrontend: 'Microfrontend',
  feature: 'By feature', layered: 'By layer', css: 'Plain CSS', tailwind: 'Tailwind CSS',
  sqlite: 'SQLite', postgres: 'PostgreSQL', drizzle: 'Drizzle', sqlalchemy: 'SQLAlchemy',
  yjs: 'Yjs', session: 'Email and password sessions', bearer: 'Bearer token', docker: 'Docker Compose', render: 'Render', netlify: 'Netlify', true: 'Enabled', false: 'Off',
};
const presetLabels = {
  web: 'Web app', api: 'API service', fullstack: 'Full stack',
  'python-web': 'Python full stack', 'local-first': 'Local-first web', microfrontends: 'Microfrontends',
};
const presetHints = {
  web: 'React with Vite', api: 'Fastify HTTP API', fullstack: 'React and Fastify in a workspace',
  'python-web': 'Vue, FastAPI and SQLite', 'local-first': 'Svelte with a Yjs shared list',
  microfrontends: 'A React host and an independently served remote',
};
export const starterPresets = Object.keys(presets).map(value => ({
  value, label: presetLabels[value], hint: presetHints[value],
}));

function row(id, label, values, note, flag = '') {
  return { id, label, flag, note, options: values.map(value => ({ value: String(value), label: names[value] ?? String(value) })) };
}
function field(key, label, note) {
  return row(key, label, choices[key], note, '--' + key);
}

export const directory = [
  { id: 'frontend', title: 'Frontend', guide: '/guides/presets/', rows: [
    field('frontend', 'Vite frontends', 'Vite builds each web recipe. Choose a backend-only project to omit the frontend.'),
    field('language', 'Web language', 'React, Vue, Svelte, Preact and Solid default to TypeScript. Vanilla uses JavaScript.'),
    field('router', 'Routing', 'Client-side routing for React. TanStack Start includes its own router.'),
    field('style', 'Styling', 'Plain CSS or Tailwind for web apps. Backend-only recipes omit styling.'),
    field('ui', 'Component libraries', 'For React or TanStack Start. Both shadcn/ui variants include Tailwind.'),
  ] },
  { id: 'backend', title: 'Backend', guide: '/guides/presets/', rows: [
    field('backend', 'API frameworks', 'Fastify, Express and Hono support JavaScript APIs. FastAPI uses Python.'),
    field('auth', 'Authentication', 'Choose bearer for a shared service credential, or email and password sessions with Better Auth for Hono on Node.js with SQLite.'),
  ] },
  { id: 'toolchain', title: 'Runtimes & tools', guide: '/guides/presets/', rows: [
    field('runtime', 'JavaScript runtimes', 'Node.js runs any JavaScript API. Bun as a server runtime requires Hono.'),
    field('lint', 'Lint and format', 'Biome supports JavaScript projects. Ruff supports FastAPI.'),
    field('testing', 'Frontend tests', 'Vitest runs the web project tests.'),
    field('pm', 'JS package managers', 'Pick the installer independently of the server runtime.'),
    row('python', 'Python toolchain', ['python', 'uv'], 'FastAPI uses Python 3.11+ and uv. A mixed workspace keeps both lockfiles.'),
  ] },
  { id: 'native', title: 'Official starters', guide: '/guides/native/', rows: [
    { id: 'native', label: 'Upstream generators', flag: 'native create', options: nativeStarters.map(({ id: value, title, generator }) => ({
      value, label: title.split(' · ')[0], description: title.split(' · ')[1], generator,
    })), note: 'npm exec runs the upstream generator. Choose npm, pnpm, Yarn or Bun to install and run the project. TanStack Start adds React SSR, server functions and a local Workers preview.' },
  ] },
  { id: 'data', title: 'Data & sync', guide: '/guides/presets/', rows: [
    field('database', 'Databases', 'SQLite stores a local file. PostgreSQL connects using DATABASE_URL. Both require an API.'),
    field('orm', 'ORMs', 'Drizzle supports JavaScript APIs with PostgreSQL and Hono on Bun with SQLite. SQLAlchemy supports both databases with FastAPI.'),
    field('sync', 'Browser sync', 'Yjs persists to IndexedDB and syncs between tabs in the same browser profile.'),
  ] },
  { id: 'project', title: 'Project structure', guide: '/guides/builder/', rows: [
    field('mode', 'Project types', 'Choose a frontend, a standalone API or both.'),
    field('architecture', 'Architecture', 'Full stack uses a workspace or microfrontend. Standalone FastAPI uses a single app.'),
    field('structure', 'Source layout', 'Group files by feature or by layer.'),
    { id: 'presets', label: 'Starter presets', flag: '--preset', options: starterPresets, note: 'Use these as a starting point. Save and replay a personal or team recipe.' },
  ] },
  { id: 'delivery', title: 'Delivery & releases', guide: '/guides/delivery/', rows: [
    field('deploy', 'Deployment files', 'Docker for single apps and workspaces. Netlify for static frontends. Render for standalone APIs without SQLite.'),
    { ...row('ci', 'Continuous integration', [true, false], 'Generate build and test checks for the chosen stack.', '--ci / --no-ci'),
      options: [{ value: 'true', label: 'GitHub Actions' }, { value: 'false', label: 'Off' }] },
    field('release', 'GitHub Releases', 'Tagged assets or Release Please on any recipe. Changesets needs a JavaScript package.'),
    row('publish', 'Publishing workflows', publicationTargets, 'Optional manual workflows for an existing repository. Configure credentials on your provider.', 'release --publish'),
  ] },
  { id: 'maintenance', title: 'Existing projects', guide: '/guides/maintenance/', rows: [
    row('add', 'Day-two additions', additions, 'Preview the file changes, then apply to a compatible recipe project.', 'add'),
    row('manage', 'Project tools', ['manage', 'install', 'doctor', 'diff', 'upgrade'], 'Inspect the recipe, retry installation, check tools, review drift or preview a catalog upgrade.'),
    row('presetwork', 'Personal & team presets', ['save', 'use', 'show', 'clear'], 'Save a named file for a team or set a personal default for the builder.', 'preset'),
    row('release-setup', 'Release setup', choices.release.filter(v => v !== 'none'), 'Preview release automation for an existing repository, including one created outside Scaffold Kit.', 'release --policy'),
  ] },
];

export function directoryLines(group) {
  return group.rows.flatMap(({ label, options, note, flag }) => [
    flag ? label + '  (' + flag + ')' : label, '  ' + options.map(o => o.label).join(' · '), '  ' + note, '',
  ]);
}
