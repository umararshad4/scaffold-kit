import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { addHonoClient, apiFiles } from './api.mjs';
import { webFiles } from './web.mjs';
import { operationsFiles } from './operations.mjs';
import { managers, nodeRange } from './catalog.mjs';
import { newProjectReleaseFiles } from './releases.mjs';
import { addPythonContract } from './contracts.mjs';
import { addMigrations } from './migrations.mjs';
import { addUserAuth } from './user-auth.mjs';
import { addTooling } from './tooling.mjs';
import { guide } from './guide.mjs';

const json = value => JSON.stringify(value, null, 2) + '\n';

function workspace(plan) {
  const js = directory => ({ directory, dev: ['$manager', 'run', 'dev'], build: ['$manager', 'run', 'build'] });
  const units = {};
  if (plan.hasWeb) units.web = js(plan.webDir);
  if (plan.remoteDir) units.remote = js(plan.remoteDir);
  if (plan.hasApi) {
    units.api = plan.python ? {
      directory: plan.apiDir,
      dev: ['uv', 'run', 'uvicorn', 'main:app', '--reload', '--host', '127.0.0.1', '--port', '$apiPort'],
      build: ['uv', 'run', 'python', '-m', 'compileall', '-q', 'main.py', 'app'],
      test: ['uv', 'run', 'python', '-m', 'unittest', 'discover', '-s', 'tests'],
    } : { ...js(plan.apiDir), test: ['$manager', 'run', 'test'] };
  }
  const workspaces = Object.entries(units).filter(([key]) => !(key === 'api' && plan.python)).map(([, u]) => u.directory);
  const scripts = { dev: 'node tools/workspace.mjs dev', build: 'node tools/workspace.mjs build' };
  if (plan.hasApi) scripts.test = 'node tools/workspace.mjs test';
  for (const key of Object.keys(units)) scripts['dev:' + key] = 'node tools/workspace.mjs dev ' + key;
  const runner = readFileSync(new URL('../templates/workspace.mjs', import.meta.url), 'utf8');
  const files = {
    'package.json': json({ name: plan.name, private: true, type: 'module', workspaces, scripts }),
    'tools/workspace.mjs': runner.replace('__UNITS__', JSON.stringify(units, null, 2)).replace('__PM__', JSON.stringify(plan.pm)),
  };
  if (plan.pm === 'pnpm') files['pnpm-workspace.yaml'] = 'packages:\n' + workspaces.map(path => '  - ' + path + '\n').join('');
  return files;
}

export function render(plan) {
  const files = {};
  for (const recipe of [webFiles(plan), apiFiles(plan), operationsFiles(plan), plan.architecture === 'single' ? {} : workspace(plan)]) {
    for (const [file, body] of Object.entries(recipe)) {
      if (Object.hasOwn(files, file)) throw Error('Two recipes own ' + file);
      if (typeof body !== 'string' || posix.normalize(file) !== file || file.startsWith('/') || file.startsWith('../') || /[\\:\0]/.test(file))
        throw Error('Invalid recipe file: ' + file);
      files[file] = body;
    }
  }
  addPythonContract(plan, files);
  addHonoClient(plan, files);
  addUserAuth(plan, files);
  addTooling(plan, files);
  addMigrations(plan, files);
  if (plan.hasJs) {
    const root = JSON.parse(files['package.json']);
    root.packageManager = plan.pm + '@' + managers[plan.pm].version;
    root.engines = { ...root.engines, node: nodeRange };
    files['package.json'] = json(root);
    if (plan.pm === 'yarn') files['.yarnrc.yml'] = 'nodeLinker: node-modules\n';
    // Yarn normalizes dependency maps on install. Emit their final order so a
    // freshly installed project still matches its recorded recipe byte for byte.
    for (const file of Object.keys(files).filter(f => posix.basename(f) === 'package.json')) {
      const pkg = JSON.parse(files[file]);
      if (plan.release === 'changesets') pkg.version ??= '0.1.0';
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        if (pkg[field]) pkg[field] = Object.fromEntries(Object.keys(pkg[field]).sort().map(key => [key, pkg[field][key]]));
      }
      files[file] = json(pkg);
    }
  }
  files['.gitignore'] = [
    'node_modules/', 'dist/', '.vite/', '.yarn/install-state.gz', '.yarn/unplugged/', '.pnpm-store/',
    '.venv/', '__pycache__/', '*.pyc', '.env', '.env.*', '!.env.example', '*.sqlite', '*.sqlite-*',
    '*.db', '*.db-*', '.DS_Store', '',
  ].join('\n');
  files['stackkit.json'] = json(plan.stack);
  files['README.md'] = guide(plan);
  if (plan.release && plan.release !== 'none') Object.assign(files, newProjectReleaseFiles(files, plan.release));
  return files;
}
