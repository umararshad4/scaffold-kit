import { basename, resolve } from 'node:path';
import { choices, extraIds, managers, presets, resolvePlan, validateName } from './catalog.mjs';
import { nativePlan, nativeStarters } from './native.mjs';
import { personalPreset } from './presets.mjs';
import { changeSetting, recipeCommand, shellWord } from './recipe-command.mjs';
import { BACK, CANCEL, openTerminal } from './terminal.mjs';

import { directory, directoryLines, fields, names, starterPresets } from './directory.mjs';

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
  node: 'Run the JavaScript API with Node.js.', bun: 'Run the Hono API with Bun.',
  typescript: 'Check web application types during the build.', javascript: 'Write the web app in JavaScript.',
  'react-router': 'Add client-side routes with React Router.', 'tanstack-router': 'Add typed routes with TanStack Router.',
  'base-ui': 'Compose accessible components with Base UI.', radix: 'Use accessible Radix Primitives.',
  'shadcn-base': 'Own the Tailwind component source with Base UI primitives.',
  'shadcn-radix': 'Own the Tailwind component source with Radix primitives.',
  tags: 'Attach checked assets to a tagged GitHub Release.', 'release-please': 'Generate automated version and changelog PRs.',
  changesets: 'Version JavaScript packages from committed changesets.',
  yjs: 'Share a persisted list across tabs in one browser.', bearer: 'Protect a server route with a shared credential.', session: 'Create user accounts and cookie-backed sessions with Better Auth.',
  docker: 'Generate containers and a Compose file.', render: 'Generate a Render API blueprint.', netlify: 'Deploy the static frontend on Netlify.',
  vercel: 'Deploy the static frontend on Vercel.', cloudflare: 'Serve the static frontend with Cloudflare Workers.',
  fly: 'Deploy the API container on Fly.io.', railway: 'Deploy the API container on Railway.',
  'tanstack-query': 'Cache and refetch server state with TanStack Query.',
  stripe: 'Add Stripe Checkout and verified webhooks to the API.', polar: 'Add Polar checkout and verified webhooks to the API.',
  biome: 'Lint and format JavaScript and TypeScript.', ruff: 'Lint and format Python.', vitest: 'Add a web test suite.',
  true: 'Generate a workflow for this stack.', false: 'Skip the workflow.', none: 'Leave this integration out.',
};
// Resolve in prerequisite order. After an upstream edit, keep every downstream choice
// that the real catalog still accepts. The option being edited must itself be valid.
export function editChoices(stack, field, includeDisabled = false) {
  const options = [];
  for (const value of field === 'ci' ? [false, true] : choices[field]) {
    try {
      options.push({ value, label: names[value], hint: field === 'pm' ? names[value] + ' ' + managers[value].version : hints[value],
        stack: changeSetting(stack, field, value) });
    } catch (error) {
      if (includeDisabled) options.push({ value, label: names[value], disabled: error.message });
    }
  }
  return options;
}

function overview(stack) {
  const rows = [names[stack.mode]];
  if (stack.frontend !== 'none') rows.push('Web        ' + names[stack.frontend] + ' / Vite');
  if (stack.backend !== 'none') rows.push('API        ' + [names[stack.backend], stack.backend === 'fastapi' ? 'Python' : names[stack.runtime]].filter(Boolean).join(' / '));
  const tools = [stack.pm && names[stack.pm], stack.backend === 'fastapi' && 'uv'].filter(Boolean);
  rows.push('Tools      ' + tools.join(' + '), 'Layout     ' + names[stack.architecture] + ' / ' + names[stack.structure]);
  if (stack.database !== 'none') rows.push('Data       ' + [names[stack.database], stack.orm !== 'none' && names[stack.orm]].filter(Boolean).join(' / '));
  if (stack.language === 'typescript') rows.push('Language   TypeScript');
  if (stack.router && stack.router !== 'none') rows.push('Router     ' + names[stack.router]);
  if (stack.ui && stack.ui !== 'none') rows.push('Components ' + names[stack.ui]);
  if (stack.style === 'tailwind') rows.push('Styling    ' + names[stack.style]);
  if (stack.sync !== 'none') rows.push('Sync       ' + names[stack.sync]);
  if (stack.auth !== 'none') rows.push('Auth       ' + names[stack.auth]);
  if (stack.query && stack.query !== 'none') rows.push('Data       ' + names[stack.query]);
  if (stack.payments && stack.payments !== 'none') rows.push('Payments   ' + names[stack.payments]);
  if (stack.deploy !== 'none') rows.push('Delivery   ' + names[stack.deploy]);
  if (stack.release && stack.release !== 'none') rows.push('Releases   ' + names[stack.release]);
  if (stack.lint && stack.lint !== 'none') rows.push('Lint       ' + names[stack.lint]);
  if (stack.testing && stack.testing !== 'none') rows.push('Tests      ' + names[stack.testing]);
  if (stack.ci) rows.push('CI         GitHub Actions');
  return rows;
}

