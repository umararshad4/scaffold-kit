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
| `--language` | React web apps: `javascript`, `typescript` |
| `--router` | React: `none`, `react-router`, `tanstack-router` |
| `--ui` | React: `none`, `base-ui`, `radix`, `shadcn-base`, `shadcn-radix` |
| `--runtime` | JS API: `node`; Hono also supports `bun` |
| `--architecture` | `single`, `workspace` (alias `monorepo`), `microfrontend` |
| `--structure` | `feature`, `layered` |
| `--style` | `css`, `tailwind`, `none` |
| `--database` or `--db` | `none`, `sqlite`, `postgres` |
| `--orm` | `none`, `drizzle`, `sqlalchemy` |
| `--sync` | `none`, `yjs` |
| `--auth` | `none`, `bearer` |
| `--deploy` | `none`, `docker`, `netlify`, `render` |
| `--release` | `none`, `tags`, `release-please`, `changesets` |
| `--ci`, `--no-ci` | Enable or disable generated GitHub Actions checks |

## Application boundaries

The composable web recipes run on Vite. React supports JavaScript and TypeScript. Selecting a router or component system enables TypeScript by default. An explicit JavaScript choice conflicts with those profiles. Both shadcn profiles require Tailwind and select it automatically when styling is unspecified. Direct Base UI and Radix profiles also work with plain CSS.

Choose a [native starter](/guides/native/) for framework-specific project conventions or server rendering. TanStack Start includes TanStack Router. Full-stack projects need `workspace` or `microfrontend`. In a workspace, the root dev command runs the selected services. In a microfrontend, the host loads a separately served remote module.

For a JS API, `--pm` selects the installer and `--runtime` selects the server process. Node is the default even with `--pm bun`. Choose `--backend hono --runtime bun` to run the server with Bun and any supported JS manager.

A backend-only FastAPI project uses uv and a single Python project. Omit `--pm` for that combination. In a mixed workspace, the web app uses the selected JavaScript manager and FastAPI keeps its own uv environment.

## Pick compatible integrations

- **Styling and sync** need a frontend. The Yjs recipe persists a shared list in IndexedDB and replicates across tabs on the same origin and browser profile.
- **Databases and bearer auth** need an API. Drizzle requires PostgreSQL with a JavaScript API, including Hono on Bun. SQLAlchemy requires FastAPI with SQLite or PostgreSQL.
- **Netlify** serves static frontend projects. **Render** serves standalone APIs using PostgreSQL or no database. **Docker** supports single apps and workspaces. A microfrontend has two separate deployment roots.
- **Releases** can use tags or Release Please on any recipe. Changesets requires JavaScript packages. Choose a [release policy](/guides/delivery/#choose-a-release-policy) independently of CI and hosting.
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
