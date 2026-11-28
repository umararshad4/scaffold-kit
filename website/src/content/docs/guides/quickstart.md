---
title: Install and run Scaffold Kit
description: Install the private CLI, generate a React and Fastify workspace, and make your first request.
---

Start with a new directory and a terminal. This walkthrough creates a React frontend and a Fastify API that run together.

## Install the CLI

Use Node.js **24.15 or later in the 24.x series, or 26 and later**. The package has no runtime npm dependencies. With GitHub CLI authenticated to an account that has access to the private repository, run:

```sh
gh repo clone umararshad4/scaffold-kit
cd scaffold-kit
npm install --global --offline ./dist/scaffold-kit-local-0.2.0.tgz
scaffold-kit --version
```

The version command should print `0.2.0`. You can also run the checkout directly with `node cli.mjs` from the repository root.

## Generate a workspace

From the checkout, preview the recipe and generate a project beside it. The destination must be new and its parent directory must already exist.

```sh
scaffold-kit plan ../my-app --preset fullstack --pm npm
scaffold-kit create ../my-app --preset fullstack --pm npm --install
cd ../my-app
```

`plan` prints the resolved choices, files, install commands, and start command. `create` writes the files. The `--install` flag also installs project dependencies, which requires network access or a populated package cache. Omit this flag to generate offline.

## Make a request

Run the **start command printed by the CLI**. If your shell has the pinned npm version, it is `npm run dev`. If the CLI selected Corepack, use the printed Corepack command. The workspace starts the web app on port 5173 and the API on port 3001.

Open [the local web app](http://localhost:5173/). From a second terminal, call the API through the web server:

```sh
curl -fsS http://localhost:5173/api/health
```

```json
{"status":"ok","framework":"fastify"}
```

Stop the dev server with Ctrl+C. In the generated workspace, `README.md` lists the entry points and commands for the stack you chose. Keep `stackkit.json` and the generated lockfile under version control.

## If installation stops

JavaScript recipes expect the exact manager version recorded in the root `package.json`. Supply that version on PATH or install Corepack for npm, pnpm, or Yarn. Bun recipes need the pinned Bun executable. FastAPI recipes need [uv](https://docs.astral.sh/uv/).

Your files remain available after an install error. From the generated project, retry and check the environment:

```sh
scaffold-kit install .
scaffold-kit doctor .
```

Prefer a guided setup? Use the [interactive builder](/guides/builder/).