const coreFields = ['mode', 'frontend', 'backend', 'runtime', 'pm', 'router', 'ui'];

async function guideStack(ui, stack, command) {
  let index = 0;
  const visited = [];
  while (index < coreFields.length) {
    const key = coreFields[index];
    const options = editChoices(stack, key, true);
    if (!(key === 'runtime' && stack.runtime) && options.filter(o => !o.disabled).length < 2) { index++; continue; }
    const preview = value => options.find(o => o.value === value)?.stack || stack;
    const choice = await ui.select({ section: 'Build / ' + stack.name, title: fields[key], stage: index < 3 ? 1 : 2,
      items: options, selected: stack[key], command: value => command(preview(value)),
      details: value => ['Your project', '', ...overview(preview(value))] });
    if (choice === BACK) {
      if (!visited.length) return BACK;
      index = visited.pop();
      continue;
    }
    stack = preview(choice);
    visited.push(index);
    index++;
  }
  return stack;
}

// Each toggle resolves a complete recipe. A conflicting choice explains the resolver's actual
// constraint. Switching between alternatives of the same kind changes that field only.
function addonOptions(stack) {
  const definitions = [
    ['style', 'tailwind', 'css'], ['database', 'sqlite', 'none'], ['database', 'postgres', 'none'],
    ['orm', 'drizzle', 'none'], ['orm', 'sqlalchemy', 'none'], ['sync', 'yjs', 'none'],
    ...choices.auth.filter(v => v !== 'none').map(v => ['auth', v, 'none']),
    ['lint', 'biome', 'none'], ['lint', 'ruff', 'none'], ['testing', 'vitest', 'none'],
    ['query', 'tanstack-query', 'none'], ...choices.payments.filter(v => v !== 'none').map(v => ['payments', v, 'none']),
    ...choices.deploy.filter(v => v !== 'none').map(v => ['deploy', v, 'none']), ['ci', true, false],
    ...choices.release.filter(v => v !== 'none').map(v => ['release', v, 'none']),
  ];
  const single = definitions.map(([field, value, off]) => {
    const checked = stack[field] === value;
    const label = field === 'ci' ? 'GitHub Actions CI' : names[value];
    const item = { value: field + '/' + value, label, checked, hint: hints[value] };
    try { return { ...item, stack: resolvePlan({ ...stack, [field]: checked ? off : value }).stack }; }
    catch (error) { return { ...item, disabled: error.message }; }
  });
  // Extras are independent toggles on one list. Older catalog revisions have none.
  const extras = stack.extras ? extraIds.map(id => {
    const checked = stack.extras.includes(id);
    const item = { value: 'extras/' + id, label: names[id], checked, hint: 'Extra' };
    try { return { ...item, stack: resolvePlan({ ...stack, extras: checked ? stack.extras.filter(e => e !== id) : [...stack.extras, id] }).stack }; }
    catch (error) { return { ...item, disabled: error.message }; }
  }) : [];
  return [...single, ...extras];
}

async function selectAddons(ui, initial, command) {
  let stack = initial;
  let items = addonOptions(stack);
  const answer = await ui.select({ section: 'Build / ' + stack.name, title: 'Choose add-ons', stage: 3, items,
    toggle(value) {
      stack = items.find(o => o.value === value).stack;
      items = addonOptions(stack);
      return items;
    },
    details: () => overview(stack), command: () => command(stack) });
  return answer === BACK ? BACK : stack;
}

