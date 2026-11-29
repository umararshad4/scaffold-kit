import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { choices, managers, resolvePlan } from './catalog.mjs';
import { createDirectory, install } from './disk.mjs';

import { nativeManifest, nativeSnapshot } from './native-project.mjs';

const run = promisify(execFile);
const astroRevision = '9316455080e4abebd3ccf5d688cc3898e5a68e46';
const nuxtRevision = 'd4367031fe43d93d4e2a339f73b519ec35e78b38';
const reactRouterTemplate = 'https://github.com/remix-run/react-router-templates/tree/338a991a4c4d2474ea8d3699cfcd5a77a27c9424/default';

// Each adapter is a fixed first-party invocation. Local recipe options have a different contract.
const adapters = {
  next: {
    category: 'frontend', title: 'Next.js · TypeScript App Router', generator: 'create-next-app@16.4.6',
    bin: 'create-next-app', entry: 'src/app/page.tsx', dev: 'dev',
    docs: 'https://nextjs.org/docs/app/api-reference/cli/create-next-app',
    flags: ['--ts', '--app', '--src-dir', '--eslint', '--no-tailwind', '--no-agents-md',
      '--no-agent-feedback', '--use-npm', '--yes', '--disable-git', '--skip-install'],
  },
  astro: {
    category: 'frontend', title: 'Astro · minimal site', generator: 'create-astro@5.3.2',
    bin: 'create-astro', entry: 'src/pages/index.astro', dev: 'dev',
    docs: 'https://docs.astro.build/en/install-and-setup/',
    template: 'https://github.com/withastro/astro/tree/' + astroRevision,
    flags: ['--template', 'github:withastro/astro#' + astroRevision, '--no-install', '--no-git',
      '--no-ai', '--yes', '--skip-houston'],
  },
  nest: {
    category: 'backend', title: 'NestJS · TypeScript API', generator: '@nestjs/cli@12.0.15',
    bin: 'nest', prefix: ['new'], entry: 'src/main.ts', dev: 'start:dev',
    docs: 'https://docs.nestjs.com/cli/usages',
    flags: ['--language', 'TypeScript', '--type', 'esm', '--strict', '--package-manager', 'npm',
      '--skip-install', '--skip-git', '--no-interactive', '--no-observe', '--skip-skills'],
  },
  nuxt: {
    category: 'frontend', title: 'Nuxt · Vue application', generator: 'create-nuxt@4.1.0',
    bin: 'create-nuxt', entry: 'app/app.vue', dev: 'dev',
    docs: 'https://nuxt.com/docs/4.x/api/commands/init',
    template: 'https://github.com/nuxt/starter/tree/' + nuxtRevision,
    flags: ['--template', 'github:nuxt/starter#' + nuxtRevision, '--packageManager', 'npm',
      '--no-gitInit', '--no-install', '--no-modules'],
  },
  'tanstack-start': {
    category: 'frontend', title: 'TanStack Start · React SSR on Cloudflare Workers', generator: '@tanstack/cli@0.72.16',
    bin: 'tanstack', prefix: ['create'], entry: 'src/router.tsx', dev: 'dev',
    docs: 'https://tanstack.com/start/latest/docs/framework/react/overview',
    flags: ['--framework', 'React', '--build-tool', 'vite', '--package-manager', 'npm', '--deployment', 'cloudflare',
      '--no-install', '--no-git', '--no-toolchain', '--no-intent', '--no-examples', '--non-interactive'],
  },
  sveltekit: {
    category: 'frontend', title: 'SvelteKit · minimal TypeScript app', generator: 'sv@1.4.0',
    bin: 'sv', prefix: ['create'], entry: 'src/routes/+page.svelte', dev: 'dev',
    docs: 'https://svelte.dev/docs/cli/sv-create',
    flags: ['--template', 'minimal', '--types', 'ts', '--no-add-ons', '--no-install'],
  },
  'react-router': {
    category: 'frontend', title: 'React Router · framework mode', generator: 'create-react-router@8.5.1',
    bin: 'create-react-router', entry: 'app/root.tsx', dev: 'dev',
    docs: 'https://reactrouter.com/start/framework/installation',
    template: reactRouterTemplate,
    flags: ['--template', reactRouterTemplate, '--package-manager', 'npm', '--no-install', '--no-git-init',
      '--no-agent-skills', '--no-motion', '--yes'],
  },
  // create-solid always fetches the newest solidjs/templates commit; it has no revision option.
  'solid-start': {
    category: 'frontend', title: 'SolidStart · basic TypeScript app', generator: 'create-solid@0.12.0',
    bin: 'create-solid', entry: 'src/app.tsx', dev: 'dev', rename: true,
    docs: 'https://docs.solidjs.com/solid-start/getting-started',
    flags: ['--template', 'basic', '--solidstart', '--v2', '--ts'],
  },

  elysia: {
    category: 'backend', title: 'Elysia · Bun API', generator: 'create-elysia@0.1.0',
    bin: 'create-elysia', entry: 'main.ts', dev: 'start',
    docs: 'https://elysiajs.com/quick-start.html',
    flags: ['--template', 'bun'],
  },
};
const usage = [
  'scaffold-kit native list [--json]',
  'scaffold-kit native plan <id> <new-directory> [--pm npm|pnpm|yarn|bun] [--ui <choice>] [--json]',
  'scaffold-kit native create <id> <new-directory> [--pm npm|pnpm|yarn|bun] [--ui <choice>] [--install] [--json]',
  'Starters: ' + Object.keys(adapters).join(', ') + '. Component choices apply to tanstack-start.',
].join('\n');

