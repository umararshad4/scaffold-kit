# Scaffold Kit

Scaffold Kit generates a frontend, an API, or a full-stack workspace from a versioned recipe. Preview the files before creating a project, then use the same CLI to add Tailwind or SQLite while preserving your edits.

## Install from this private repository

Use Node.js 24.15 or later in the 24.x series, or Node.js 26+. With access to the repository, clone it and install the bundled CLI:

~~~sh
gh repo clone umararshad4/scaffold-kit
cd scaffold-kit
npm install --global --offline ./dist/scaffold-kit-local-0.1.0.tgz
scaffold-kit --version
~~~

The bundled release prints `0.1.0`. To run the checkout directly, substitute `node cli.mjs` for `scaffold-kit` while in this directory. The generator has no runtime npm dependencies. Additions and upgrades require Git on PATH.

## Create and run your first project

From the checkout, preview a React frontend and Fastify API, then generate them in a new sibling directory:

~~~sh
scaffold-kit plan ../my-app --preset fullstack --pm npm
scaffold-kit create ../my-app --preset fullstack --pm npm --install
cd ../my-app
~~~

Run the start command printed by `create`. Open http://localhost:5173. From a second terminal, check that the web server can reach the API:

~~~sh
curl -fsS http://localhost:5173/api/health
~~~

The response includes `"status":"ok"` and `"framework":"fastify"`. Press Ctrl-C in the server terminal when finished.

