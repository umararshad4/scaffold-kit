#!/usr/bin/env node
import { nativeDifferences, nativeManifest, readNativeProject } from './src/native-project.mjs';
import { shellWord } from './src/recipe-command.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { catalogVersion, choices, managers, presets, resolvePlan } from './src/catalog.mjs';
import { createDirectory, diagnose, differences, install, preflight, readConfig } from './src/disk.mjs';
import { devCommand, installSteps } from './src/guide.mjs';
import { personalPreset, presetCommand } from './src/presets.mjs';
import { render } from './src/project.mjs';

const help = `Scaffold Kit

  scaffold-kit                         Open the builder or the current recipe workspace
  scaffold-kit create [dir] [options]   Generate the project and its guide
  scaffold-kit plan [dir] [options]     Preview the recipe and every generated file
  scaffold-kit list [--json]            Explore the catalog and presets

Existing projects
  manage [dir]                          Open the interactive project workspace
  install [dir]                         Install or retry from stackkit.json
  doctor [dir] [--json]                 Check tools, dependencies and lockfiles
  diff [dir] [--json]                   Find changed or missing recipe files
  add <integration> [dir]             Preview an integration from scaffold-kit list. Use --apply to write.
  upgrade [dir]                         Preview a catalog upgrade. Use --apply to write it.
  Add --json to add or upgrade for machine-readable file diffs.

Release setup and reusable stacks
  release [dir] [--policy tags|release-please|changesets] [--apply] [--json]
  preset save <new-file> [project-dir]  Export a catalog-pinned recipe without its name
  preset use <file> | show | clear      Manage the personal starter in the builder
  plan [dir] --config <file>            Replay a team recipe with optional overrides

Official starters
  native list                           List upstream generators
  native plan|create <id> <new-dir>      Next.js, Nuxt, Astro, TanStack Start, SvelteKit, React Router,
                                        SolidStart, NestJS or Elysia through its official generator

Custom packs
  pack init <new-dir>                   Start a pack of your own files, scripts and dependencies
  pack check <pack-dir>                 Validate a pack and list what it writes
  add <pack-dir> [dir]                  Preview a pack on a project. Use --apply to write it.
  create <dir> --pack <pack-dir>        Include one or more packs at creation

Recipe options for create and plan
  --mode frontend|backend|fullstack     --frontend react|vue|svelte|preact|solid|vanilla|none
  --backend fastify|express|hono|fastapi|none      --pm npm|pnpm|yarn|bun
  --release none|tags|release-please|changesets
  --language javascript|typescript      --router none|react-router|tanstack-router
  --ui none|base-ui|radix|shadcn-base|shadcn-radix     --runtime node|bun
  --architecture single|workspace|microfrontend   --structure feature|layered
  --database none|sqlite|postgres       --orm none|drizzle|sqlalchemy
  --style css|tailwind                  --sync none|yjs       --auth none|bearer|session
  --deploy none|docker|netlify|render|vercel|cloudflare|fly|railway   --ci / --no-ci
  --query none|tanstack-query           --payments none|stripe|polar          --preset <name>
  --lint none|biome|eslint|oxlint|ruff  --testing none|vitest     --git (create only)
  --hooks none|husky|lefthook|pre-commit                --license none|mit|apache-2.0|isc
  --updates none|renovate|dependabot
  --extras <list>  Comma-separated: turborepo, editorconfig, vscode, nvmrc, devcontainer,
                   commitlint, coverage, mypy, community, codeowners, codeql, gitleaks
  --catalog-version <id>     Replay a supported revision
  --config <recipe.json>                --name <slug>        --json
  --wizard (interactive)                --yes (defaults)     --install (create only)
  Aliases: --package-manager for --pm, --db for --database, monorepo for workspace.

Examples
  scaffold-kit create my-app --wizard
  scaffold-kit plan portal --preset python-web --pm yarn --json
  scaffold-kit create api --mode backend --backend hono --db postgres --orm drizzle --ci

Use arrows and Enter to choose, Left or Shift+Tab to go back, and Esc to cancel.
Planning and file generation run offline. Installation and native generators fetch packages.`;
const control = ['git', 'preset', 'config', 'json', 'yes', 'wizard', 'install', 'pack'];
const options = Object.fromEntries([...Object.keys(choices), 'extras', 'name', 'preset', 'config', 'db', 'package-manager', 'catalog-version'].map(key => [key, { type: 'string' }]));
options.pack = { type: 'string', multiple: true };
for (const key of ['ci', 'json', 'yes', 'wizard', 'install', 'git']) options[key] = { type: 'boolean' };
const pretty = value => JSON.stringify(value, null, 2);

