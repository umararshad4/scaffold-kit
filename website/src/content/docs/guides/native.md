---
title: Generate a native framework starter
description: Inspect and run a pinned upstream generator for Next.js, Astro, NestJS, Nuxt, or TanStack Start.
---

Use a native starter when the framework should own the project structure, tooling, and upgrade path. Choose npm, pnpm, Yarn or Bun for the generated project. Scaffold Kit uses npm exec to launch each pinned upstream generator, then records your selected manager in the project. The CLI adds the files listed at completion. TanStack Start also gets a server-function example and run instructions.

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
scaffold-kit native plan next frontend --pm pnpm --json
```

The plan identifies the generator version, upstream docs, destination, exact arguments, expected entry, and next steps. Previewing runs locally.

## Create and start the project

```sh
scaffold-kit native create next frontend --pm pnpm --install
cd frontend
pnpm run dev
```

Creation fetches and runs the selected upstream tool in a temporary staging directory. The destination must be new. Pass `--pm npm|pnpm|yarn|bun` to select the project manager. With `--install`, that manager installs dependencies and writes its lockfile. Omit `--pm` to use npm. For NestJS, run the printed `start:dev` script.

## Preview TanStack Start locally

```sh
scaffold-kit native plan tanstack-start team-app --ui shadcn-radix
scaffold-kit native create tanstack-start team-app --ui shadcn-radix --install
cd team-app
npm run build
npm run preview
```

Open the printed local URL at `/status`. The page renders server data and its refresh button calls a server function. Select `base-ui`, `radix`, `shadcn-base`, or `shadcn-radix` to include the dialog. Omit `--ui` for the minimal profile. Start supplies its own router. The production preview runs the Worker locally.

## Work on an existing starter

New native starters include `scaffold-native.json`. It records the upstream generator, package manager, start command and initial file hashes. Use these commands from the project root:

```sh
scaffold-kit manage .
scaffold-kit install .
scaffold-kit doctor .
scaffold-kit diff . --json
```

`diff` reports generated paths you modified or removed. For an older native starter without this inventory, use its framework README and Git history. To configure releases, follow [release setup](/guides/delivery/#choose-a-release-policy). The `add` and `upgrade` commands work with [composable recipes](/guides/presets/) that have a `stackkit.json`.
