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

## React routing and components

```sh
scaffold-kit create console --preset web --router tanstack-router --ui shadcn-base --pm pnpm --install
```

Start the Vite app and follow **Routing guide** to `/guide/routing`. Refresh the page, then return to the home route and try the example dialog with the keyboard. Open the generated `UI.md` in the web app for the selected theme, source paths and second-component instructions. `--ui shadcn-radix` chooses the Radix-backed shadcn components. For direct primitives, select `base-ui` or `radix`.

## Server state with TanStack Query

```sh
scaffold-kit create dashboard --frontend react --backend hono --query tanstack-query --pm pnpm
```

The web app registers one QueryClient from `src/queries.js` and shows a **Server state** panel that queries `/api/health` through it. A frontend-only project queries `public/welcome.json` instead. Vue, Svelte and Preact use their TanStack adapters. Solid is not offered until TanStack Query supports Solid 2.

## Payments with Stripe or Polar

```sh
scaffold-kit create shop --frontend react --backend fastify --payments stripe
```

The API gets `POST /api/payments/checkout`, which returns a hosted checkout URL, and `POST /api/payments/webhook`, which verifies the provider signature on the raw body and records each paid checkout once. Choose `--payments polar` for Polar, which defaults to its sandbox. Follow the API's `PAYMENTS.md` to test locally with test or sandbox keys. The generated test signs webhook payloads locally, so `npm test` runs offline.

## Hono on Bun

```sh
scaffold-kit create inventory --mode backend --backend hono --runtime bun --pm npm --db sqlite --install
cd inventory
npm run build
npm run start
```

Install the pinned Bun executable alongside npm. The production start command runs the compiled server with Bun. Request `/api/health` to see the runtime and `/api/ready` to exercise SQLite. A full-stack workspace keeps the API in `apps/api`.

## Node API with PostgreSQL

```sh
scaffold-kit create service --preset api --backend hono --db postgres --orm drizzle --auth bearer
```

Set `DATABASE_URL` in the API process environment. The generated `ORM.md` gives the schema initializer and example read. Set a private `APP_API_TOKEN` to use the protected `/api/private` endpoint. The demo checks a shared service credential. It does not provide end-user accounts.

## User accounts on Hono

```sh
scaffold-kit create accounts --mode backend --backend hono --runtime node --database sqlite --auth session --install
cd accounts
```

Open the generated `AUTH.md`. Set `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` in the API environment, then run `npm run auth:migrate` for an npm project. Better Auth handles email/password signup, login and logout at `/api/auth/*`. `GET /api/account` returns the current user. The example task routes remain public. The generated HTTP test signs up, verifies cookie access across a restart, signs out and checks that the cookie has been revoked.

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

## Save a team preset

From a directory containing a generated `portal` project, export its choices to a new file. Commit the file under version control to share the pinned catalog settings.

```sh
scaffold-kit preset save team-web.json portal
scaffold-kit plan client-a --config team-web.json --pm yarn --json
scaffold-kit preset use team-web.json
scaffold-kit plan client-b --preset personal --json
```

For saved configs and the personal preset, the plan records changed fields under `overrides`. `preset show` displays your personal settings and file path. `preset clear` removes the personal copy. For an isolated environment, set `SCAFFOLD_KIT_CONFIG_DIR` to a private directory.

For every allowed value and compatibility rule, open the [recipe catalog](/reference/catalog/).
