---
title: Recipe catalog
description: Supported framework, package manager, architecture, data, integration, and deployment selections.
---

Use these flags with `plan` or `create`. Inspect the installed catalog with `scaffold-kit list --json`. The CLI rejects incompatible selections before creating a directory.

| Flag | Accepted values |
| --- | --- |
| `--mode` | `frontend`, `backend`, `fullstack` |
| `--frontend` | `react`, `vue`, `svelte`, `preact`, `solid`, `vanilla`, `none` |
| `--backend` | `fastify`, `express`, `hono`, `fastapi`, `none` |
| `--pm` or `--package-manager` | `npm`, `pnpm`, `yarn`, `bun` |
| `--architecture` | `single`, `workspace` (alias `monorepo`), `microfrontend` |
| `--structure` | `feature`, `layered` |
| `--style` | `css`, `tailwind`, `none` |
| `--database` or `--db` | `none`, `sqlite`, `postgres` |
| `--orm` | `none`, `drizzle`, `sqlalchemy` |
| `--sync` | `none`, `yjs` |
| `--auth` | `none`, `bearer` |
| `--deploy` | `none`, `docker`, `netlify`, `render` |
| `--ci`, `--no-ci` | Enable or disable generated GitHub Actions checks |

## Application boundaries

The web recipes generate client-rendered JavaScript on Vite. Choose a [native starter](/guides/native/) for framework-specific TypeScript or server rendering. Full-stack projects need `workspace` or `microfrontend`. In a workspace, the root dev command runs the selected services. In a microfrontend, the host loads a separately served remote module.

A backend-only FastAPI project uses uv and a single Python project. Omit `--pm` for that combination. In a mixed workspace, the web app uses the selected JavaScript manager and FastAPI keeps its own uv environment.

## Pick compatible integrations

- **Styling and sync** need a frontend. The Yjs recipe persists a shared list in IndexedDB and replicates across tabs on the same origin and browser profile.
- **Databases and bearer auth** need an API. Drizzle requires Node with PostgreSQL. SQLAlchemy requires FastAPI with SQLite or PostgreSQL.
- **Netlify** serves static frontend projects. **Render** serves standalone APIs using PostgreSQL or no database. **Docker** supports single apps and workspaces. A microfrontend has two separate deployment roots.
- **Feature** groups code by feature, while **layered** separates route, view, and data responsibilities. The generated README points to the actual files.

## Locks and installs

| Ecosystem | Lockfile | Reproduce dependencies |
| --- | --- | --- |
| npm | `package-lock.json` | `npm ci` |
| pnpm | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` |
| Yarn Modern | `yarn.lock` | `yarn install --immutable` |
| Bun | `bun.lock` | `bun install --frozen-lockfile` |
| Python with uv | `uv.lock` | `uv sync --locked` |

Check the project’s `packageManager` field for the exact JavaScript manager version. The generated guide includes the matching commands and Corepack invocation where supported.
