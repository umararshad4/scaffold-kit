# Scaffold Kit coverage and expansion roadmap

Audited on November 29, 2026 against the private `0.2.0` installer, catalog `2026-11-29.2`, and GitHub `main` at [84ec245](https://github.com/umararshad4/scaffold-kit/commit/84ec245c042ed74f3f55f5aed67882f002e007c1).

Start with two developer tasks. A maintainer should be able to add GitHub Releases to an existing repo without changing its app. A developer starting a React app should be able to choose TypeScript, routing, a component system and the package manager, then save those choices for the next project.

## Implementation in 0.3.0

The five milestones below are implemented in the local CLI. Release workflows generate reviewable files. Hosted release and registry execution require a configured repository. See the [current catalog](../../website/src/content/docs/reference/catalog.mdx), [release setup](../../website/src/content/docs/guides/delivery.md) and [verification record](../../dist/verification-0.3.0.json). The coverage audit below describes 0.2.0.

## What ships in 0.2.0

| Developer question | What works today | Gap |
| --- | --- | --- |
| Can I download a Scaffold Kit release? | The private repo contains installable `0.1.0` and `0.2.0` archives. The `0.2.0` archive matches its recorded SHA-256. | GitHub reports zero tags, Releases and repository Actions workflows. Installation currently starts with a clone. |
| Can I give my own repo releases? | New recipes can emit `.github/workflows/ci.yml` for frozen installs, builds and applicable tests. | No selectable release workflow, version bump, changelog, release asset or package publication. |
| Can I choose React or a router? | React, Vue, Svelte, Preact, Solid and vanilla JavaScript are composable Vite frontends. Next.js, Nuxt, Astro and NestJS are separate upstream starters. | The composable web recipes generate JavaScript. TypeScript, React Router, TanStack Router and TanStack Start are missing as choices in that catalog. Start is also absent from the native starters. |
| Can I choose a component system? | Web recipes support plain CSS or Tailwind. Existing Scaffold Kit web projects can add Tailwind later. | No Base UI, Radix Primitives, shadcn/ui, component registry or theme preset. |
| Can I use npm or Bun? | Composable JS projects accept npm, pnpm, Yarn Modern and Bun. Standalone FastAPI uses Python with uv. A mixed workspace keeps both toolchains. | Generated JS APIs run on Node, including when Bun installs packages. The native JS starters target npm. There is no Bun, Deno or Workers server-runtime picker. |
| Can I bring my own app or preferences? | Six built-in presets and saved JSON recipes support repeatable creation. Projects with `stackkit.json` can preview and apply Tailwind, SQLite and a catalog upgrade. | A regular Git repo cannot opt into one of those additions. Personal defaults, versioned team presets and a private preset registry are open. |
| What else already works? | Fastify, Express, Hono and FastAPI. SQLite and PostgreSQL, with Drizzle or SQLAlchemy on eligible stacks. Shared-token API auth, same-browser Yjs sync, single apps, workspaces, microfrontends and Docker, Netlify or Render configurations. | User accounts, production schema migrations, cross-device sync and generated Cloudflare deployments are open. Cloudflare hosts Scaffold Kit’s docs today. |

The archived CLI accepted all four package managers. A generated Bun-managed Fastify app still invoked `node` in its production start script. The packed CLI declined a Tailwind addition in an existing JS project without a recipe manifest. The 12 addition and upgrade tests passed. The recorded release evidence covers 44,072 rendered combinations and four full-stack fixtures that installed, built and served locally. Windows terminal coverage remains open. [Catalog](../../src/catalog.mjs) · [Native starters](../../src/native.mjs) · [Release evidence](../../dist/verification-0.3.0.json) · [Hosted catalog](https://scaffold-kit-docs.mumararshad4444.workers.dev/reference/catalog/)

## How the choices fit together

| Decision in the builder | Example of the intended behavior |
| --- | --- |
| App type and routing | A React + Vite app can start with no router, React Router or TanStack Router. A React + TanStack Start app already has TanStack Router and can use SSR and server functions. Skip the second router prompt for Start. Treat React Router’s framework mode as its own starter when supported. [TanStack Start](https://tanstack.com/start/latest/docs/framework/react/overview) · [TanStack CLI](https://tanstack.com/cli/latest/docs/cli-reference) · [React Router modes](https://reactrouter.com/start/modes) |
| Styling and components | Base UI or Radix Primitives can use the team’s own CSS. For shadcn/ui, ask which component base to use and include its Tailwind setup in the preview. Its CLI offers `base`, `radix` and `aria`. Start by verifying the first two. [Base UI](https://base-ui.com/react/overview/quick-start) · [Radix Primitives](https://www.radix-ui.com/primitives/docs/overview/introduction) · [shadcn CLI](https://ui.shadcn.com/docs/cli) · [shadcn Vite setup](https://ui.shadcn.com/docs/installation/vite) |
| Package manager and runtime | Ask what installs packages and, for a server, what runs production code. `pnpm` + Node and `bun` + Node are both meaningful. A Bun runtime profile changes the server entry, tests and deployment configuration. A static site has no production JS server to select. [Bun package manager](https://bun.com/docs/pm/cli/install) · [Hono on Bun](https://hono.dev/docs/getting-started/bun) |
| Release destination | A GitHub Release attaches notes and optional assets to a tag. An npm package, Python wheel or container image has a separate publication target and credentials. Let a private repo choose GitHub Releases alone. [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) |
| Saved preferences | Let a developer save a stack such as React, TypeScript, TanStack Router, shadcn with Base UI and pnpm. Show the resolved choices before creation. In an existing repo, start with its files and ask only about the requested addition. |

## Recommended build order

Each milestone delivers a usable workflow. The order is a product recommendation, with the first two serving different users.

| Priority | Deliverable | Evidence required to ship |
| --- | --- | --- |
| 1. Releases for existing repos | Offer a language-independent GitHub release setup for new and existing repos. Begin with maintainer-created version tags, generated release notes and optional build assets. Detect existing workflows, Changesets and Release Please before proposing changes. Use Scaffold Kit’s private tarball and checksum as the first real release assets. | Preview the exact patch in JS, Python and documentation-only fixtures. Preserve existing workflows, refuse conflicting paths and produce an empty second plan. Download the private release asset into a clean environment, verify its checksum and install it. [GitHub release notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes) |
| 2. Typed React and routing | Add a TypeScript option to the owned Vite React recipe. Offer router-free React, React Router and TanStack Router. Add TanStack Start through a pinned upstream starter with its own install and run instructions. | Typecheck and build each profile. Open a nested URL directly, refresh it, and navigate back. For Start, verify the initial HTML and call a server function in the production build. |
| 3. Base UI, Radix and shadcn/ui | Ship each direct primitive option and both shadcn bases on the verified React profile. Generate a working dialog, local component source where applicable, theme tokens and a guide for adding a second component. Extend to Start after exercising its server-rendered output. | Test keyboard open, focus trapping, Escape and focus return. Verify a production build, a custom theme surviving a later addition, and a second addition that makes no changes. |
| 4. Production runtime choice | Keep Node as the default JS API runtime. Add Hono on Bun first. Carry the runtime into dev, production, CI, Docker and `doctor`. Evaluate Deno and Cloudflare Workers as separate profiles with their own storage and deployment rules. | Install with a compatible manager, start the built app, assert the actual runtime in the running process and call its API. Exercise its database driver and deployment target before listing that combination. [Bun compatibility](https://bun.com/docs/runtime/nodejs-compat) · [Workers compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) |
| 5. Team presets and more release policies | Save personal defaults and share versioned team recipes. Let a team select Release Please for release PRs and changelogs, or Changesets for independently versioned JS packages. Add npm, PyPI or container publication as explicit follow-on choices. | Replay a pinned team preset in CI. Show with a diff what an override changes. In a multi-package fixture, advance only the intended packages and their affected dependents. [Release Please](https://github.com/googleapis/release-please) · [Changesets](https://github.com/changesets/changesets) |

## Other options worth adding

| Area | Candidates | First useful outcome |
| --- | --- | --- |
| Frontend application tools | TanStack Query, forms and schema validation, URL state and i18n | Submit a typed form, display a server error, retry successfully and refresh the cached view. |
| Shared design systems | CSS Modules, a styled library such as MUI or Mantine, icons, dark mode and a workspace UI package | Change a theme token once and see the same accessible control update in two apps. |
| Quality and maintenance | ESLint or Biome, formatting, Vitest, Playwright, accessibility checks, Storybook and dependency updates | The generated PR checks catch a broken user journey and a keyboard regression. |
| Identity and data | Sessions, OAuth/OIDC, team roles, tenant isolation, versioned database migrations, seeds and typed API clients | Sign in, change a schema with existing rows, and verify that another tenant cannot read them. |
| Product services | Object storage, email, background jobs, cache, billing and webhooks | Run one durable job locally. Retrying a webhook preserves the original business outcome. |
| Deployment and operations | Cloudflare Workers with D1/R2 where appropriate, Vercel, preview environments, typed environment variables, structured logs, traces and rollback | Follow one request from a preview URL through storage and logs, then restore the previous version. |
| Other teams and project types | SvelteKit, Angular, more backend ecosystems, package libraries, CLIs, Expo mobile and Tauri desktop | Give each family a native starter and a platform-specific proof such as installing a library in a consumer or launching a packaged desktop app. |

Give every integration a versioned recipe with its supported frameworks and runtimes, files it owns, conflicts and a runnable check. Pin compatible stable upstream versions. Show whether a profile has reached generation, a frozen install, a production build, a local runtime check or a live deployment. Use the same compatibility rules in the terminal and the CLI. Keep presets at the top of the builder and explain why an unavailable option conflicts with the current project. [Original research and engineering roadmap](../project-scaffolding-toolkit.md)
