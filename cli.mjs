#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { catalogVersion, choices, managers, presets, resolvePlan } from './src/catalog.mjs';
import { createDirectory, diagnose, differences, install, preflight, readConfig } from './src/disk.mjs';
import { devCommand, installSteps } from './src/guide.mjs';
import { render } from './src/project.mjs';
import { wizard } from './src/wizard.mjs';

const help = `Scaffold Kit    local project generator

  node cli.mjs create [new-directory] [options]    Generate a project and its guide
  node cli.mjs plan   [new-directory] [options]    Preview the recipe and every file
  scaffold-kit upgrade [dir] [--apply] [--json]              Preview or apply a catalog upgrade
  scaffold-kit add tailwind|sqlite [dir] [--apply] [--json]  Preview or apply a recipe addition
  node cli.mjs list [--json]                       List choices and named presets
  node cli.mjs install [directory]                 Install or retry from stackkit.json
  node cli.mjs doctor  [directory] [--json]        Check local tools, dependencies and locks
  node cli.mjs diff    [directory] [--json]        Compare recipe-owned files with this release
  node cli.mjs native list                         Explore official upstream generators
  node cli.mjs native plan|create <id> <new-dir>    Next, Nuxt, Astro or Nest with npm

  --mode frontend|backend|fullstack    --frontend react|vue|svelte|preact|solid|vanilla|none
  --backend fastify|express|hono|fastapi|none      --pm npm|pnpm|yarn|bun
  --architecture single|workspace|microfrontend   --structure feature|layered
  --package-manager is an alias for --pm; monorepo is an alias for workspace.
  --style css|tailwind                 --database none|sqlite|postgres  (also --db)
  --orm none|drizzle|sqlalchemy        --sync none|yjs       --auth none|bearer
  --deploy none|docker|netlify|render  --ci / --no-ci        --preset <name>
  --config <recipe.json>               --name <slug>         --json
  --wizard (interactive)               --yes (defaults)      --install (create only)

Examples
  node cli.mjs create my-app
  node cli.mjs plan portal --preset python-web --pm yarn --json
  node cli.mjs create api --mode backend --backend hono --db postgres --orm drizzle --ci

create without flags opens a short wizard in a terminal. Flags or --yes use defaults.
Planning and file generation run offline. Installation and native generators access upstream packages.`;
const control = ['preset', 'config', 'json', 'yes', 'wizard', 'install'];
const options = Object.fromEntries([...Object.keys(choices), 'name', 'preset', 'config', 'db', 'package-manager'].map(key => [key, { type: 'string' }]));
for (const key of ['ci', 'json', 'yes', 'wizard', 'install']) options[key] = { type: 'boolean' };
const pretty = value => JSON.stringify(value, null, 2);

