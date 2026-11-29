---
title: Generate a native framework starter
description: Inspect and run a pinned upstream generator for Next.js, Astro, NestJS, Nuxt, or TanStack Start.
---

Use a native starter when the framework should own the project structure, tooling, and upgrade path. The native flow runs the upstream generator with fixed non-interactive arguments and npm. The CLI adds the files listed at completion. TanStack Start also gets a server-function example and run instructions.

| ID | Starter |
| --- | --- |
| `next` | Next.js TypeScript App Router |
| `astro` | Minimal Astro site |
| `nest` | NestJS TypeScript API |
| `nuxt` | Nuxt Vue application |
| `tanstack-start` | React, TanStack Router, server functions and a Cloudflare Workers target |

## Inspect the upstream command

```sh
scaffold-kit native list
scaffold-kit native plan next frontend --json
```

The plan identifies the generator version, upstream docs, destination, exact arguments, expected entry, and next steps. Previewing runs locally.

## Create and start the project

```sh
scaffold-kit native create next frontend
cd frontend
npm install
npm run dev
```

Creation fetches and runs the selected upstream tool in a temporary staging directory. The destination must be new. Pass `--install` with `native create` to install dependencies after generation. For NestJS, use the printed `npm run start:dev` command.

## Preview TanStack Start locally

```sh
scaffold-kit native plan tanstack-start team-app --ui shadcn-radix
scaffold-kit native create tanstack-start team-app --ui shadcn-radix --install
cd team-app
npm run build
npm run preview
```

Open the printed local URL at `/status`. The page renders server data and its refresh button calls a server function. Select `base-ui`, `radix`, `shadcn-base`, or `shadcn-radix` to include the dialog. Omit `--ui` for the minimal profile. Start supplies its own router. The production preview runs the Worker locally.

A native starter has its own dependency and release policy. Recipe commands such as `diff`, `add`, and `upgrade` require `stackkit.json` from [a composable recipe](/guides/presets/).
