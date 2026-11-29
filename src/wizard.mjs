import { basename, resolve } from 'node:path';
import { choices, managers, presets, resolvePlan, validateName } from './catalog.mjs';
import { nativePlan } from './native.mjs';
import { personalPreset } from './presets.mjs';
import { BACK, CANCEL, openTerminal } from './terminal.mjs';

const fields = {
  mode: 'Application', frontend: 'Web framework', backend: 'API framework', pm: 'Package manager',
  runtime: 'API runtime', ui: 'UI components', router: 'Router', language: 'Web language',
  architecture: 'Architecture', structure: 'Source layout', database: 'Database', orm: 'ORM',
  style: 'Styling', sync: 'Browser sync', auth: 'API authentication', deploy: 'Deployment files', ci: 'GitHub Actions', release: 'Release policy',
};
const names = {
  frontend: 'Frontend', backend: 'API', fullstack: 'Full stack', none: 'None',
  react: 'React', vue: 'Vue', svelte: 'Svelte', preact: 'Preact', solid: 'Solid', vanilla: 'Vanilla JavaScript',
  tags: 'Tagged GitHub Releases', 'release-please': 'Release Please', changesets: 'Changesets',
  node: 'Node.js', typescript: 'TypeScript', javascript: 'JavaScript', 'tanstack-router': 'TanStack Router', 'react-router': 'React Router',
  'shadcn-base': 'shadcn/ui (Base UI)', 'shadcn-radix': 'shadcn/ui (Radix)', 'base-ui': 'Base UI', radix: 'Radix Primitives',
  fastify: 'Fastify', express: 'Express', hono: 'Hono', fastapi: 'FastAPI',
  npm: 'npm', pnpm: 'pnpm', yarn: 'Yarn Modern', bun: 'Bun',
  single: 'Single app', workspace: 'Workspace', microfrontend: 'Microfrontend',
  feature: 'By feature', layered: 'By layer', css: 'Plain CSS', tailwind: 'Tailwind CSS',
  sqlite: 'SQLite', postgres: 'PostgreSQL', drizzle: 'Drizzle', sqlalchemy: 'SQLAlchemy',
  yjs: 'Yjs', bearer: 'Bearer token', docker: 'Docker Compose', render: 'Render', netlify: 'Netlify', true: 'Enabled', false: 'Off',
};
const hints = {
  frontend: 'A client-rendered website with Vite.', backend: 'An HTTP API with a health endpoint.', fullstack: 'A web app and an API in one workspace.',
  react: 'Build components with React and JSX.', vue: 'Use Vue single-file components.', svelte: 'Build reactive Svelte components.',
  preact: 'Use a small JSX renderer.', solid: 'Use fine-grained reactive components.', vanilla: 'Use the browser DOM directly.',
  fastify: 'A Node.js API with Fastify routes.', express: 'A Node.js API with Express middleware.', hono: 'Serve Hono with Node.js or Bun.',
  fastapi: 'A Python API with FastAPI and uv.', single: 'Keep application code at the root.', workspace: 'Coordinate apps from one root command.',
  microfrontend: 'Serve a web host and an independent remote.', feature: 'Keep related code together by feature.', layered: 'Group code by its role.',
  sqlite: 'Store data in a local database file.', postgres: 'Connect to PostgreSQL with DATABASE_URL.',
  drizzle: 'Generate a schema and an example query.', sqlalchemy: 'Generate a Python schema and an example query.',
  css: 'Start with a shared stylesheet.', tailwind: 'Compile utility classes with the Vite plugin.',
  yjs: 'Share a persisted list across tabs in one browser.', bearer: 'Protect a server route with a shared credential.',
  docker: 'Generate containers and a Compose file.', render: 'Generate a Render API blueprint.', netlify: 'Generate static frontend deployment settings.',
  true: 'Generate a workflow for this stack.', false: 'Skip the workflow.', none: 'Leave this integration out.',
};
const starters = [
  { value: 'fullstack', label: 'Full stack', hint: 'React and Fastify in a shared workspace.' },
  { value: 'web', label: 'Web app', hint: 'A standalone React frontend with Vite.' },
  { value: 'api', label: 'API service', hint: 'A standalone Fastify API with health checks.' },
  { value: 'python-web', label: 'Python full stack', hint: 'Vue, FastAPI and SQLite, with separate JS and Python locks.' },
  { value: 'local-first', label: 'Local-first web', hint: 'A Svelte app that syncs a shared list between browser tabs.' },
  { value: 'microfrontends', label: 'Microfrontends', hint: 'A React host and a separately served remote.' },
  { value: 'tanstack-start', label: 'TanStack Start', hint: 'React, TypeScript and server functions with a local Workers preview.' },
  { value: 'custom', label: 'Custom stack', hint: 'Start from the full-stack defaults and choose each setting.' },
];

