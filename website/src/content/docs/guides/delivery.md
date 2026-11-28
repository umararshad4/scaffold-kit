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

## Standalone API on Render

Choose `--deploy render` with a backend-only recipe. Import `render.yaml` as a Blueprint and review the service plan. Render builds `Dockerfile.api` and probes `/api/ready`. Supply `DATABASE_URL` for a PostgreSQL API and `APP_API_TOKEN` for bearer auth. This recipe has no persistent SQLite disk.

## Microfrontend hosting

Build and publish the remote and host separately. Their build directories are `apps/remote/dist` and `apps/web/dist`. Allow requests from the host origin on the remote site. Before building the host, set `VITE_REMOTE_URL` to the trusted HTTPS URL of the remote module. Its code executes in the host page.

## Continuous integration

Add `--ci` at generation time to create a GitHub Actions workflow for the selected stack. Commit both ecosystem locks in mixed workspaces. The workflow checks frozen installs. A PostgreSQL test profile uses an isolated service. Live hosting checks and provider credentials belong to your deployment.
