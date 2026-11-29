# Scaffold Kit

Create a frontend, API or full-stack project from the terminal. Choose React routing and components, select an API runtime, and preview the files before writing them. Existing repositories can adopt a GitHub release workflow independently.

[Documentation](https://scaffold-kit-docs.mumararshad4444.workers.dev/) · [Recipe catalog](website/src/content/docs/reference/catalog.md) · [CLI guide](website/src/content/docs/reference/commands.md)

## Get started

From this checkout, use Node.js 24.15+ in the 24.x series or Node.js 26+.

```sh
npm install --global --offline ./dist/scaffold-kit-local-0.3.0.tgz
cd ..
scaffold-kit
```

## Try a recipe

```sh
scaffold-kit plan portal --preset web --router tanstack-router --ui shadcn-base
scaffold-kit create portal --preset web --router tanstack-router --ui shadcn-base
scaffold-kit preset save team-web.json portal
scaffold-kit release portal
```

The release command previews its patch. Repeat with `--apply` to write the files. To run from source, use `node cli.mjs` in this checkout.