// Resolve in prerequisite order. After an upstream edit, keep every downstream choice
// that the real catalog still accepts. The option being edited must itself be valid.
export function editChoices(stack, field) {
  const options = [];
  for (const value of field === 'ci' ? [false, true] : choices[field]) {
    const input = { name: stack.name, catalogVersion: stack.catalogVersion };
    let valid = true;
    for (const key of Object.keys(fields)) {
      const desired = key === field ? value : stack[key];
      if (desired === undefined) continue;
      const candidate = { ...input, [key]: desired };
      try { resolvePlan(candidate); input[key] = desired; }
      catch {
        if (key === field) { valid = false; break; }
        // An incompatible downstream preference falls back to the resolver's default.
      }
    }
    if (valid) options.push({ value, label: names[value], hint: field === 'pm' ? names[value] + ' ' + managers[value].version : hints[value],
      stack: resolvePlan(input).stack });
  }
  return options;
}

function overview(stack) {
  const rows = [names[stack.mode]];
  if (stack.frontend !== 'none') rows.push('Web        ' + names[stack.frontend] + ' / Vite');
  if (stack.backend !== 'none') rows.push('API        ' + names[stack.backend]);
  const tools = [stack.pm && names[stack.pm], stack.backend === 'fastapi' && 'uv'].filter(Boolean);
  rows.push('Tools      ' + tools.join(' + '), 'Layout     ' + names[stack.architecture] + ' / ' + names[stack.structure]);
  if (stack.database !== 'none') rows.push('Data       ' + [names[stack.database], stack.orm !== 'none' && names[stack.orm]].filter(Boolean).join(' / '));
  if (stack.language === 'typescript') rows.push('Language   TypeScript');
  if (stack.router && stack.router !== 'none') rows.push('Router     ' + names[stack.router]);
  if (stack.ui && stack.ui !== 'none') rows.push('Components ' + names[stack.ui]);
  if (stack.runtime) rows.push('Runtime    ' + names[stack.runtime]);
  if (stack.style === 'tailwind') rows.push('Styling    ' + names[stack.style]);
  if (stack.sync !== 'none') rows.push('Sync       ' + names[stack.sync]);
  if (stack.auth !== 'none') rows.push('Auth       ' + names[stack.auth]);
  if (stack.deploy !== 'none') rows.push('Delivery   ' + names[stack.deploy]);
  if (stack.release && stack.release !== 'none') rows.push('Releases   ' + names[stack.release]);
  if (stack.ci) rows.push('CI         GitHub Actions');
  return rows;
}

async function editStack(ui, stack) {
  let selected = 'mode';
  while (true) {
    const available = Object.entries(fields).map(([key, label]) => ({ key, label, options: editChoices(stack, key) }))
      .filter(field => field.options.length > 1);
    const items = [
      { value: 'review', label: 'Review project', hint: 'Inspect the files and confirm your settings.' },
      ...available.map(({ key, label }) => ({ value: key, label: label.padEnd(17) + names[stack[key]],
        hint: 'Choose ' + label.toLowerCase() + ' for ' + stack.name + '.' })),
    ];
    const key = await ui.select({ section: 'Configuration', title: 'Customize your stack', items, selected,
      details: () => overview(stack), searchable: true });
    if (key === BACK || key === 'review') return stack;
    const { label, options } = available.find(field => field.key === key);
    const choice = await ui.select({ section: 'Configuration / ' + stack.name, title: label,
      items: options, selected: stack[key], details: value => {
        const option = options.find(o => o.value === value);
        return option ? overview(option.stack) : [];
      } });
    if (choice !== BACK) stack = options.find(o => o.value === choice).stack;
    selected = key;
  }
}

async function browseFiles(ui, { files, result }) {
  const items = result.files.map(file => ({ value: file, label: file, hint: 'Enter to inspect the generated content.' }));
  let selected;
  while (true) {
    selected = await ui.select({ section: 'Review / ' + result.stack.name, title: 'Generated files',
      items, selected, searchable: true, details: file => file ? ['File preview', '', ...files[file].trimEnd().split('\n').slice(0, 10)] : [] });
    if (selected === BACK) return;
    await ui.read({ section: 'Files / ' + result.stack.name, title: selected, lines: files[selected].split('\n') });
  }
}

