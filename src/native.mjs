import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { resolvePlan } from './catalog.mjs';
import { createDirectory } from './disk.mjs';

const run = promisify(execFile);
const astroRevision = '9316455080e4abebd3ccf5d688cc3898e5a68e46';
const nuxtRevision = 'd4367031fe43d93d4e2a339f73b519ec35e78b38';

// Each adapter is a fixed first-party invocation. Local recipe options have a different contract.
const adapters = {
  next: {
    title: 'Next.js · TypeScript App Router', generator: 'create-next-app@16.4.6',
    bin: 'create-next-app', entry: 'src/app/page.tsx', dev: 'dev',
    docs: 'https://nextjs.org/docs/app/api-reference/cli/create-next-app',
    flags: ['--ts', '--app', '--src-dir', '--eslint', '--no-tailwind', '--no-agents-md',
      '--no-agent-feedback', '--use-npm', '--yes', '--disable-git', '--skip-install'],
  },
  astro: {
    title: 'Astro · minimal site', generator: 'create-astro@5.3.2',
    bin: 'create-astro', entry: 'src/pages/index.astro', dev: 'dev',
    docs: 'https://docs.astro.build/en/install-and-setup/',
    template: 'https://github.com/withastro/astro/tree/' + astroRevision,
    flags: ['--template', 'github:withastro/astro#' + astroRevision, '--no-install', '--no-git',
      '--no-ai', '--yes', '--skip-houston'],
  },
  nest: {
    title: 'NestJS · TypeScript API', generator: '@nestjs/cli@12.0.15',
    bin: 'nest', prefix: ['new'], entry: 'src/main.ts', dev: 'start:dev',
    docs: 'https://docs.nestjs.com/cli/usages',
    flags: ['--language', 'TypeScript', '--type', 'esm', '--strict', '--package-manager', 'npm',
      '--skip-install', '--skip-git', '--no-interactive', '--no-observe', '--skip-skills'],
  },
  nuxt: {
    title: 'Nuxt · Vue application', generator: 'create-nuxt@4.1.0',
    bin: 'create-nuxt', entry: 'app/app.vue', dev: 'dev',
    docs: 'https://nuxt.com/docs/4.x/api/commands/init',
    template: 'https://github.com/nuxt/starter/tree/' + nuxtRevision,
    flags: ['--template', 'github:nuxt/starter#' + nuxtRevision, '--packageManager', 'npm',
      '--no-gitInit', '--no-install', '--no-modules'],
  },
};
const usage = [
  'scaffold-kit native list [--json]',
  'scaffold-kit native plan <next|astro|nest|nuxt> <new-directory> [--json]',
  'scaffold-kit native create <next|astro|nest|nuxt> <new-directory> [--json]',
].join('\n');

function describe(id) {
  const { title, generator, entry, docs, template } = adapters[id];
  return { id, title, generator, entry, docs, ...(template ? { template } : {}) };
}

function planFor(id, destination) {
  const directory = resolve(destination);
  const name = basename(directory);
  resolvePlan({ name }); // Share the portable project-name rules with composable recipes.
  const adapter = adapters[id];
  return {
    ...describe(id), destination: directory, packageManager: 'npm',
    command: ['npm', 'exec', '--yes', '--package=' + adapter.generator, '--', adapter.bin,
      ...(adapter.prefix || []), name, ...adapter.flags],
    readme: 'README.md', nextSteps: ['npm install', 'npm run ' + adapter.dev],
    guide: 'The upstream starter supplies the README, configuration and dependency versions. Commit the lockfile after installing. Scaffold Kit recipe replay and diff apply to projects with stackkit.json.',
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
    const path = join(subdir, item.name);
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
    const entry = join(...plan.entry.split('/'));
    if (!files[entry] || !files['README.md'] || !files['package.json']) throw Error('Upstream starter was incomplete.');
    const manifest = JSON.parse(files['package.json']);
    if (manifest.name !== basename(plan.destination) || !manifest.scripts?.[adapters[plan.id].dev]) {
      throw Error('Upstream starter did not produce the expected project name and development script.');
    }
    const addedFiles = [];
    // Nest couples its ignore-file writer to git initialization. Protect a future first commit.
    if (!files['.gitignore']) {
      files['.gitignore'] = 'node_modules/\ndist/\ncoverage/\n.env\n.env.*\n!.env.example\n*.log\n';
      addedFiles.push('.gitignore');
    }
    createDirectory(plan.destination, files);
    return { fileCount: Object.keys(files).length, addedFiles };
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

export async function nativeCommand(argv) {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, pm: { type: 'string' } },
  });
  const [action, framework, destination] = positionals;
  if (values.help || !action) {
    console.log(usage);
    return;
  }
  if (values.pm !== undefined && values.pm !== 'npm') {
    throw Error('Native starters use npm. The composable create command supports npm, pnpm, Yarn and Bun.');
  }
  if (action === 'list' && positionals.length === 1) {
    const rows = Object.keys(adapters).map(describe);
    console.log(values.json ? JSON.stringify(rows, null, 2) : rows.map(row => row.id + '  ' + row.title + '  ' + row.generator).join('\n'));
    return;
  }
  if (!['plan', 'create'].includes(action) || positionals.length !== 3) throw Error(usage);
  const id = framework === 'nextjs' ? 'next' : framework === 'nestjs' ? 'nest' : framework;
  if (!Object.hasOwn(adapters, id)) throw Error('Choose a native framework: ' + Object.keys(adapters).join(', '));
  if (!destination.trim() || ['.', '..'].includes(basename(destination))) throw Error('Choose a new named project directory.');
  const plan = planFor(id, destination);
  if (action === 'create') {
    if (!values.json) console.error('Running ' + plan.generator + '…');
    Object.assign(plan, await createNative(plan));
  }
  if (values.json) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }
  const summary = action === 'create'
    ? `Created ${plan.destination} with ${plan.generator} (${plan.fileCount} files).`
    : `Planned ${plan.title} at ${plan.destination}.\nCommand in a private staging directory:\n  ${plan.command.join(' ')}`;
  const additions = plan.addedFiles?.length ? ['Added the missing ' + plan.addedFiles.join(', ') + '.'] : [];
  console.log([summary, ...additions, '', plan.guide, '', 'From the project directory:', ...plan.nextSteps.map(step => '  ' + step)].join('\n'));
}
