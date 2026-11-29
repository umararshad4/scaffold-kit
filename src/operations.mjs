import { managers } from './catalog.mjs';

const nodeImage = 'node:24-bookworm-slim';
const pythonImage = 'python:3.13-slim-bookworm';
const postgresImage = 'postgres:18-alpine';
const uvVersion = '0.13.10';

function hasJavaScript(plan) {
  return plan.architecture !== 'single' || plan.frontend !== 'none' || plan.backend !== 'fastapi';
}

function managerPackage(plan) {
  const distribution = plan.pm === 'yarn' ? '@yarnpkg/cli-dist' : plan.pm;
  return `${distribution}@${plan.packageManagerVersion}`;
}

function lockedInstall(plan) {
  return [plan.pm, ...managers[plan.pm].frozen].join(' ');
}

function containerDir(relativeDir) {
  return relativeDir ? `/project/${relativeDir}` : '/project';
}

// Install project dependencies at the workspace root. The runtime can then
// resolve both hoisted dependencies and pnpm's workspace symlinks.
function nodeBuildStage(plan, bunRuntime = false) {
  const rootInputs = ['package.json', managers[plan.pm].lock];
  if (plan.pm === 'yarn') rootInputs.push('.yarnrc.yml');
  if (plan.pm === 'pnpm' && plan.architecture !== 'single') rootInputs.push('pnpm-workspace.yaml');
  const manifests = [`COPY ${rootInputs.join(' ')} ./`];
  const directories = [plan.webDir, plan.backend !== 'fastapi' && plan.apiDir, plan.remoteDir];
  for (const directory of directories.filter(Boolean)) {
    manifests.push(`COPY ${directory}/package.json ${directory}/`);
  }
  const tools = [];
  if (plan.pm === 'bun' || bunRuntime) {
    tools.push(`COPY --from=oven/bun:${managers.bun.version} /usr/local/bin/bun /usr/local/bin/bun`);
  }
  if (plan.pm !== 'bun') {
    tools.push(`RUN npm install --global --prefix /opt/scaffold-tools ${managerPackage(plan)}\nENV PATH="/opt/scaffold-tools/bin:$PATH"`);
  }
  return `FROM ${nodeImage} AS dependencies
WORKDIR /project
${tools.join('\n')}
${manifests.join('\n')}
RUN ${lockedInstall(plan)}
COPY . .
`;
}

function webDockerfile(plan) {
  return `${nodeBuildStage(plan)}WORKDIR ${containerDir(plan.webDir)}
RUN ${plan.pm} run build

FROM caddy:2-alpine
ENV XDG_CONFIG_HOME=/tmp/caddy/config XDG_DATA_HOME=/tmp/caddy/data
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=dependencies ${containerDir(plan.webDir)}/dist /srv
USER 1000:1000
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
`;
}

function apiDockerfile(plan) {
  if (plan.backend === 'fastapi') {
    const prefix = plan.apiDir ? `${plan.apiDir}/` : '';
    return `FROM ghcr.io/astral-sh/uv:${uvVersion} AS uv
FROM ${pythonImage}
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /project
COPY ${prefix}pyproject.toml ${prefix}uv.lock ./
ENV UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN uv sync --locked --no-dev --no-install-project
COPY ${prefix || './'} .
RUN uv sync --locked --no-dev && useradd --create-home --uid 10001 app
RUN mkdir /data && chown app:app /data
ENV HOST=0.0.0.0 PORT=3001
USER app
EXPOSE 3001
CMD ["sh", "-c", "exec /opt/venv/bin/uvicorn main:app --host \\"$HOST\\" --port \\"$PORT\\""]
`;
  }
  return `${nodeBuildStage(plan, plan.runtime === 'bun')}WORKDIR ${containerDir(plan.apiDir)}
RUN ${plan.pm} run build
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001
USER node
EXPOSE 3001
CMD ${plan.runtime === 'bun' ? '["bun", "dist/server.mjs"]' : '["node", "src/server.mjs"]'}
`;
}

const dockerignore = `**/.git
.github
**/node_modules
**/dist
**/.pnpm-store
**/.yarn/install-state.gz
**/.yarn/unplugged
**/.venv
**/__pycache__
**/.env
**/.env.*
**/.npmrc
**/*.sqlite*
**/*.db
**/*.db-*
**/.DS_Store
`;