async function main(args) {
  const tty = process.stdin.isTTY && process.stdout.isTTY;
  if (!args.length && tty) args = (existsSync('stackkit.json') || existsSync(nativeManifest)) ? ['manage'] : ['create', '--wizard'];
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
  if (cmd === 'preset') return presetCommand(rest);
  if (cmd === 'release') {
    const { releaseCommand } = await import('./src/releases.mjs');
    return releaseCommand(rest);
  }
  if (cmd === 'manage') {
    const { manageCommand } = await import('./src/manage.mjs');
    return manageCommand(rest);
  }
  if (cmd === 'pack') {
    const { packCommand } = await import('./src/packs.mjs');
    return packCommand(rest);
  }
  if (cmd === 'add' && rest[0] && !rest[0].startsWith('-')) {
    const { isPackDirectory, packChange } = await import('./src/packs.mjs');
    if (isPackDirectory(rest[0])) {
      const { positionals, values: flags } = parseArgs({ args: rest, allowPositionals: true, options: { apply: { type: 'boolean' }, json: { type: 'boolean' } } });
      if (positionals.length > 2) throw Error('Usage: scaffold-kit add <pack-dir> [project-dir] [--apply] [--json]');
      const result = packChange(positionals[1] ?? '.', positionals[0], { apply: flags.apply });
      if (flags.json) console.log(pretty(result));
      else {
        for (const change of result.changes) console.log(change.diff);
        for (const conflict of result.conflicts) console.log('CONFLICT ' + conflict.file + ' — ' + conflict.reason);
        console.log(!result.changes.length && !result.conflicts.length ? 'Pack ' + result.pack + ' ' + result.version + ' is already applied.'
          : result.conflicts.length ? 'Resolve the conflicts above, then preview again.'
            : result.applied ? 'Applied pack ' + result.pack + ' ' + result.version + '. Run your install command if package.json changed.' + (result.notes.length ? '\n' + result.notes.join('\n') : '')
              : 'Preview only. Repeat with --apply to write ' + result.changes.length + ' file(s).');
      }
      if (result.conflicts.length) process.exitCode = 1;
      return;
    }
  }
  if (cmd === 'add' || cmd === 'upgrade') {
    const { addCommand } = await import('./src/add.mjs');
    return addCommand(rest, cmd === 'upgrade');
  }
  const { values, positionals } = parseArgs({ args: rest, options, allowNegative: true, allowPositionals: true });
  if (positionals.length > 1 || (cmd === 'list' && positionals.length)) throw Error('Expected at most one project directory.');
  if (!['plan', 'create', 'list', 'install', 'doctor', 'diff'].includes(cmd)) throw Error('Unknown command ' + cmd + '. Run --help.');
  const creating = cmd === 'plan' || cmd === 'create';
  if (!creating && Object.keys(values).some(k => k !== 'json')) throw Error(cmd + ' reads the saved stack. Only --json is accepted.');
  if (values.git && cmd !== 'create') throw Error('--git requires create.');
  if (values.install && cmd !== 'create') throw Error('--install is available on create. Planning never installs dependencies.');
  if (cmd === 'list') {
    const { directory, directoryLines } = await import('./src/directory.mjs');
    if (values.json) console.log(pretty({ catalogVersion, choices, managers, presets, categories: directory }));
    else console.log(directory.map(group => [group.title.toUpperCase(), ...directoryLines(group)].join('\n')).join('\n'));
    return;
  }
  if (!creating) {
    const dir = resolve(positionals[0] ?? '.');
    const native = readNativeProject(dir);
    const p = native || resolvePlan(readConfig(join(dir, 'stackkit.json')));
    if (cmd === 'install') {
      const launcher = install(p, dir);
      const start = native ? native.start : devCommand(p, launcher);
      console.log(values.json ? pretty({ directory: dir, installed: true, start }) : 'Installed. Start with: ' + start);
      return;
    }
    if (cmd === 'doctor') {
      const checks = diagnose(p, dir);
      console.log(values.json ? pretty(checks) : checks.map(c => (c.ok ? 'OK    ' : 'CHECK ') + c.item + ' — ' + c.detail).join('\n'));
      if (checks.some(c => !c.ok)) process.exitCode = 1;
      return;
    }
    const drift = native ? nativeDifferences(dir, native) : differences(dir, render(p));
    console.log(values.json ? pretty(drift) : drift.length ? drift.map(d => d.state + '  ' + d.file).join('\n') : 'Recipe-owned files match this catalog.');
    if (drift.length) process.exitCode = 1;
    return;
  }
  if (values.preset && values.preset !== 'personal' && !Object.hasOwn(presets, values.preset)) throw Error('Unknown preset. Choose ' + Object.keys(presets).join(', ') + '.');
  for (const [alias, key] of [['catalog-version', 'catalogVersion'], ['db', 'database'], ['package-manager', 'pm']]) {
    if (values[alias] === undefined) continue;
    if (values[key] !== undefined) throw Error('Choose one of --' + alias + ' and --' + key + '.');
    values[key] = values[alias];
    delete values[alias];
  }
  if (values.architecture === 'monorepo') values.architecture = 'workspace';
  const explicit = Object.fromEntries(Object.entries(values).filter(([key]) => !control.includes(key)));
  const starter = values.preset === 'personal' ? personalPreset() : presets[values.preset];
  if (values.preset === 'personal' && !starter) throw Error('Save a personal default with preset use <file>.');
  const configured = values.config !== undefined;
  const interactive = values.wizard || (cmd === 'create' && !Object.keys(values).length && process.stdin.isTTY && process.stdout.isTTY);
  if (values.wizard && (configured || values.json || values.yes || values.preset || Object.keys(explicit).length))
    throw Error('Use --wizard alone or supply your recipe with flags.');
  const base = configured ? readConfig(resolve(values.config), { allowPreview: true }) : {};
  const chosen = positionals[0] ?? explicit.name ?? base.name;
  const checkName = name => { if (cmd === 'create') preflight(resolve(name)); };
  if (interactive && chosen) checkName(chosen);
  function prepare(input) {
    const dir = resolve(positionals[0] ?? input.name ?? 'my-app');
    const p = resolvePlan({ ...input, name: input.name ?? basename(dir) });
    const files = render(p);
    const result = { stack: p.stack, directory: dir, files: Object.keys(files).sort(), install: installSteps(p), start: devCommand(p) };
    return { dir, p, files, result };
  }

  let project;
  let installRequested = Boolean(values.install);
  if (interactive) {
    const { wizard } = await import('./src/wizard.mjs');
    const selection = await wizard({ destination: chosen, planning: cmd === 'plan', install: installRequested, checkName, prepare });
    if (!selection) { console.error('Cancelled.'); process.exitCode = 130; return; }
    if (selection.native) {
      const { nativeCommand } = await import('./src/native.mjs');
      return nativeCommand([cmd, selection.native.id, selection.native.destination,
        '--pm', selection.native.packageManager,
        ...(selection.native.ui ? ['--ui', selection.native.ui] : []),
        ...(selection.install ? ['--install'] : [])]);
    }
    project = selection.project;
    installRequested = selection.install;
  } else {
    const settings = { ...starter, ...base };
    if ((explicit.ui && explicit.ui !== 'none') || (explicit.router && explicit.router !== 'none')) {
      delete settings.language;
      if (explicit.ui?.startsWith('shadcn-')) delete settings.style;
    }
    project = prepare({ ...settings, ...explicit });
    if (configured || values.preset === 'personal') {
      const before = resolvePlan({ ...starter, ...base }).stack;
      project.result.overrides = Object.entries(project.p.stack).filter(([key, value]) => key !== 'name' && !isDeepStrictEqual(before[key], value))
        .map(([field, to]) => ({ field, from: before[field] ?? null, to }));
      for (const field of Object.keys(before)) {
        if (!Object.hasOwn(project.p.stack, field)) project.result.overrides.push({ field, from: before[field], to: null });
      }
    }
  }
  const { dir, p, files, result } = project;
  if (values.pack?.length) {
    const { overlayPacks } = await import('./src/packs.mjs');
    overlayPacks(p, files, values.pack);
    result.files = Object.keys(files).sort();
  }
  if (cmd === 'plan') {
    console.log(values.json ? pretty(result) :
      [p.name + ' · ' + p.mode + ' · ' + p.architecture, pretty(p.stack), ...(result.overrides?.length ? ['Preset overrides', pretty(result.overrides)] : []), '', ...result.files, '', 'Install: ' + result.install.join(' then '), 'Start: ' + result.start].join('\n'));
    return;
  }
  if (values.git) execFileSync('git', ['--version'], { stdio: 'ignore' });
  createDirectory(dir, files);
  if (values.git) execFileSync('git', ['init', '--quiet'], { cwd: dir });
  if (installRequested) result.start = devCommand(p, install(p, dir));
  if (values.json) console.log(pretty(result));
  else {
    const lines = ['Created ' + dir + ' (' + result.files.length + ' files).', 'Open ' + join(dir, 'README.md') + '.', '', 'Next steps', 'cd ' + shellWord(dir)];
    if (!installRequested) lines.push(...result.install);
    lines.push(result.start);
    console.log(lines.join('\n'));
  }
}

try { await main(process.argv.slice(2)); }
catch (error) { console.error('scaffold-kit: ' + error.message); process.exitCode = 1; }
