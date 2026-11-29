---
title: Maintain a generated project
description: Preview compatible integrations, preserve custom code and dependency pins, and resume interrupted operations.
---

For a [native starter](/guides/native/#work-on-an-existing-starter), use its saved project inventory. For a composable recipe, run these maintenance commands in a project containing `stackkit.json`. Open `scaffold-kit manage .` in your terminal to inspect the recipe, run checks, or review a proposed addition. The commands below also work in scripts.

## Check the current state

```sh
scaffold-kit doctor .
scaffold-kit diff . --json
```

`doctor` checks required tools, installed dependencies, and lockfiles. `diff` compares recipe-owned files against the recorded catalog and reports edits or missing files. A nonzero exit from `diff` can mean an intentional source change. User-created files outside the recipe stay in place.

## Review changes in the workspace

Select an integration or **Catalog upgrade**. Open a changed file to read its unified diff, then return to the list. Choose **Apply changes** and confirm with **Apply now**. If a target file changed after you opened the preview, the workspace stops and asks you to review it again.

![A terminal diff of the Vite configuration, showing the Tailwind import and plugin before applying the change.](../../../assets/terminal-diff.png)

## Add an integration

Preview any addition before applying it. For example, add PostgreSQL and a Drizzle schema to a JavaScript API:

```sh
scaffold-kit add drizzle . --json
scaffold-kit add drizzle . --apply
```

| Addition | What changes |
| --- | --- |
| `tailwind` | Adds Tailwind to a web app’s Vite config and stylesheet. |
| `sqlite`, `postgres` | Adds the API driver, example environment and readiness check. An existing database choice is preserved. |
| `drizzle`, `sqlalchemy` | Adds an ORM and versioned migrations to a compatible API. Drizzle supports PostgreSQL or Bun + Hono with SQLite. SQLAlchemy supports either database with FastAPI. With no database selected, Drizzle starts with PostgreSQL and SQLAlchemy starts with SQLite. |
| `auth` | Adds the recipe’s bearer-token example for service-to-service API authentication. Set `APP_API_TOKEN` privately on the server. |
| `session` | Adds Better Auth email/password accounts to Hono on Node with SQLite. Read the generated API’s `AUTH.md` to set the browser origin, private session secret and run the database migration. |
| `ci`, `docker` | Adds the generated GitHub Actions checks or Docker Compose files for this stack. |
| `shadcn`, `shadcn-base`, `shadcn-radix` | Adds local UI component source, TypeScript and Tailwind to React. The short form keeps existing Base UI primitives or uses Radix. The preview includes JSX files being replaced with TSX, and highlights any edited files that need manual reconciliation. |
| `biome`, `ruff`, `vitest` | Adds compatible lint, format or frontend test tooling. |
| `tanstack-query` | Adds a shared QueryClient, registers it with React, Preact or Vue (Svelte passes it to each query), and a Server state panel. Requires catalog 2026-11-30.1. |
| `stripe`, `polar` | Adds hosted checkout, a signature-verified webhook route, `.env.example` keys, `PAYMENTS.md` and an offline test to a Fastify, Express or Hono API. Requires catalog 2026-11-30.1. |
| `vercel`, `cloudflare`, `netlify` | Adds static hosting configuration to a frontend-only project. Cloudflare also adds `wrangler` and `deploy` scripts. |
| `fly`, `railway`, `render` | Adds the API Dockerfile and host configuration to a standalone API. SQLite APIs need Docker Compose instead. |

Any extra, `hooks`, `license` or `updates` option is also available, for example `scaffold-kit add husky .` or `scaffold-kit add codeql .`. To add your own files, see [custom packs](/guides/quality/#custom-packs).

Additions introduced by a newer catalog revision ask you to run `scaffold-kit upgrade . --apply` first, so the upgrade and the addition stay in separate, reviewable steps.

After changing a manifest, run the install commands in the generated README to refresh the affected lockfiles. Use the manager’s regular install command here (`uv sync` for Python). Then build, run the tests, and commit the source and lockfiles together.

## Change a database schema

Open the generated API’s `ORM.md` for its connection settings and baseline migration. With Drizzle, edit the schema, run your manager’s `db:generate` script, review the SQL, and run `db:migrate`. With SQLAlchemy, apply the baseline with `uv run alembic upgrade head`, edit the model, then run `uv run alembic revision --autogenerate -m "describe the change"`. Review the revision before applying it. Commit the migration files alongside the model.

## Resolve a conflict

The planner compares the original recipe, your working copy, and the desired recipe. JSON changes merge by property, including scripts and runtime dependencies. Edited Python dependency lists merge by requirement name using Python 3.11+ on PATH. Source files use a three-way merge. An overlapping edit, a conflicting dependency version, a removed owned file, or a symlink in the target path can block the operation.

1. Read the reported file and reason. With `--json`, inspect `conflicts` alongside the planned `changes`.
2. Preserve your edit and reconcile the overlap in the working file. Preview again.
3. Apply once the plan has no conflicts. Repeating the same completed operation should produce an empty plan.

## Resume after interruption

Keep `.scaffold-kit-add.sqlite` in the project directory. This local journal records file fingerprints and the pending operation. Re-run the same preview and use `--apply` to resume. The tool checks completed and remaining changes before continuing. If a pending file was edited during recovery, save the new edit separately and restore the reviewed contents before resuming.

Each file is replaced atomically. Wait for the complete operation before building or committing the workspace.

## Add release automation

Use `scaffold-kit release .` to inspect a standalone release workflow in an existing repo. Follow the [release policy guide](/guides/delivery/#choose-a-release-policy) for tagged releases or a versioning PR.

## Upgrade the recorded catalog

```sh
scaffold-kit upgrade .
scaffold-kit upgrade . --apply
```

The preview compares your project with a supported newer recipe revision and shows the guide and manifest changes. A project already on the current revision produces an empty plan. Installing a new CLI alone leaves the project’s recorded catalog revision in place.
