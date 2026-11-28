---
title: Generate a native framework starter
description: Inspect and run a pinned upstream generator for Next.js, Astro, NestJS, or Nuxt.
---

Use a native starter when the framework should own the project structure, tooling, and upgrade path. The native flow runs the upstream generator with fixed non-interactive arguments and npm. It preserves the generated source and README.

| ID | Starter |
| --- | --- |
| `next` | Next.js TypeScript App Router |
| `astro` | Minimal Astro site |
| `nest` | NestJS TypeScript API |
| `nuxt` | Nuxt Vue application |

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

Creation fetches and runs the selected upstream tool in a temporary staging directory. The destination must be new. Dependency installation is a separate step. For NestJS, use the printed `npm run start:dev` command.

A native starter has its own dependency and release policy. Recipe commands such as `diff`, `add`, and `upgrade` require `stackkit.json` from [a composable recipe](/guides/presets/).
