---
title: Build and deploy a recipe
description: Run generated checks, choose a delivery target, and configure the environment for a working deployment.
---

The CLI generates configuration for the target you select. You control its credentials, infrastructure, and deployment. A project with `--ci` or a deployment target includes `OPERATIONS.md` with commands for that exact layout.

## Check the app locally

Run the build command from the generated README. JavaScript workspaces use the selected manager’s `run build`. Workspaces with an API also provide `run test`. A standalone FastAPI project uses uv.

When the API is running, check both endpoints:

```sh
curl -fsS http://127.0.0.1:3001/api/health
curl -fsS http://127.0.0.1:3001/api/ready
```

Health reports the process and framework. Readiness exercises the configured database. During full-stack development, Vite proxies `/api` to the backend. Change ports with `WEB_PORT` and `PORT`. Use `API_ORIGIN` to select the development API origin.

For a Hono API on Bun, the build emits `dist/server.mjs` in the API directory. Start it with the selected package manager's `run start`. Docker and CI install the pinned Bun binary even when npm, pnpm or Yarn manages the dependencies.

## Docker Compose

```sh
scaffold-kit create stack --preset python-web --deploy docker --ci --install
cd stack
docker compose up --build -d
curl -fsS http://127.0.0.1:8080/api/ready
docker compose down
```

Compose uses a common origin for web and API. SQLite uses a named volume. PostgreSQL profiles need a `POSTGRES_PASSWORD` in the root environment before the first boot. Keep that value stable across restarts.

## Static frontend on Netlify

Choose `--deploy netlify` for a frontend-only project. Import the generated repository in Netlify with the base directory at the project root. The emitted `netlify.toml` sets the build command, output directory, and routing rules.

## Static frontend on Vercel

Choose `--deploy vercel` for a frontend-only project. Import the repository in Vercel with the root directory at the project root. `vercel.json` runs the locked install, the build and serves the Vite output with an index.html fallback for client routes.

## Static frontend on Cloudflare Workers

Choose `--deploy cloudflare` for a frontend-only project. `wrangler.jsonc` serves the build with Workers Static Assets and single-page-application fallback. Run `npm run preview:worker` to preview locally, then `npx wrangler login` once and `npm run deploy`. Scaffold Kit checks this configuration with `wrangler deploy --dry-run` on generated projects.

## Standalone API on Fly.io or Railway

Choose `--deploy fly` or `--deploy railway` with a backend-only recipe. Both build `Dockerfile.api` and check `/api/ready`. For Fly.io, run `fly launch --copy-config --no-deploy`, set secrets with `fly secrets set`, then `fly deploy`. For Railway, create a project from the repository; it reads `railway.json`. The generated `OPERATIONS.md` lists every secret the API reads, including database, auth and payment keys. Use PostgreSQL: these hosts run stateless containers, so SQLite needs Docker Compose with a volume.

## Standalone API on Render

Choose `--deploy render` with a backend-only recipe. Import `render.yaml` as a Blueprint and review the service plan. Render builds `Dockerfile.api` and probes `/api/ready`. Supply `DATABASE_URL` for a PostgreSQL API and `APP_API_TOKEN` for bearer auth. This recipe has no persistent SQLite disk.

## Microfrontend hosting

Build and publish the remote and host separately. Their build directories are `apps/remote/dist` and `apps/web/dist`. Allow requests from the host origin on the remote site. Before building the host, set `VITE_REMOTE_URL` to the trusted HTTPS URL of the remote module. Its code executes in the host page.

## Choose a release policy

For a new recipe, choose the release policy in the builder or pass `--release tags`, `--release release-please`, or `--release changesets` with `create`. From an existing repository root, preview the files for one policy. This also works in a repository created outside Scaffold Kit.

```sh
scaffold-kit release . --policy tags --json
scaffold-kit release . --policy tags --apply
```

| Policy | When it runs | What it does |
| --- | --- | --- |
| `tags` | A maintainer pushes a version tag such as `v1.2.3` | Creates a GitHub Release with generated notes. Configured files from the tagged checkout are attached with SHA-256 checksums. |
| `release-please` | Changes reach the default branch | Maintains a release PR from conventional commits and creates the release when the PR merges. |
| `changesets` | Changes reach the default branch | Opens or updates a package-versioning PR for a JavaScript project. |

Read the generated `SCAFFOLD-RELEASE.md`, inspect the workflow permissions, and commit the files to enable your selected policy on GitHub. Setup reports conflicting release automation before applying. For tag assets, list one repository-relative file per line in `.github/scaffold-release-assets.txt`. A `{version}` placeholder takes the tag version without its leading `v`.

### Publication destinations

A team that needs a registry artifact can request a separate publishing workflow during setup. For example, preview `scaffold-kit release . --policy tags --publish npm` in a publishable package. Each workflow is manually dispatched against a tag. Complete the destination setup in the generated guide before running it.

| Destination | Required project files and service configuration |
| --- | --- |
| `npm` | Publishable root `package.json`, a committed `package-lock.json` or `npm-shrinkwrap.json`, and npm trusted publishing |
| `pypi` | Root `pyproject.toml` and a PyPI trusted publisher |
| `container` | Root `Dockerfile` and access to GitHub Container Registry |

## Continuous integration

Add `--ci` at generation time to create a GitHub Actions workflow for the selected stack. Commit both ecosystem locks in mixed workspaces. The workflow checks frozen installs. A PostgreSQL test profile uses an isolated service. Live hosting checks and provider credentials belong to your deployment.
