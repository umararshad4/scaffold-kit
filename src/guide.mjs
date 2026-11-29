import { queryGuideLines } from './query.mjs';
import { toolingGuideLines } from './tooling.mjs';
import { extrasGuideLines } from './extras.mjs';
import { paymentsGuideLines } from './payments.mjs';
import { previousCatalogVersion, atLeast, workbenchRevision, managers } from './catalog.mjs';

export function installSteps(plan) {
  const steps = [];
  if (plan.hasJs) steps.push(plan.pm + ' install');
  if (plan.python) steps.push(plan.apiDir ? 'uv sync --project ' + plan.apiDir : 'uv sync');
  return steps;
}

export function devCommand(plan, launcher = plan.pm) {
  return plan.hasJs ? launcher + ' run dev' : 'uv run uvicorn main:app --reload --host 127.0.0.1 --port 3001';
}

const code = lines => ['~~~sh', ...lines, '~~~'].join('\n');
export function guide(p) {
  const out = ['# ' + p.name, '',
    [p.hasWeb && p.frontend + ' on Vite', p.hasApi && p.backend + ' API', p.database !== 'none' && p.database].filter(Boolean).join(' · '),
    '', '## Start locally', ''];
  if (p.hasJs) out.push('Use Node.js 24.x (24.15 or later) or 26+, with ' + p.pm + ' ' + p.packageManagerVersion + '.');
  if (p.python) out.push('Install uv and a Python version matching the generated pyproject.toml.');
  out.push('', 'Run from this directory. If you created the project with --install, skip the installation lines.', '',
    code([...installSteps(p), devCommand(p)]), '');
  if (p.hasWeb) out.push(atLeast(p.catalogVersion, workbenchRevision) ? 'Open http://localhost:5173. Complete a launch checklist item and reload to see your saved progress.' : 'Open http://localhost:5173. The counter exercises the framework’s local state.', '');
  if (p.hasApi) out.push('Check the running API from a second terminal.', '',
    code(['curl -fsS http://127.0.0.1:3001/api/health', 'curl -fsS http://127.0.0.1:3001/api/ready']), '');
  if (p.architecture !== 'single') out.push('The root dev script starts the selected apps together. Ctrl-C stops them. Start one on its own with ' +
    [p.hasWeb && 'dev:web', p.hasApi && 'dev:api', p.remoteDir && 'dev:remote'].filter(Boolean).map(s => p.pm + ' run ' + s).join(' or ') + '.', '');
  out.push('## Where to change the code', '',
    '| Component | Directory | How to use it |', '| --- | --- | --- |');
  if (p.hasWeb) out.push(`| ${p.frontend} web app | ${p.webDir || '.'}/src | ${p.structure === 'feature' ? 'Edit the home feature in features/home.' : 'Edit the home view in pages.'} Styling uses ${p.style === 'css' ? 'plain CSS' : 'Tailwind with the Vite plugin'}. |`);
  if (p.hasApi) out.push(`| ${p.backend} API | ${p.apiDir || '.'}/${p.python ? 'app' : 'src'} | ${p.structure === 'feature' ? 'Routes live with the feature.' : 'Route and data modules live in separate layers.'} Health checks report process and database readiness separately. |`);
  if (p.remoteDir) out.push('| Remote UI | apps/remote | The browser loads the independently served remote.js module. |');
  out.push('', 'The recipe in stackkit.json records the choices and catalog revision. Keep it with the project.', '');
  if (p.mode === 'fullstack') out.push('## Connect the web app and API', '',
    'During development Vite forwards /api to http://127.0.0.1:3001. To use another API, set API_ORIGIN before starting Vite. For production, route /api to the API under the same origin. For separate origins, set VITE_API_ORIGIN before building and configure the API to allow your web origin. Any VITE_ variable is public browser configuration.', '');
  const apiPrefix = p.apiDir ? p.apiDir + '/' : '';
  if (atLeast(p.catalogVersion, workbenchRevision) && p.hasApi)
    out.push('See [the tasks API guide](./' + apiPrefix + 'API.md) for routes, database setup and client usage.', '');
  if (p.auth === 'session') out.push('Set the auth secret and public origin, then migrate the database as described in [the user session guide](./' + apiPrefix + 'AUTH.md).', '');
  if (p.database !== 'none' || p.auth === 'bearer') {
    out.push('## Configure the server', '', 'Pass these values in the API process environment. The placeholders in ' + apiPrefix + '.env.example describe the settings. Keep credentials out of source control and browser bundles.', '');
    if (p.database === 'sqlite') out.push('- SQLite uses ./app.sqlite under the API working directory by default. Set SQLITE_PATH to a writable persistent path in production.', '');
    if (p.database === 'postgres') out.push('- For a host dev server, set DATABASE_URL to a reachable PostgreSQL database. The readiness endpoint executes a query and returns HTTP 503 when unavailable.' +
      (p.deploy === 'docker' ? ' For an all-container setup follow OPERATIONS.md. The Compose database is private to that stack and its API container connects over the internal network.' : ''), '');
    if (p.auth === 'bearer') out.push('- Set APP_API_TOKEN to a high-entropy secret on the server and your trusted service client. GET /api/private requires its Bearer credential. Requests without a configured matching token return 401. Health and readiness are public. Use TLS when sending credentials outside localhost. This profile serves machine-to-machine access with one shared credential.', '');
  }
  if (p.sync === 'yjs') out.push('## Try local sync', '',
    'Open this web app in two tabs on the same origin and browser profile. Add an item in either tab, check the other tab, then reload. Yjs exchanges changes over BroadcastChannel and y-indexeddb persists them in the browser. Cross-device sync needs a separate authenticated provider. A first visit while offline also needs an app-shell caching strategy.', '');
  out.push(...queryGuideLines(p), ...paymentsGuideLines(p));
  const conventions = [...toolingGuideLines(p), ...extrasGuideLines(p)];
  if (conventions.length) out.push('## Project conventions', '', ...conventions, '');
  if (p.orm !== 'none') out.push('The ' + p.orm + ' schema and example commands are described in [the API database guide](./' + apiPrefix + 'ORM.md).', '');
  if (p.orm !== 'none' && p.deploy === 'docker') {
    const tool = p.python ? '/opt/venv/bin/python -m app.db' : (p.runtime === 'bun' ? 'bun' : 'node') + ' scripts/db.mjs';
    out.push('With Compose running, initialize the demo table and read its example from inside the API container:', '',
      code(['docker compose exec api ' + tool + ' init', 'docker compose exec api ' + tool + ' example']), '');
  }
  if (p.remoteDir) out.push('## Run and deploy the microfrontend', '',
    'The host and remote have separate build outputs in apps/web/dist and apps/remote/dist. Run the root dev command and open the host on port 5173. The remote listens on 5174. Stop the remote and reload the host to see the fallback.', '',
    'Publish the remote directory first. Allow the host origin to read its module using your static host’s CORS settings. Set VITE_REMOTE_URL to the trusted HTTPS URL ending in /remote.js when building the host. Deploy the host directory separately. Keep old remote versions available while older hosts reference them. The remote executes with the host page’s privileges.', '');
  if (p.runtime === 'bun') out.push('## API runtime', '', 'Install Bun ' + managers.bun.version + ' for the Hono server. From the API directory run `' + p.pm + ' run build` followed by `' + p.pm + ' run start`.', '');
  if (p.ui && p.ui !== 'none') out.push('Use the [component guide](./' + (p.webDir ? p.webDir + '/' : '') + 'UI.md) to customize the dialog and add another component.', '');
  if (p.router && p.router !== 'none') out.push('Configure your static host to serve index.html for app routes such as /guide/routing.', '');
  if (p.release && p.release !== 'none') out.push('See [SCAFFOLD-RELEASE.md](./SCAFFOLD-RELEASE.md) for your ' + p.release + ' release workflow.', '');
  if (p.frontend !== 'react' && p.language === 'typescript') out.push('The web app uses TypeScript. Run the typecheck script in the web directory.', '');
  if (p.lint === 'ruff') out.push('From the API directory, run `uv run ruff check .` and `uv run ruff format .`.', '');
  if (p.lint === 'biome') out.push('From the root, run `' + p.pm + ' run lint` or `' + p.pm + ' run format`.', '');
  if (p.testing === 'vitest') out.push('From the web directory, run `' + p.pm + ' run test:web`.', '');
  if (p.frontend === 'react' && p.language === 'typescript') out.push('## React stack', '', 'This web app uses TypeScript. Router: ' + p.router + '. Components: ' + p.ui + '.', '');
  const checks = p.hasJs ? [p.pm + ' run build', ...(p.hasApi ? [p.pm + ' run test'] : [])]
    : ['uv run python -m compileall -q main.py app', 'uv run python -m unittest discover -s tests'];
  out.push('## Build and check', '', code(checks), '');
  const locks = [p.hasJs && managers[p.pm].lock, p.python && apiPrefix + 'uv.lock'].filter(Boolean);
  out.push('Commit ' + locks.join(' and ') + ' after the first install. For a clean checkout use:', '',
    code([...(p.hasJs ? [[p.pm, ...managers[p.pm].frozen].join(' ')] : []),
      ...(p.python ? ['uv sync --locked' + (p.apiDir ? ' --project ' + p.apiDir : '')] : [])]), '');
  if (p.ci || p.deploy !== 'none') out.push('See [OPERATIONS.md](./OPERATIONS.md) for the exact lockfile, CI or deployment steps for this project.', '');
  if (p.hasJs) out.push((p.pm === 'bun' ? 'Install Bun ' + p.packageManagerVersion + ' when the bun executable is missing. ' :
    'If your shell selects another version or has no ' + p.pm + ' shim, use Corepack. Install with corepack ' + p.pm + '@' +
    p.packageManagerVersion + ' install and start with corepack ' + p.pm + '@' + p.packageManagerVersion + ' run dev. ') +
    (p.pm === 'yarn' ? 'This recipe selects Yarn Modern with the node-modules linker.' : p.runtime === 'bun' ? 'The Hono API runs on Bun.' : p.pm === 'bun' && p.hasApi && !p.python ? 'Bun installs dependencies. The API scripts run Node.js.' : 'The packageManager field records the tested choice.'), '');
  if (p.catalogVersion !== previousCatalogVersion) {
    out.push('## Maintain this project', '',
      'Use the locally installed Scaffold Kit CLI from this directory. Preview changes first, then repeat with --apply to write them.', '');
    if (p.hasWeb && p.style !== 'tailwind') out.push(code(['scaffold-kit add tailwind .']), '');
    if (p.hasApi && p.database === 'none' && p.deploy !== 'render') out.push(code(['scaffold-kit add sqlite .']), '');
    out.push('Use scaffold-kit diff . to inspect recipe drift and scaffold-kit upgrade . to preview a supported catalog upgrade. Commit your source and lockfiles together after verifying changes.', '');
  }
  return out.join('\n');
}
