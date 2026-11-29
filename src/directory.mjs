import { choices, extraIds, extraLabels, presets } from './catalog.mjs';
import { nativeStarters } from './native.mjs';
import { publicationTargets } from './releases.mjs';
import { additions } from './add.mjs';

// Setting labels in the order the builder asks for them.
export const fields = {
  mode: 'Project type', architecture: 'Repository layout', structure: 'Source layout',
  frontend: 'Frontend framework', language: 'Web language', router: 'Router', query: 'Data fetching', style: 'Styling', ui: 'UI components', sync: 'Local-first sync',
  backend: 'Backend framework', runtime: 'API runtime', database: 'Database', orm: 'ORM',
  auth: 'Authentication', payments: 'Payments', hooks: 'Git hooks', license: 'License', updates: 'Dependency updates', extras: 'Extras',
  deploy: 'Deployment', ci: 'GitHub Actions', release: 'Release policy',
  pm: 'JS package manager', lint: 'Code quality', testing: 'Frontend tests',
};
export const names = {
  frontend: 'Frontend', backend: 'API', fullstack: 'Full stack', none: 'None',
  react: 'React', vue: 'Vue', svelte: 'Svelte', preact: 'Preact', solid: 'Solid', vanilla: 'Vanilla JavaScript',
  tags: 'Tagged GitHub Releases', 'release-please': 'Release Please', changesets: 'Changesets',
  biome: 'Biome', ruff: 'Ruff', vitest: 'Vitest', python: 'Python', uv: 'uv', pypi: 'PyPI', container: 'GitHub Container Registry',
  node: 'Node.js', typescript: 'TypeScript', javascript: 'JavaScript', 'tanstack-router': 'TanStack Router', 'react-router': 'React Router',
  'tanstack-query': 'TanStack Query',
  'shadcn-base': 'shadcn/ui (Base UI)', 'shadcn-radix': 'shadcn/ui (Radix)', 'base-ui': 'Base UI', radix: 'Radix Primitives',
  fastify: 'Fastify', express: 'Express', hono: 'Hono', fastapi: 'FastAPI',
  npm: 'npm', pnpm: 'pnpm', yarn: 'Yarn Modern', bun: 'Bun',
  single: 'Single app', workspace: 'Monorepo (workspaces)', microfrontend: 'Microfrontends (host + remote)',
  feature: 'By feature', layered: 'By layer', css: 'Plain CSS', tailwind: 'Tailwind CSS',
  sqlite: 'SQLite', postgres: 'PostgreSQL', drizzle: 'Drizzle', sqlalchemy: 'SQLAlchemy',
  yjs: 'Yjs', session: 'Email and password (Better Auth)', bearer: 'Bearer token', stripe: 'Stripe', polar: 'Polar',
  docker: 'Docker Compose', render: 'Render', netlify: 'Netlify', vercel: 'Vercel', cloudflare: 'Cloudflare Workers', fly: 'Fly.io', railway: 'Railway',
  eslint: 'ESLint + Prettier', oxlint: 'Oxlint + Prettier', husky: 'Husky + lint-staged', lefthook: 'Lefthook', 'pre-commit': 'pre-commit',
  mit: 'MIT', 'apache-2.0': 'Apache 2.0', isc: 'ISC', renovate: 'Renovate', dependabot: 'Dependabot',
  ...extraLabels,
  true: 'Enabled', false: 'Off',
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

// kind: 'recipe' options are rendered and tested by Scaffold Kit, 'starter' options run a pinned
// upstream generator, and 'workflow' options are commands for an existing project.
function row(id, label, values, note, flag = '', kind = 'workflow') {
  return { id, label, flag, note, kind, options: values.map(value => ({ value: String(value), label: names[value] ?? String(value) })) };
}
function field(key, label, note) {
  return row(key, label, choices[key], note, '--' + key, 'recipe');
}
// A slice of the multi-select --extras list. Each extra appears in exactly one slice.
function extras(group, label, ids, note) {
  return { id: 'extras-' + group, field: 'extras', label, flag: '--extras', kind: 'recipe', multi: true, note,
    options: ids.map(value => ({ value, label: names[value] })) };
}
function starters(category, label, note) {
  const options = nativeStarters.filter(starter => starter.category === category).map(({ id: value, title, generator }) => ({
    value, label: title.split(' · ')[0], description: title.split(' · ')[1], generator,
  }));
  return { id: 'native-' + category, label, flag: 'native create', kind: 'starter', options, note };
}

export const directory = [
  { id: 'project', title: 'Project shape', guide: '/guides/builder/', rows: [
    field('mode', 'Project type', 'A frontend, a standalone API, or both in one repository.'),
    field('architecture', 'Repository layout', 'Single app for one deployable. Monorepo keeps apps/web and apps/api in one workspace with shared scripts. Microfrontends add an independently served remote to the web host.'),
    field('structure', 'Source layout', 'Group files by feature or by layer.'),
    extras('project', 'Monorepo tooling', ['turborepo'], 'Turborepo runs and caches build and test tasks across JavaScript workspaces.'),
    { id: 'presets', label: 'Starter presets', flag: '--preset', kind: 'recipe', options: starterPresets, note: 'Use these as a starting point. Save and replay a personal or team recipe.' },
  ] },
  { id: 'frontend', title: 'Frontend', guide: '/guides/presets/', rows: [
    field('frontend', 'Vite apps', 'Client-rendered apps built with Vite. Choose a backend-only project to omit the frontend.'),
    starters('frontend', 'Meta-frameworks', 'Server rendering and file routing through each framework’s official generator, pinned to a tested version. Install with npm, pnpm, Yarn or Bun.'),
    field('language', 'Language', 'React, Vue, Svelte, Preact and Solid default to TypeScript. Vanilla uses JavaScript.'),
    field('router', 'Routing', 'Client-side routing for React Vite apps.'),
    field('query', 'Data fetching', 'TanStack Query caches server state for React, Vue, Svelte and Preact. Its Solid adapter does not support Solid 2 yet.'),
    field('style', 'Styling', 'Plain CSS or Tailwind CSS v4 through the Vite plugin.'),
    field('ui', 'Component libraries', 'Accessible primitives for React. Both shadcn/ui variants include Tailwind.'),
    field('sync', 'Local-first sync', 'Yjs persists to IndexedDB and syncs between tabs in the same browser profile.'),
  ] },
  { id: 'backend', title: 'Backend & data', guide: '/guides/presets/', rows: [
    field('backend', 'API frameworks', 'Fastify, Express and Hono for JavaScript. FastAPI for Python.'),
    starters('backend', 'Server frameworks', 'Full server frameworks through their official generators, pinned to a tested version.'),
    field('runtime', 'Runtime', 'Node.js runs any JavaScript API. Bun as a server runtime requires Hono.'),
    field('database', 'Database', 'SQLite stores a local file. PostgreSQL connects using DATABASE_URL. Both require an API.'),
    field('orm', 'ORM and migrations', 'Drizzle for JavaScript APIs with PostgreSQL, or SQLite with Hono on Bun. SQLAlchemy with Alembic for FastAPI.'),
  ] },
  { id: 'auth', title: 'Authentication', guide: '/guides/presets/', rows: [
    field('auth', 'Auth setup', 'Bearer protects machine-to-machine routes with one shared secret. Email and password sessions use Better Auth with HTTP-only cookies on Hono, Node.js and SQLite.'),
  ] },
  { id: 'payments', title: 'Payments', guide: '/guides/presets/', rows: [
    field('payments', 'Checkout and webhooks', 'Hosted checkout plus signature-verified webhooks for Fastify, Express and Hono APIs. Stripe uses Checkout Sessions. Polar uses its sandbox by default.'),
  ] },
  { id: 'toolchain', title: 'Tooling & quality', guide: '/guides/quality/', rows: [
    field('pm', 'Package managers', 'Pick the installer independently of the server runtime.'),
    field('lint', 'Lint and format', 'Biome lints and formats in one tool. ESLint or Oxlint pair with Prettier. Ruff covers FastAPI. CI runs the linter.'),
    field('testing', 'Frontend tests', 'Vitest runs the web project tests.'),
    field('hooks', 'Git hooks', 'Husky or Lefthook fix and format staged files before each commit. pre-commit adds hygiene, Ruff and secret checks for any project.'),
    extras('quality', 'Workflow extras', ['editorconfig', 'vscode', 'nvmrc', 'devcontainer', 'commitlint', 'coverage', 'mypy'],
      'Editor settings and recommended extensions, pinned Node.js, a dev container, Conventional Commits, Vitest coverage and mypy type checks.'),
    row('python', 'Python toolchain', ['python', 'uv'], 'FastAPI uses Python 3.11+ and uv. A mixed monorepo keeps both lockfiles.', '', 'recipe'),
  ] },
  { id: 'repository', title: 'Repository & security', guide: '/guides/quality/', rows: [
    field('license', 'License', 'Writes the SPDX license text and the package.json license field.'),
    field('updates', 'Dependency updates', 'Renovate or Dependabot opens grouped update pull requests for each package ecosystem.'),
    extras('repository', 'Repository extras', ['community', 'codeowners', 'codeql', 'gitleaks'],
      'Contributing guide, code of conduct, security policy, issue and pull request templates, CODEOWNERS, CodeQL and gitleaks workflows.'),
  ] },
  { id: 'delivery', title: 'Deploy & release', guide: '/guides/delivery/', rows: [
    field('deploy', 'Deployment', 'Static frontends: Vercel, Cloudflare Workers or Netlify. Standalone APIs: Fly.io, Railway or Render. Full stack and monorepos: Docker Compose.'),
    { ...row('ci', 'Continuous integration', [true, false], 'Generate build and test checks for the chosen stack.', '--ci / --no-ci', 'recipe'),
      options: [{ value: 'true', label: 'GitHub Actions' }, { value: 'false', label: 'Off' }] },
    field('release', 'Release policy', 'Tagged assets or Release Please on any recipe. Changesets needs a JavaScript package.'),
    row('publish', 'Publishing workflows', publicationTargets, 'Optional manual workflows for an existing repository. Configure credentials on your provider.', 'release --publish'),
  ] },
  { id: 'maintenance', title: 'Existing projects', guide: '/guides/maintenance/', rows: [
    row('add', 'Day-two additions', additions, 'Preview the file changes, then apply to a compatible recipe project.', 'add'),
    row('manage', 'Project tools', ['manage', 'install', 'doctor', 'diff', 'upgrade'], 'Inspect the recipe, retry installation, check tools, review drift or preview a catalog upgrade.'),
    row('presetwork', 'Personal & team presets', ['save', 'use', 'show', 'clear'], 'Save a named file for a team or set a personal default for the builder.', 'preset'),
    row('packs', 'Custom packs', ['pack init', 'add <pack-dir>', 'create --pack'], 'Package your own files, scripts and dependencies as a pack. Preview and apply it like a built-in addition, or include it at creation.', 'pack'),
    row('release-setup', 'Release setup', choices.release.filter(v => v !== 'none'), 'Preview release automation for an existing repository, including one created outside Scaffold Kit.', 'release --policy'),
  ] },
];

// Every recipe setting appears in exactly one category.
for (const key of [...Object.keys(choices), 'ci']) {
  const owners = directory.filter(group => group.rows.some(r => r.id === key));
  if (owners.length !== 1) throw Error('Catalog setting ' + key + ' must belong to one category.');
}
for (const id of extraIds) {
  if (directory.flatMap(group => group.rows).filter(r => r.multi && r.options.some(o => o.value === id)).length !== 1)
    throw Error('Extra ' + id + ' must appear in one category.');
}

export function directoryLines(group) {
  const kinds = { recipe: 'generated', starter: 'official starter', workflow: 'existing projects' };
  return group.rows.flatMap(({ label, options, note, flag, kind }) => [
    (flag ? label + '  (' + flag + ')' : label) + '  [' + kinds[kind] + ']', '  ' + options.map(o => o.label).join(' · '), '  ' + note, '',
  ]);
}