function describe(id) {
  const { category, title, generator, entry, docs, template } = adapters[id];
  return { id, category, title, generator, entry, docs, ...(template ? { template } : {}) };
}

export const nativeStarters = Object.keys(adapters).map(describe);

export function nativePlan(id, destination, ui = 'none', pm = 'npm') {
  const directory = resolve(destination);
  const name = basename(directory);
  resolvePlan({ name }); // Share the portable project-name rules with composable recipes.
  const adapter = adapters[id];
  if (!Object.hasOwn(adapters, id)) throw Error('Unknown native starter.');
  if (!choices.ui.includes(ui) || (ui !== 'none' && id !== 'tanstack-start')) throw Error('Native component options require TanStack Start and a supported --ui value.');
  if (!Object.hasOwn(managers, pm)) throw Error('Choose npm, pnpm, yarn or bun.');
  const flags = adapter.flags.map(flag => flag === 'npm' ? pm : flag === '--use-npm' ? '--use-' + pm : flag);
  return {
    ...describe(id), destination: directory, packageManager: pm,
    ...(id === 'tanstack-start' && { ui, example: '/status', runtime: 'Cloudflare Workers (local preview)' }),
    command: ['npm', 'exec', '--yes', '--package=' + adapter.generator, '--', adapter.bin,
      ...(adapter.prefix || []), name, ...flags],
    readme: 'README.md', nextSteps: [pm + ' install', pm + ' run ' + adapter.dev],
    guide: 'The upstream starter supplies the README, configuration and dependency versions. Commit the lockfile after installing. Use scaffold-kit diff, doctor or install with the saved native project.',
  };
}

function checkDestination(destination) {
  if (!statSync(dirname(destination), { throwIfNoEntry: false })?.isDirectory()) {
    throw Error('Destination parent must be an existing directory: ' + dirname(destination));
  }
  if (lstatSync(destination, { throwIfNoEntry: false })) {
    throw Error('Destination already exists: ' + destination + '. Choose a new directory.');
  }
}

