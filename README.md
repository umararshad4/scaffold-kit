# Scaffold Kit

Build a frontend, API, or full-stack workspace from your terminal. Choose a stack, inspect the files, and create the project. Open Scaffold Kit again inside the project to check its health or add features.

**[Documentation](https://scaffold-kit-docs.mumararshad4444.workers.dev/)** · [Builder guide](https://scaffold-kit-docs.mumararshad4444.workers.dev/guides/builder/) · [CLI reference](https://scaffold-kit-docs.mumararshad4444.workers.dev/reference/commands/)

## Get started

Use Node.js 24.15+ in the 24.x series, or Node.js 26+. With access to this private repository, run:

```sh
gh repo clone umararshad4/scaffold-kit
cd scaffold-kit
npm install --global --offline ./dist/scaffold-kit-local-0.2.0.tgz
cd ..
scaffold-kit
```

Choose a preset or customize your stack. Review the generated files before confirming. Dependency installation is optional.

## Use it in a script

```sh
scaffold-kit plan my-app --preset fullstack --json
scaffold-kit create my-app --preset fullstack
scaffold-kit add tailwind my-app
```

`add` previews the patch. Repeat with `--apply` to write it. For the interactive workspace, run `scaffold-kit manage my-app`.

To run from source, use `node cli.mjs` from this checkout. Run `npm test` for the CLI tests.