function caddyfile(plan) {
  const api = plan.backend === 'none' ? '' : `  handle /api/* {
    reverse_proxy api:3001
  }
`;
  return `{
  admin off
  auto_https off
}

:8080 {
  encode zstd gzip
  header X-Content-Type-Options nosniff
${api}  handle {
    root * /srv
    try_files {path} /index.html
    file_server
  }
}
`;
}

function compose(plan) {
  const services = [];
  const volumes = [];
  if (plan.frontend !== 'none') {
    services.push(`  web:
    build:
      context: .
      dockerfile: Dockerfile.web
    ports:
      - "127.0.0.1:\${WEB_PORT:-8080}:8080"${plan.backend !== 'none' ? '\n    depends_on:\n      - api' : ''}`);
  }
  if (plan.backend !== 'none') {
    const settings = [];
    if (plan.auth === 'session') settings.push(
      '      BETTER_AUTH_SECRET: "${BETTER_AUTH_SECRET:?Set the server auth secret}"',
      '      BETTER_AUTH_URL: "${BETTER_AUTH_URL:?Set the public application origin}"');
    if (plan.auth === 'bearer') settings.push('      APP_API_TOKEN: "\${APP_API_TOKEN:?Set APP_API_TOKEN for the private endpoint}"');
    if (plan.database === 'sqlite') {
      settings.push('      SQLITE_PATH: /data/app.sqlite');
      volumes.push('sqlite-data');
    } else if (plan.database === 'postgres') {
      settings.push('      DATABASE_URL: "postgresql://scaffold:\${POSTGRES_PASSWORD:?Set a URL-safe POSTGRES_PASSWORD}@db:5432/app"');
      volumes.push('postgres-data');
    }
    const api = [`  api:
    build:
      context: .
      dockerfile: Dockerfile.api`];
    if (settings.length) api.push('    environment:', ...settings);
    if (plan.frontend === 'none') api.push('    ports:', '      - "127.0.0.1:\${API_PORT:-3001}:3001"');
    if (plan.database === 'sqlite') api.push('    volumes:', '      - sqlite-data:/data');
    if (plan.database === 'postgres') api.push('    depends_on:', '      db:', '        condition: service_healthy');
    services.push(api.join('\n'));
  }
  if (plan.database === 'postgres') {
    services.push(`  db:
    image: ${postgresImage}
    environment:
      POSTGRES_DB: app
      POSTGRES_USER: scaffold
      POSTGRES_PASSWORD: "\${POSTGRES_PASSWORD:?Set a URL-safe POSTGRES_PASSWORD}"
    volumes:
      - postgres-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "scaffold", "-d", "app"]
      interval: 5s
      timeout: 3s
      retries: 12`);
  }
  const volumeSection = volumes.length ? `\n\nvolumes:\n${volumes.map(name => `  ${name}:`).join('\n')}` : '';
  return `services:\n${services.join('\n\n')}${volumeSection}\n`;
}

function netlify(plan) {
  const environments = { NODE_VERSION: '24' };
  if (plan.pm === 'npm') environments.NPM_VERSION = plan.packageManagerVersion;
  if (plan.pm === 'bun') environments.BUN_VERSION = plan.packageManagerVersion;
  if (plan.pm === 'pnpm') environments.PNPM_FLAGS = '--frozen-lockfile';
  if (plan.pm === 'yarn') environments.YARN_FLAGS = '--immutable';
  const lock = managers[plan.pm].lock;
  const build = `git ls-files --error-unmatch -- ${lock} > /dev/null && git diff --exit-code -- ${lock} && ${lockedInstall(plan)} && ${plan.pm} run build`;
  return `[build]
  command = "${build}"
  publish = "${plan.webDir ? `${plan.webDir}/` : ''}dist"

[build.environment]
${Object.entries(environments).map(([name, value]) => `  ${name} = "${value}"`).join('\n')}

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
`;
}

const wranglerVersion = '4.162.0';
const paymentSecrets = { stripe: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_ID'],
  polar: ['POLAR_ACCESS_TOKEN', 'POLAR_WEBHOOK_SECRET', 'POLAR_PRODUCT_ID'] };

// Server-side configuration a hosted API must receive from the provider's secret store.
export function serverSecrets(plan) {
  const secrets = [];
  if (plan.database === 'postgres') secrets.push('DATABASE_URL');
  if (plan.auth === 'bearer') secrets.push('APP_API_TOKEN');
  if (plan.auth === 'session') secrets.push('BETTER_AUTH_SECRET', 'BETTER_AUTH_URL');
  secrets.push(...(paymentSecrets[plan.payments] ?? []));
  if (paymentSecrets[plan.payments]) secrets.push('PUBLIC_APP_URL');
  return secrets;
}