function npmLauncher() {
  // Invoking npm-cli.js with the current Node works even when Windows exposes only npm.cmd.
  const nodeDir = dirname(process.execPath);
  const candidates = [
    join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  const pathValue = process.env.PATH || '';
  if (process.platform === 'win32') {
    for (const dir of pathValue.split(delimiter)) candidates.push(join(dir, 'node_modules/npm/bin/npm-cli.js'));
  }
  const cli = candidates.find(file => existsSync(file));
  if (cli) return [process.execPath, cli];
  if (process.platform === 'win32') throw Error('Native starters need Node with npm installed.');
  return ['npm'];
}

function generatorEnvironment(profile) {
  const env = {};
  for (const key of ['PATH', 'SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'TMPDIR', 'TEMP', 'TMP',
    'LANG', 'LC_ALL', 'http_proxy', 'https_proxy', 'no_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY',
    'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const cache = process.platform === 'win32' && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'npm-cache') : join(homedir(), '.npm');
  // Some first-party CLIs save prompt preferences, even with --yes. Give the child a private profile.
  return {
    ...env, HOME: profile, USERPROFILE: profile, APPDATA: profile, LOCALAPPDATA: profile,
    XDG_CONFIG_HOME: profile, XDG_CACHE_HOME: profile, XDG_DATA_HOME: profile,
    npm_config_cache: process.env.npm_config_cache || cache,
    npm_config_registry: 'https://registry.npmjs.org/', npm_config_userconfig: join(profile, '.npmrc'),
    npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false',
    CI: '1', NO_COLOR: '1', GIT_TERMINAL_PROMPT: '0', NEXT_TELEMETRY_DISABLED: '1',
    ASTRO_TELEMETRY_DISABLED: '1', NUXT_TELEMETRY_DISABLED: '1',
  };
}

// Copy regular files as bytes. Generated starters can contain binary favicons.
function readStarter(directory, subdir = '', files = Object.create(null)) {
  for (const item of readdirSync(join(directory, subdir), { withFileTypes: true })) {
    const path = subdir ? subdir + '/' + item.name : item.name;
    if (['node_modules', '.git'].includes(item.name)) throw Error('Unexpected upstream output: ' + path);
    if (item.isDirectory()) readStarter(directory, path, files);
    else if (item.isFile()) files[path] = readFileSync(join(directory, path));
    else throw Error('Expected a regular upstream file or directory: ' + path);
  }
  return files;
}

async function createNative(plan) {
  checkDestination(plan.destination);
  const temporary = mkdtempSync(join(tmpdir(), 'scaffold-kit-native-'));
  try {
    const work = join(temporary, 'work');
    const profile = join(temporary, 'profile');
    mkdirSync(work);
    mkdirSync(profile);
    const [executable, ...launcherArgs] = npmLauncher();
    try {
      const child = run(executable, [...launcherArgs, ...plan.command.slice(1)], {
        cwd: work, env: generatorEnvironment(profile), windowsHide: true, maxBuffer: 4 * 1024 * 1024,
        timeout: 240_000, encoding: 'utf8',
      });
      child.child.stdin.end();
      await child;
    } catch (error) {
      const detail = [error.stderr, error.stdout].filter(Boolean).join('\n').trim().slice(-1800);
      throw Error(`${plan.generator} failed (${error.code || error.signal || 'upstream error'}). ${detail || error.message}`);
    }
    const source = join(work, basename(plan.destination));
    if (!lstatSync(source, { throwIfNoEntry: false })?.isDirectory()) throw Error('Upstream returned without creating its starter.');
    const files = readStarter(source);
    const entry = plan.entry;
    if (!files[entry] || !files['README.md'] || !files['package.json']) throw Error('Upstream starter was incomplete.');
    const manifest = JSON.parse(files['package.json']);
    // Some generators name the package after their template. Use the chosen directory name.
    if (adapters[plan.id].rename) manifest.name = basename(plan.destination);
    if (manifest.name !== basename(plan.destination) || !manifest.scripts?.[adapters[plan.id].dev]) {
      throw Error('Upstream starter did not produce the expected project name and development script.');
    }
    const addedFiles = [];
    if (plan.id === 'tanstack-start') {
      function addFile(path, contents) {
        if (Object.hasOwn(files, path)) throw Error('Upstream already owns ' + path);
        files[path] = contents;
        addedFiles.push(path);
      }
      const ui = plan.ui !== 'none';
      if (ui) {
        const { reactUI } = await import('./react.mjs');
        const extra = reactUI({ ui: plan.ui, style: 'tailwind', language: 'typescript' });
        const componentFiles = { ...extra.files };
        componentFiles['UI.md'] = componentFiles['UI.md'].replace('Open the home page', 'Open /status');
        if (componentFiles['components.json']) {
          const config = JSON.parse(componentFiles['components.json']);
          config.tailwind.css = 'src/styles.css';
          componentFiles['components.json'] = JSON.stringify(config, null, 2) + '\n';
        }
        for (const [path, content] of Object.entries(componentFiles)) addFile(path, content);
        for (const key of ['dependencies', 'devDependencies']) {
          manifest[key] = { ...manifest[key], ...extra[key] };
        }
        files['package.json'] = JSON.stringify(manifest, null, 2) + '\n';
        if (extra.theme) {
          const css = files['src/styles.css'].toString();
          const tailwind = '@import "tailwindcss";';
          if (!css.trimStart().startsWith(tailwind)) throw Error('Unexpected upstream Tailwind stylesheet.');
          files['src/styles.css'] = css.replace(tailwind, () => tailwind + '\n' + extra.theme);
        }
      }
      const route = readFileSync(new URL('../templates/native/status.tsx.tpl', import.meta.url), 'utf8');
      addFile('src/routes/status.tsx', route.replace('__UI_IMPORT__', ui ? "import ExampleDialog from '@/components/ExampleDialog'" : '')
        .replace('__UI_COMPONENT__', ui ? '<ExampleDialog />' : ''));
      files['README.md'] += '\n## Scaffold Kit example\n\nInstall dependencies and start the project using the commands below, then open /status. The page renders server data and the refresh button calls a server function. Run `' + plan.packageManager + ' run build` followed by `' + plan.packageManager + ' run preview` to exercise the production Worker locally.\n';
    }
    // Nest couples its ignore-file writer to git initialization. Protect a future first commit.
    if (!files['.gitignore']) {
      files['.gitignore'] = 'node_modules/\ndist/\ncoverage/\n.env\n.env.*\n!.env.example\n*.log\n';
      addedFiles.push('.gitignore');
    }
    manifest.packageManager = plan.packageManager + '@' + managers[plan.packageManager].version;
    files['package.json'] = JSON.stringify(manifest, null, 2) + '\n';
    if (plan.packageManager === 'yarn' && !files['.yarnrc.yml']) files['.yarnrc.yml'] = 'nodeLinker: node-modules\n';
    files['README.md'] += '\n## Start locally\n\n' + plan.nextSteps.map(command => '`' + command + '`').join(' then ') + '.\n';
    files[nativeManifest] = nativeSnapshot(plan, files);
    addedFiles.push(nativeManifest);
    createDirectory(plan.destination, files);
    return { fileCount: Object.keys(files).length, addedFiles };
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

export async function nativeCommand(argv) {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, install: { type: 'boolean' }, pm: { type: 'string' }, ui: { type: 'string' } },
  });
  const [action, framework, destination] = positionals;
  if (values.help || !action) {
    console.log(usage);
    return;
  }
  if (values.install && action !== 'create') throw Error('--install requires native create.');
  if (action === 'list' && positionals.length === 1) {
    if (values.ui !== undefined || values.pm !== undefined) throw Error('--ui and --pm apply to native plan and create.');
    const rows = nativeStarters;
    console.log(values.json ? JSON.stringify(rows, null, 2) : rows.map(row => row.id + '  ' + row.title + '  ' + row.generator).join('\n'));
    return;
  }
  if (!['plan', 'create'].includes(action) || positionals.length !== 3) throw Error(usage);
  const id = framework === 'nextjs' ? 'next' : framework === 'nestjs' ? 'nest' : framework;
  if (!Object.hasOwn(adapters, id)) throw Error('Choose a native framework: ' + Object.keys(adapters).join(', '));
  if (!destination.trim() || ['.', '..'].includes(basename(destination))) throw Error('Choose a new named project directory.');
  const plan = nativePlan(id, destination, values.ui, values.pm);
  if (action === 'create') {
    const message = 'Running ' + plan.generator;
    if (!values.json) console.error(message + '…');
    const started = Date.now();
    const timer = !values.json && process.stderr.isTTY && setInterval(() => {
      process.stderr.write('\r' + message + ' · ' + Math.floor((Date.now() - started) / 1000) + 's ');
    }, 1000);
    try { Object.assign(plan, await createNative(plan)); }
    finally { if (timer) { clearInterval(timer); process.stderr.write('\r\x1b[2K'); } }
    if (values.install) {
      install({ hasJs: true, pm: plan.packageManager, packageManagerVersion: managers[plan.packageManager].version }, plan.destination);
      plan.nextSteps = plan.nextSteps.slice(1);
    }
  }
  if (values.json) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }
  const summary = action === 'create'
    ? `Created ${plan.destination} with ${plan.generator} (${plan.fileCount} files).`
    : `Planned ${plan.title} at ${plan.destination}.\nCommand in a private staging directory:\n  ${plan.command.join(' ')}`;
  const additions = plan.addedFiles?.length ? ['Added ' + plan.addedFiles.join(', ') + '.'] : [];
  const details = plan.id === 'tanstack-start' ? [
    'Runtime: ' + plan.runtime, 'UI: ' + plan.ui, 'Scaffold Kit adds a server function and an example route at ' + plan.example + '.',
  ] : [];
  console.log([summary, ...details, ...additions, '', plan.guide, '', 'From the project directory:', ...plan.nextSteps.map(step => '  ' + step)].join('\n'));
}