async function main(args) {
  const [cmd, ...rest] = args;
  if (cmd === '--version' && !rest.length) {
    console.log(JSON.parse(readFileSync(new URL('./package.json', import.meta.url))).version);
    return;
  }
  if (cmd === 'native') {
    const { nativeCommand } = await import('./src/native.mjs');
    await nativeCommand(rest);
    return;
  }
  if (!cmd || ['help', '--help', '-h'].includes(cmd) || rest.includes('--help')) { console.log(help); return; }
  if (cmd === 'add' || cmd === 'upgrade') {
    const { addCommand } = await import('./src/add.mjs');
    return addCommand(rest, cmd === 'upgrade');
  }
  const { values, positionals } = parseArgs({ args: rest, options, allowNegative: true, allowPositionals: true });
  if (positionals.length > 1 || (cmd === 'list' && positionals.length)) throw Error('Expected at most one project directory.');
  if (!['plan', 'create', 'list', 'install', 'doctor', 'diff'].includes(cmd)) throw Error('Unknown command ' + cmd + '. Run --help.');
  const creating = cmd === 'plan' || cmd === 'create';
  if (!creating && Object.keys(values).some(k => k !== 'json')) throw Error(cmd + ' reads the saved stack. Only --json is accepted.');
  if (values.install && cmd !== 'create') throw Error('--install is available on create. Planning never installs dependencies.');
  if (cmd === 'list') {
    if (values.json) console.log(pretty({ catalogVersion, choices, managers, presets }));
    else console.log(Object.entries(choices).map(([key, v]) => key.padEnd(14) + v.join(', ')).join('\n') +
      '\n\nPresets       ' + Object.keys(presets).join(', ') + '\n\nStandalone Python uses uv. Use plan to check a combination.');
    return;
  }
  if (!creating) {
    const dir = resolve(positionals[0] ?? '.');
    const p = resolvePlan(readConfig(join(dir, 'stackkit.json')));
    if (cmd === 'install') {
      const start = devCommand(p, install(p, dir));
      console.log(values.json ? pretty({ directory: dir, installed: true, start }) : 'Installed. Start with: ' + start);
      return;
    }
    if (cmd === 'doctor') {
      const checks = diagnose(p, dir);
      console.log(values.json ? pretty(checks) : checks.map(c => (c.ok ? 'OK    ' : 'CHECK ') + c.item + ' — ' + c.detail).join('\n'));
      if (checks.some(c => !c.ok)) process.exitCode = 1;
      return;
    }
    const drift = differences(dir, render(p));
    console.log(values.json ? pretty(drift) : drift.length ? drift.map(d => d.state + '  ' + d.file).join('\n') : 'Recipe-owned files match this catalog.');
    if (drift.length) process.exitCode = 1;
    return;
  }
  if (values.preset && !Object.hasOwn(presets, values.preset)) throw Error('Unknown preset. Choose ' + Object.keys(presets).join(', ') + '.');
  for (const [alias, key] of [['db', 'database'], ['package-manager', 'pm']]) {
    if (values[alias] === undefined) continue;
    if (values[key] !== undefined) throw Error('Choose one of --' + alias + ' and --' + key + '.');
    values[key] = values[alias];
    delete values[alias];
  }
  if (values.architecture === 'monorepo') values.architecture = 'workspace';
  const explicit = Object.fromEntries(Object.entries(values).filter(([key]) => !control.includes(key)));
  const configured = values.config !== undefined;
  const interactive = values.wizard || (cmd === 'create' && !Object.keys(values).length && process.stdin.isTTY && process.stdout.isTTY);
  if (values.wizard && (configured || values.json || values.yes || values.preset || Object.keys(explicit).length))
    throw Error('Use --wizard alone or supply your recipe with flags.');
  const base = configured ? readConfig(resolve(values.config), { allowPreview: true }) : {};
  const chosen = positionals[0] ?? explicit.name ?? base.name;
  const checkName = name => { if (cmd === 'create') preflight(resolve(name)); };
  if (interactive && chosen) checkName(chosen);
  const input = { ...presets[values.preset], ...base,
    ...(interactive ? await wizard({ askName: !chosen, checkName }) : {}), ...explicit };
  const dir = resolve(positionals[0] ?? input.name ?? 'my-app');
  const p = resolvePlan({ ...input, name: input.name ?? basename(dir) });
  const files = render(p);
  const result = { stack: p.stack, directory: dir, files: Object.keys(files).sort(), install: installSteps(p), start: devCommand(p) };
  if (cmd === 'plan') {
    console.log(values.json ? pretty(result) :
      [p.name + ' · ' + p.mode + ' · ' + p.architecture, pretty(p.stack), '', ...result.files, '', 'Install: ' + result.install.join(' then '), 'Start: ' + result.start].join('\n'));
    return;
  }
  createDirectory(dir, files);
  if (values.install) result.start = devCommand(p, install(p, dir));
  if (values.json) console.log(pretty(result));
  else {
    const lines = ['Created ' + dir + ' (' + result.files.length + ' files).', 'Open ' + join(dir, 'README.md') + '.', '', 'From the project directory:'];
    if (!values.install) lines.push(...result.install);
    lines.push(result.start);
    console.log(lines.join('\n'));
  }
}

try { await main(process.argv.slice(2)); }
catch (error) { console.error('scaffold-kit: ' + error.message); process.exitCode = 1; }