export async function wizard({ destination, planning, install, checkName, prepare }) {
  let step = 'starter';
  const personal = personalPreset();
  const recipes = personal ? { ...presets, personal } : presets;
  const menu = personal ? [{ value: 'personal', label: 'Personal default', hint: 'Use your saved stack.' }, ...starters] : starters;
  let starter = personal ? 'personal' : 'fullstack';
  let name = destination ? validateName(basename(resolve(destination))) : '';
  let stack;
  let reviewChoice = 'finish';
  const ui = openTerminal({ title: planning ? 'Recipe planner' : 'Project builder' });
  try {
    while (true) {
      if (step === 'starter') {
        const value = await ui.select({ section: 'Start', title: 'Choose a starter', items: menu, selected: starter, searchable: true,
          details: id => id === 'tanstack-start' ? ['Official TanStack starter', 'React with server rendering', 'npm · Cloudflare Workers'] : id ? overview(resolvePlan(recipes[id] || {}).stack) : [] });
        if (value === BACK) throw CANCEL;
        starter = value;
        stack = resolvePlan({ ...recipes[starter], name: name || 'my-app' }).stack;
        reviewChoice = 'finish';
        step = destination ? (starter === 'custom' ? 'edit' : 'review') : 'name';
      }
      if (step === 'name') {
        const answer = await ui.text({ section: 'Project', title: 'Name your project', initial: name, placeholder: 'my-app',
          hint: 'Use lowercase letters, digits and hyphens. This becomes the directory name.',
          validate: value => { validateName(value); checkName(value); } });
        if (answer === BACK) { step = 'starter'; continue; }
        name = answer;
        stack = { ...stack, name };
        step = starter === 'custom' ? 'edit' : 'review';
      }
      if (starter === 'tanstack-start') {
        const component = await ui.select({ section: 'TanStack Start', title: 'UI components',
          items: choices.ui.map(value => ({value, label:names[value]})), selected: 'none' });
        if (component === BACK) { step = 'starter'; continue; }
        const native = nativePlan(starter, destination || name, component);
        const confirm = await ui.select({ section: 'TanStack Start', title: 'Review official starter',
          items: [{ value:'finish', label: planning ? 'Print plan' : install ? 'Create and install' : 'Create project' },
            { value:'back', label:'Back to starters' }], selected:'finish',
          details: () => [native.destination, names[component], 'Generator: ' + native.generator, native.command.join(' '), ...native.nextSteps] });
        if (confirm !== 'finish') { step = 'starter'; continue; }
        return { native, install };
      }
      if (step === 'edit') {
        stack = await editStack(ui, stack);
        step = 'review';
      }

      const project = prepare(stack);
      const { result } = project;
      const actionLabel = planning ? 'Print plan' : install ? 'Create and install' : 'Create project';
      const items = [
        { value: 'finish', label: actionLabel, hint: planning ? 'Print the recipe and file list, then exit.' :
          install ? 'Write the files, then install the selected dependencies.' : 'Write the reviewed files to the new directory.' },
        { value: 'edit', label: 'Customize stack', hint: 'Change frameworks, layout, integrations or delivery.' },
        { value: 'files', label: 'Browse ' + result.files.length + ' files', hint: 'Inspect the paths and their contents before continuing.' },
        { value: 'recipe', label: 'Inspect recipe', hint: 'Read the full destination, recipe and run commands.' },
      ];
      if (!planning) items.push({ value: 'install', label: 'Install dependencies   ' + (install ? 'On' : 'Off'), hint: 'Toggle the package install after generation.' });
      const choice = await ui.select({ section: 'Review / ' + stack.name, title: 'Review project', items, selected: reviewChoice,
        details: () => [stack.name + '  ·  ' + result.files.length + ' files', result.directory, '', ...overview(stack).slice(1)] });
      if (choice === BACK) { step = destination ? 'starter' : 'name'; continue; }
      if (choice === 'finish') return { project, install };
      if (choice === 'files') await browseFiles(ui, project);
      if (choice === 'recipe') await ui.read({ section: 'Review / ' + stack.name, title: 'Recipe details',
        lines: [result.directory, '', ...overview(stack), '', ...result.install, result.start, '', ...JSON.stringify(stack, null, 2).split('\n')] });
      if (choice === 'install') install = !install;
      step = choice === 'edit' ? 'edit' : 'review';
      reviewChoice = choice === 'edit' ? 'finish' : choice;
    }
  } catch (error) {
    if (error === CANCEL) return null;
    throw error;
  } finally { ui.close(); }
}