const staticOutput = plan => (plan.webDir ? plan.webDir + '/' : '') + 'dist';

function vercel(plan) {
  return JSON.stringify({
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: 'vite',
    installCommand: lockedInstall(plan),
    buildCommand: plan.pm + ' run build',
    outputDirectory: staticOutput(plan),
    rewrites: [{ source: '/(.*)', destination: '/index.html' }],
  }, null, 2) + '\n';
}

function wrangler(plan) {
  return `{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "${plan.name}",
  "compatibility_date": "2026-11-01",
  // Workers Static Assets serves the Vite build. Unknown paths return index.html for client routing.
  "assets": {
    "directory": "./${staticOutput(plan)}",
    "not_found_handling": "single-page-application"
  }
}
`;
}

function fly(plan) {
  return `# Review the app name and region, then run: fly launch --copy-config --no-deploy
app = "${plan.name}"
primary_region = "iad"

[build]
  dockerfile = "Dockerfile.api"

[env]
  PORT = "3001"

[http_service]
  internal_port = 3001
  force_https = true
  auto_stop_machines = "stop"
  auto_start_machines = true
  min_machines_running = 0

[[http_service.checks]]
  grace_period = "10s"
  interval = "30s"
  method = "GET"
  timeout = "5s"
  path = "/api/ready"
`;
}

function railway() {
  return JSON.stringify({
    $schema: 'https://railway.com/railway.schema.json',
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile.api' },
    deploy: { healthcheckPath: '/api/ready', healthcheckTimeout: 60, restartPolicyType: 'ON_FAILURE' },
  }, null, 2) + '\n';
}

function render(plan) {
  const secrets = serverSecrets(plan);
  const env = secrets.length ? '\n    envVars:\n' + secrets.map(name => `      - key: ${name}\n        sync: false`).join('\n') : '';
  return `services:
  - type: web
    name: "${plan.name}"
    runtime: docker
    dockerfilePath: ./Dockerfile.api
    dockerContext: .
    healthCheckPath: /api/ready${env}
`;
}

function workflow(plan) {
  const steps = [`      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false`];
  if (hasJavaScript(plan)) {
    steps.push(`      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: '24'
          package-manager-cache: false`);
    if (plan.pm === 'bun' || plan.runtime === 'bun') {
      steps.push(`      - uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0
        with:
          bun-version: '${managers.bun.version}'`);
    }
    if (plan.pm !== 'bun') {
      steps.push(`      - name: Install selected package manager
        run: |
          npm install --prefix "$RUNNER_TEMP/scaffold-tools" --no-package-lock --no-save ${managerPackage(plan)}
          echo "$RUNNER_TEMP/scaffold-tools/node_modules/.bin" >> "$GITHUB_PATH"`);
    }
    steps.push(`      - run: ${lockedInstall(plan)}`);
  }
  if (plan.backend === 'fastapi') {
    steps.push(`      - uses: astral-sh/setup-uv@1db35dd8eee11c5894872e0b383ae6c406cf738d # v10.4.0
        with:
          version: '${uvVersion}'
          python-version: '3.13'
          enable-cache: false
      - run: uv sync --locked${plan.apiDir ? `\n        working-directory: ${plan.apiDir}` : ''}`);
  }
  // Catalog 2026-11-30.1 also runs the selected linters and type checkers.
  if (plan.hooks !== undefined) {
    if (['biome', 'eslint', 'oxlint'].includes(plan.lint)) steps.push(`      - run: ${plan.pm} run lint`);
    const python = plan.apiDir ? `\n        working-directory: ${plan.apiDir}` : '';
    if (plan.lint === 'ruff') steps.push(`      - run: uv run --locked ruff check .${python}`);
    if (plan.extras.includes('mypy')) steps.push(`      - run: uv run --locked mypy${python}`);
  }
  if (hasJavaScript(plan)) {
    steps.push(`      - run: ${plan.pm} run build`);
    if (plan.backend !== 'none') steps.push(`      - run: ${plan.pm} run test`);
  } else {
    steps.push(`      - run: uv run --locked python -m compileall -q main.py app
      - run: uv run --locked python -m unittest discover -s tests`);
  }
  const database = plan.database === 'postgres' ? `    services:
      postgres:
        image: ${postgresImage}
        env:
          POSTGRES_DB: app
          POSTGRES_USER: ci
          POSTGRES_PASSWORD: local-ci-only
        ports:
          - "127.0.0.1:5432:5432"
        options: >-
          --health-cmd "pg_isready -U ci -d app"
          --health-interval 5s --health-timeout 3s --health-retries 12
    env:
      TEST_DATABASE_URL: postgresql://ci:local-ci-only@127.0.0.1:5432/app
` : '';
  return `name: CI
on: [push, pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
${database}    steps:
${steps.join('\n')}
`;
}

