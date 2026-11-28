---
title: Choose your stack
description: Start with a preset, adjust the parts you need, and replay a saved plan on another project.
---

A preset supplies defaults. Flags override those defaults, and the resolver checks the final combination before writing files.

| Preset | Starting point |
| --- | --- |
| `web` | React frontend with a Vite dev server |
| `api` | Standalone Fastify API |
| `fullstack` | React and Fastify in one package-manager workspace |
| `python-web` | Vue and FastAPI with SQLite |
| `local-first` | Svelte with a Yjs shared list |
| `microfrontends` | React host and a separately served ES-module remote |

## Frontend with Tailwind

```sh
scaffold-kit create site --preset web --frontend vue --style tailwind --pm yarn
```

The generated guide points to the page component, Vite config, and CSS entry. The Tailwind recipe integrates the Vite plugin and includes a working style example.

## Node API with PostgreSQL

```sh
scaffold-kit create service --preset api --backend hono --db postgres --orm drizzle --auth bearer
```

Set `DATABASE_URL` in the API process environment. The generated `ORM.md` gives the schema initializer and example read. Set a private `APP_API_TOKEN` to use the protected `/api/private` endpoint. The demo checks a shared service credential. It does not provide end-user accounts.

## JavaScript web and Python API

```sh
scaffold-kit create portal --preset python-web --pm pnpm --orm sqlalchemy --structure layered --install
```

The JavaScript workspace has its lockfile at the root. The Python API in `apps/api` has its own `pyproject.toml` and `uv.lock`. Use the printed workspace command to run both services.

## Save and replay a plan

```sh
scaffold-kit plan notes --preset local-first --pm bun --json > recipe.json
scaffold-kit create ./notes --config recipe.json
```

The saved plan includes the recipe, generated filenames, install steps, and start command. You can also use a generated `stackkit.json` as the config. Set `--name` when replaying with a different project name. Commit the actual lockfiles to pin transitive dependencies.

For every allowed value and compatibility rule, open the [recipe catalog](/reference/catalog/).