async function editStack(ui, stack, command) {
  let selected = 'addons';
  while (true) {
    const settings = Object.entries(fields).filter(([key]) => key !== 'extras').map(([key, label]) => {
      const options = editChoices(stack, key, true);
      const enabled = options.filter(o => !o.disabled);
      return { value: key, label: label.padEnd(19) + (names[stack[key]] || '—'), options,
        disabled: enabled.length > 1 ? undefined : options.find(o => o.disabled)?.disabled };
    });
    const items = [{ value: 'review', label: 'Review project' }, { value: 'addons', label: 'Choose add-ons' }, ...settings];
    selected = await ui.select({ section: 'Customize / ' + stack.name, title: 'Customize your stack', stage: 3, items, selected,
      details: id => settings.find(o => o.value === id)?.options.map(o => o.label + (o.disabled ? ' · unavailable' : '')) || overview(stack),
      command: () => command(stack) });
    if (selected === BACK || selected === 'review') return stack;
    if (selected === 'addons') {
      const edited = await selectAddons(ui, stack, command);
      if (edited !== BACK) stack = edited;
      continue;
    }
    const options = settings.find(o => o.value === selected).options;
    const preview = value => options.find(o => o.value === value)?.stack || stack;
    const choice = await ui.select({ section: 'Customize / ' + stack.name, title: fields[selected], stage: 3,
      items: options, selected: stack[selected], details: value => overview(preview(value)), command: value => command(preview(value)) });
    if (choice !== BACK) stack = preview(choice);
  }
}

async function browseDirectory(ui) {
  let selected;
  while (true) {
    selected = await ui.select({ section: 'Catalog', title: 'Browse by category', selected, searchable: true,
      items: directory.map(group => ({ value: group.id, label: group.title, hint: group.rows.map(row => row.label).join(' · '),
        keywords: group.rows.flatMap(row => [row.label, ...row.options.map(o => o.value + ' ' + o.label)]).join(' ') })),
      details: id => directory.find(g => g.id === id).rows.map(row => row.label) });
    if (selected === BACK) return;
    const group = directory.find(g => g.id === selected);
    await ui.read({ section: 'Catalog', title: group.title, lines: directoryLines(group) });
  }
}