function operationsGuide(plan) {
  const parts = ['# Operations', '## First install'];
  if (hasJavaScript(plan)) {
    parts.push(`From the project root run \`${plan.pm} install\` with ${plan.pm} ${plan.packageManagerVersion}. Commit \`${managers[plan.pm].lock}\`. Reproduce that installation with \`${lockedInstall(plan)}\`.`);
  }
  if (plan.runtime === 'bun') {
    parts.push(`The Hono API uses Bun ${managers.bun.version}. Build the API with \`${plan.pm} run build\` and launch its production bundle with \`${plan.pm} run start\` from \`${plan.apiDir || '.'}\`. The health response identifies the active runtime.`);
  }
  if (plan.backend === 'fastapi') {
    const location = plan.apiDir ? ` from \`${plan.apiDir}\`` : ' from the project root';
    parts.push(`Run \`uv sync\`${location} and commit the resulting \`${plan.apiDir ? `${plan.apiDir}/` : ''}uv.lock\`. CI and containers check it with \`uv sync --locked\`.`);
  }
  if (plan.deploy === 'docker') {
    parts.push('## Local Docker Compose');
    if (plan.database === 'postgres') {
      parts.push('Before first boot, generate a URL-safe database password with \`openssl rand -hex 24\` and keep it in the root \`.env\` as \`POSTGRES_PASSWORD\`. Reuse it across restarts of this project’s database volume. The database is reachable by the API on the internal Compose network.');
    }
    if (plan.auth === 'session') parts.push('Set `BETTER_AUTH_SECRET` and the public `BETTER_AUTH_URL` in the root .env or shell. Use HTTPS in production. Follow the API directory’s AUTH.md to initialize session storage on the persistent database volume with `docker compose run --rm api ' + plan.pm + ' run auth:migrate`.');
    if (plan.auth === 'bearer') parts.push('Set \`APP_API_TOKEN\` in the root \`.env\` or your shell before boot. Generate its value with \`openssl rand -hex 32\`. Keep it server-side.');
    parts.push('From the project root run \`docker compose up --build -d\`. Use \`docker compose logs\` for startup output and \`docker compose down\` to stop services and retain their volumes.');
    const origin = plan.frontend !== 'none' ? 'http://127.0.0.1:8080' : 'http://127.0.0.1:3001';
    if (plan.frontend !== 'none') parts.push(`Open ${origin}. Override the host port with \`WEB_PORT\`.`);
    if (plan.backend !== 'none') parts.push(`Check \`curl -f ${origin}/api/ready\`.${plan.frontend === 'none' ? ' Override the host port with \`API_PORT\`.' : ' Caddy forwards same-origin API requests to the API container.'}`);
    if (plan.database === 'sqlite') parts.push('SQLite stores its database at \`/data/app.sqlite\` on the project’s named volume.');
  }
  if (plan.deploy === 'netlify') {
    parts.push('## Netlify', 'Import the repository in Netlify and leave the base directory at the project root. Netlify reads \`netlify.toml\` for the build command, publish directory and client-side routing. The build checks the committed lockfile after the build image’s automatic install. Inspect the deploy preview before promoting it. [Netlify build configuration](https://docs.netlify.com/build/configure-builds/file-based-configuration/)');
  }
  if (plan.deploy === 'render') {
    parts.push('## Render', 'Import \`render.yaml\` as a Blueprint and review the service plan in Render before creating resources. Render builds \`Dockerfile.api\`, supplies \`PORT\` at runtime, and checks \`/api/ready\`. [Render Blueprint reference](https://render.com/docs/blueprint-spec)');
    if (plan.database === 'postgres') parts.push('Supply the connection string for your PostgreSQL database when Render prompts for \`DATABASE_URL\`. The API must have network access to that database.');
    if (plan.auth === 'bearer') parts.push('Supply a private, high-entropy \`APP_API_TOKEN\` when Render prompts for it. Rotate it through the service environment.');
  }
  if (plan.deploy === 'vercel') {
    parts.push('## Vercel', 'Import the repository in Vercel and keep the root directory at the project root. `vercel.json` sets the locked install, the build command, the `' + staticOutput(plan) + '` output and the fallback to index.html for client routes. Preview deployments run on every pull request.' + (plan.pm === 'yarn' ? ' Set `ENABLE_EXPERIMENTAL_COREPACK=1` in the project environment so Vercel uses the pinned Yarn release.' : '') + ' Any `VITE_` variable is embedded in the public bundle. [Vercel project configuration](https://vercel.com/docs/project-configuration)');
  }
  if (plan.deploy === 'cloudflare') {
    parts.push('## Cloudflare Workers', 'Workers Static Assets serves the build output described in `wrangler.jsonc`. Unknown paths return index.html for client routes. Preview the production build locally with `' + plan.pm + ' run preview:worker`. Log in once with `npx wrangler login`, then run `' + plan.pm + ' run deploy`. The first deploy creates the Worker on your account and prints its workers.dev URL. Change `compatibility_date` deliberately. [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)');
  }
  if (plan.deploy === 'fly' || plan.deploy === 'railway') {
    const secrets = serverSecrets(plan);
    if (plan.deploy === 'fly') parts.push('## Fly.io', 'Install flyctl and run `fly launch --copy-config --no-deploy` to create the app from `fly.toml`. Fly builds `Dockerfile.api`, routes HTTPS to port 3001, checks `/api/ready` and stops idle machines.' + (secrets.length ? ' Store server configuration with `fly secrets set ' + secrets.map(name => name + '=…').join(' ') + '`.' : '') + ' Then run `fly deploy`. [Fly.io configuration reference](https://fly.io/docs/reference/configuration/)');
    else parts.push('## Railway', 'Create a Railway project from this repository. Railway reads `railway.json`, builds `Dockerfile.api`, supplies `PORT` and waits for `/api/ready` before switching traffic.' +
      (secrets.length ? ' Add ' + secrets.map(name => '`' + name + '`').join(', ') + ' as service variables.' : '') +
      (plan.database === 'postgres' ? ' Reference a Railway PostgreSQL service for `DATABASE_URL`.' : '') + ' [Railway config as code](https://docs.railway.com/reference/config-as-code)');
  }
  if (plan.ci) parts.push('## Continuous integration', 'GitHub Actions runs \`.github/workflows/ci.yml\` on pushes and pull requests after you push the generated project and its lockfiles. The workflow uses a read-only repository token.' + (plan.database === 'postgres' ? ' Tests use a disposable PostgreSQL service through \`TEST_DATABASE_URL\`.' : ''));
  return parts.join('\n\n') + '\n';
}