For an interactive setup, use `scaffold-kit create ../another-app --wizard --install`. Leave out `--install` for offline generation. The destination must be new and its parent directory must exist. Dependency installation uses the pinned manager from PATH or, for npm, pnpm and Yarn, Corepack. Bun recipes need Bun, and Python recipes need [uv](https://docs.astral.sh/uv/). To retry an interrupted install, run `scaffold-kit install .` from the generated project.

## Change an existing project

From a recipe-generated workspace, preview an addition and review each file diff. Use the same command with `--apply` when ready. Add `--json` to either command for paths, SHA-256 hashes, diffs and conflicts.

~~~sh
scaffold-kit add tailwind .
scaffold-kit add tailwind . --apply
scaffold-kit add sqlite . --json
scaffold-kit add sqlite . --apply
~~~

Tailwind updates the web manifest, Vite plugin, stylesheet and project guide. Run the selected manager’s regular install command from the project root (for example, `pnpm install`) to refresh the lockfile, then build. The CLI’s standalone `install` command enforces an existing lock. SQLite adds server configuration and a real readiness probe. Start the API and request `/api/ready`. The guide lists the database location and setup for your layout. PostgreSQL projects cannot switch database engines through this command.

The planner reconstructs the recorded recipe before comparing your working files. It merges non-overlapping text edits, preserves custom package scripts and refuses conflicting dependency pins, missing owned files and unsafe file paths. A conflict exits nonzero before apply starts. Review the reported file, reconcile the overlap and preview again. Repeating a completed operation produces an empty plan. `diff` continues to show your intentional edits.

An apply stores its intent and file fingerprints in `.scaffold-kit-add.sqlite` at the project root. Keep this local journal in place while the operation is running. If interrupted, repeat the same command to preview and resume with `--apply`. It checks the original and expected hashes before continuing. If someone edited a pending file during recovery, save that edit separately and restore the reviewed contents first. Each file replacement is atomic. Other processes can see a partially applied project until recovery finishes.

Use `scaffold-kit upgrade .` to preview the supported catalog transition from `2026-11-29.1` to `2026-11-29.2`. It adds maintenance commands to the generated README and advances the recorded revision. Apply with `--apply`. Both catalog revisions support replay. Native starters retain upstream ownership and use their own maintenance workflows.

## Choose an entry point

| What you want | Command |
| --- | --- |
| All choices and presets | `scaffold-kit list` |
| Vue website with Tailwind and Netlify files | `scaffold-kit create ../site --mode frontend --frontend vue --style tailwind --pm yarn --deploy netlify --ci` |
| Node API with a real ORM and a protected endpoint | `scaffold-kit create ../service --preset api --backend hono --db postgres --orm drizzle --auth bearer --deploy render` |
| Full stack using Python and a local database | `scaffold-kit create ../portal --preset python-web --pm pnpm --orm sqlalchemy --deploy docker --ci --install` |
| Browser-local sync | `scaffold-kit create ../notes --preset local-first --pm bun` |
| Independently served host and remote | `scaffold-kit create ../shell --preset microfrontends --frontend preact` |
| Preview, review, and replay | `scaffold-kit plan portal --preset python-web --pm yarn --json > preview.json` then `scaffold-kit create ../portal --config preview.json` |
| Official TypeScript App Router starter | `scaffold-kit native create next ../next-app` |

## Composable catalog

| Decision | Implemented choices |
| --- | --- |
| Application | Frontend only, backend only, full stack |
| Web | Client-rendered JavaScript with Vite and React, Vue, Svelte, Preact, Solid, or vanilla JavaScript. The separate native starters cover TypeScript and SSR-capable frameworks |
| API | Node.js with Fastify, Express, or Hono. Python with FastAPI |
| Package management | npm 12, pnpm 12, Yarn Modern 4 with `node-modules`, Bun 1. Standalone Python uses uv. Mixed workspaces have a JS lock at the root and a uv lock alongside the API |
| Architecture | Single application, package-manager workspace (monorepo), or microfrontend with a host and a separately deployable ES-module remote |
| Source layout | Feature-oriented or layered. The generated guide points to the actual files |
| Styling and sync | Plain CSS or Tailwind. Optional Yjs shared list, browser storage through IndexedDB and same-origin tab replication |
| Data | No DB, real SQLite or PostgreSQL readiness. Optional Drizzle for Node/PostgreSQL and SQLAlchemy for FastAPI with either DB. ORM profiles include an editable schema, an explicit initializer and a read command |
| Security | Security headers. Optional shared bearer credential on `/api/private`, kept on the server. Framework-generated tests exercise the protected route |
| Delivery | Docker Compose for single apps and workspaces, Netlify for static frontends, Render for API services, optional GitHub Actions CI |

The CLI rejects incompatible combinations before it writes files. Full-stack projects use a workspace or microfrontend. Render with SQLite needs a persistent disk outside this recipe. Microfrontend deployments publish the host and remote separately. The Yjs profile synchronizes tabs in one browser profile. Networked multi-user sync and end-user identity are product roadmap items.

### Native starters

`scaffold-kit native list` lists four separately supported upstream generators. Use `native plan <id> <directory> --json` to see the exact generator, flags, upstream sources, and start instructions before running `native create`.

| ID | Upstream output |
| --- | --- |
| `next` | Next.js TypeScript App Router application |
| `nuxt` | Nuxt Vue application |
| `astro` | Minimal Astro site |
| `nest` | NestJS TypeScript API |

These commands fetch pinned generators, use npm for their bootstrap and preserve the upstream project and guide. They skip project dependency installation. The composable flags, recipe replay, `doctor` and `diff` apply to the Vite/Node/FastAPI catalog. Native starters retain the upstream project's dependency policy.

## Inspect and reproduce

~~~sh
scaffold-kit plan portal --preset python-web --pm yarn
scaffold-kit create ../same-recipe --config ../portal/stackkit.json
scaffold-kit doctor ../portal
scaffold-kit diff ../portal
~~~

`plan` and `create` produce identical recipe-owned bytes for the same name, catalog and options. Save the generated `stackkit.json`. Commit each ecosystem's lockfile after the first install to freeze transitive dependencies. `doctor` checks the local toolchain, environment directories and lockfiles. `diff` reports changed or missing files owned by the current recipe and leaves user files in place. Neither command applies upgrades. Both return a nonzero exit status when they find an issue.

For a full stack, Vite proxies `/api` to the backend in development. Set `WEB_PORT`, `PORT` and `API_ORIGIN` to use other ports. The Docker recipe serves the web app and API on a common origin. Projects that enable delivery or CI include an `OPERATIONS.md` with lockfile, credential, persistence and startup instructions. For an ORM, open the API's `ORM.md` before initializing its demo schema.

## Verify this release

~~~sh
npm test
npm run check:catalog
npm run smoke
SCAFFOLD_NATIVE_E2E=1 node --test tests/native.test.mjs
node scripts/benchmark.mjs
~~~

The fast tests exercise CLI behavior and emitted recipes. The catalog check renders every supported selection and verifies manifest and guide invariants without installing dependencies. Smoke tests perform real installs, frozen reinstalls, builds, generated API tests, drift checks, and HTTP requests through each full-stack dev server. To exercise one package manager, run e.g. `node scripts/smoke.mjs yarn`. Smoke and native integration tests need network access or a populated cache. The benchmark measures local process startup and file generation; it excludes dependency installation.

The [local release checks and archive checksum](./dist/verification.json) cover the bundled tarball. To package the current checkout, run `npm pack` from the repository root.

The market study, measured results, verification limits, and proposed release stages are in the [research note](./docs/project-scaffolding-toolkit.md).