async function chooseStarter(ui, personal, previous) {
  const first = [
    { value: 'custom', label: 'Build a custom stack', hint: 'Choose your frameworks, runtime and libraries.' },
    { value: 'presets', label: 'Use a starter preset', hint: 'Start with a working recipe and customize what you need.' },
    { value: 'native', label: 'Use an official starter', hint: 'Run a pinned first-party framework generator with npm.' },
    { value: 'catalog', label: 'Browse the catalog', hint: 'See every supported option and its requirements.' },
  ];
  if (personal) first.unshift({ value: 'personal', label: 'Personal default', hint: 'Use your saved recipe.' });
  const previews = {
    custom: ['Choose your stack', '', ...directory.slice(0, 3).flatMap(g => [g.rows[0].label,
      '  ' + g.rows[0].options.filter(o => o.value !== 'none').map(o => o.label).join(' · ')]),
      '  Python with FastAPI', '', 'Review files before writing.'],
    presets: starterPresets.map(o => o.label), native: nativeStarters.map(o => o.title.split(' · ')[0]),
    catalog: directory.map(g => g.title), personal: personal ? overview(resolvePlan(personal).stack) : [],
  };
  let selected = previous?.startsWith('native:') ? 'native' : Object.hasOwn(presets, previous) ? 'presets' :
    previous || first[0].value;
  while (true) {
    selected = await ui.select({ section: 'Start', title: 'Start a project', stage: 1, items: first, selected, searchable: true,
      details: id => previews[id] });
    if (selected === BACK) throw CANCEL;
    if (selected === 'catalog') { await browseDirectory(ui); continue; }
    if (selected === 'native') {
      const id = await ui.select({ section: 'Official starters', title: 'Choose a framework', stage: 1, searchable: true,
        selected: previous?.split(':')[1], items: nativeStarters.map(({ id, title, generator }) =>
          ({ value: id, label: title.split(' · ')[0], hint: title.split(' · ')[1] + ' · ' + generator })),
        details: id => { const s = nativeStarters.find(o => o.id === id); return [s.title, '', s.generator, s.entry, '', 'Choose npm, pnpm, Yarn or Bun']; } });
      if (id !== BACK) return 'native:' + id;
    } else if (selected === 'presets') {
      const id = await ui.select({ section: 'Starter presets', title: 'Choose a preset', stage: 1, searchable: true,
        selected: Object.hasOwn(presets, previous) ? previous : 'fullstack', items: starterPresets,
        details: id => overview(resolvePlan(presets[id]).stack) });
      if (id !== BACK) return id;
    } else return selected;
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
  let starter;
  let name = destination ? validateName(basename(resolve(destination))) : '';
  let stack;
  let reviewChoice = 'finish';
  const command = recipe => recipeCommand(recipe, { destination: destination || recipe.name, action: planning ? 'plan' : 'create', install });
  const ui = openTerminal({ title: planning ? 'Recipe planner' : 'Project builder' });
  try {
    while (true) {
      if (step === 'starter') {
        starter = await chooseStarter(ui, personal, starter);
        stack = resolvePlan({ ...recipes[starter], name: name || 'my-app' }).stack;
        reviewChoice = 'finish';
        step = destination ? (starter === 'custom' ? 'guided' : 'review') : 'name';
      }
      if (step === 'name') {
        const answer = await ui.text({ section: 'Project', title: 'Name your project', stage: 1, initial: name, placeholder: 'my-app',
          hint: 'Use lowercase letters, digits and hyphens. This becomes the directory name.',
          validate: value => { validateName(value); checkName(value); } });
        if (answer === BACK) { step = 'starter'; continue; }
        name = answer;
        stack = { ...stack, name };
        step = starter === 'custom' ? 'guided' : 'review';
      }
      if (starter.startsWith('native:')) {
        const id = starter.slice('native:'.length);
        let component = 'none';
        if (id === 'tanstack-start') {
          component = await ui.select({ section: 'TanStack Start', title: 'UI components', stage: 2,
            items: choices.ui.map(value => ({ value, label: names[value] })), selected: component });
          if (component === BACK) { step = 'starter'; continue; }
        }
        const manager = await ui.select({ section: 'Official starters', title: 'Package manager', selected: 'npm',
          items: choices.pm.map(value => ({ value, label: value })) });
        if (manager === BACK) { step = 'starter'; continue; }
        const native = nativePlan(id, destination || name, component, manager);
        while (true) {
          const items = [{ value: 'finish', label: planning ? 'Print plan' : install ? 'Create and install' : 'Create project' },
            { value: 'command', label: 'Inspect generator', hint: 'Read the upstream command and destination.' }];
          if (!planning) items.push({ value: 'install', label: 'Install dependencies   ' + (install ? 'On' : 'Off'),
            hint: 'Install with ' + manager + ' after generation.' });
          items.push({ value: 'back', label: 'Back to starters' });
          const action = await ui.select({ section: native.title, title: 'Review official starter', stage: 4, items, selected: 'finish',
            command: () => ['scaffold-kit native', planning ? 'plan' : 'create', id, shellWord(native.destination),
              ...(manager === 'npm' ? [] : ['--pm', manager]), ...(component === 'none' ? [] : ['--ui', component]), ...(install && !planning ? ['--install'] : [])].join(' '),
            details: () => [native.destination, native.generator, '', ...native.nextSteps] });
          if (action === 'finish') return { native, install };
          if (action === 'install') install = !install;
          else if (action === 'command') await ui.read({ section: native.title, title: 'Generator command',
            lines: [native.destination, '', native.command.join(' '), '', native.docs] });
          else break;
        }
        step = 'starter';
        continue;
      }
      if (step === 'guided') {
        const guided = await guideStack(ui, stack, command);
        if (guided === BACK) { step = destination ? 'starter' : 'name'; continue; }
        stack = guided;
        step = 'addons';
      }
      if (step === 'addons') {
        const edited = await selectAddons(ui, stack, command);
        if (edited === BACK) { step = 'guided'; continue; }
        stack = edited;
        step = 'review';
      }
      if (step === 'edit') {
        stack = await editStack(ui, stack, command);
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
        { value: 'command', label: 'Show replay command', hint: 'Read the complete shell command to reproduce these selections.' },
        { value: 'recipe', label: 'Inspect recipe', hint: 'Read the full destination, recipe and run commands.' },
      ];
      if (!planning) items.push({ value: 'install', label: 'Install dependencies   ' + (install ? 'On' : 'Off'), hint: 'Toggle the package install after generation.' });
      const choice = await ui.select({ section: 'Review / ' + stack.name, title: 'Review project', stage: 4, items, selected: reviewChoice, command: () => command(stack),
        details: () => [stack.name + '  ·  ' + result.files.length + ' files', result.directory, '', ...overview(stack).slice(1)] });
      if (choice === BACK) { step = destination ? 'starter' : 'name'; continue; }
      if (choice === 'finish') return { project, install };
      if (choice === 'files') await browseFiles(ui, project);
      if (choice === 'command') await ui.read({ section: 'Review / ' + stack.name, title: 'Replay command', lines: [command(stack)] });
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