// Cloudflare deploys run wrangler from the project, so it belongs in the root manifest.
export function addDeployTooling(plan, files) {
  if (plan.deploy !== 'cloudflare') return;
  const pkg = JSON.parse(files['package.json']);
  pkg.devDependencies = { ...pkg.devDependencies, wrangler: wranglerVersion };
  pkg.scripts = { ...pkg.scripts, 'preview:worker': plan.pm + ' run build && wrangler dev', deploy: plan.pm + ' run build && wrangler deploy' };
  files['package.json'] = JSON.stringify(pkg, null, 2) + '\n';
}

export function operationsFiles(plan) {
  if (plan.deploy === 'none' && !plan.ci) return {};
  const files = { 'OPERATIONS.md': operationsGuide(plan) };
  if (['docker', 'render', 'fly', 'railway'].includes(plan.deploy)) {
    files['.dockerignore'] = dockerignore;
    if (plan.backend !== 'none') files['Dockerfile.api'] = apiDockerfile(plan);
  }
  if (plan.deploy === 'docker') {
    files['compose.yaml'] = compose(plan);
    if (plan.frontend !== 'none') {
      files['Dockerfile.web'] = webDockerfile(plan);
      files.Caddyfile = caddyfile(plan);
    }
  }
  if (plan.deploy === 'netlify') files['netlify.toml'] = netlify(plan);
  if (plan.deploy === 'render') files['render.yaml'] = render(plan);
  if (plan.deploy === 'vercel') files['vercel.json'] = vercel(plan);
  if (plan.deploy === 'cloudflare') files['wrangler.jsonc'] = wrangler(plan);
  if (plan.deploy === 'fly') files['fly.toml'] = fly(plan);
  if (plan.deploy === 'railway') files['railway.json'] = railway();
  if (plan.ci) files['.github/workflows/ci.yml'] = workflow(plan);
  return files;
}
