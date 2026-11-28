---
title: Verify a release
description: Check the packed CLI, catalog output, generated applications, and native starters in your own environment.
---

A rendered file, a successful install, and a working HTTP request answer different questions. Run the checks below from the private repository root to verify the scope you use.

## Check the distribution

Compare the archive’s SHA-256 hash with the matching `dist/verification.json` record:

```sh
shasum -a 256 dist/scaffold-kit-local-0.2.0.tgz
```

On Linux, use `sha256sum`. The CLI package version identifies the executable. The `catalogVersion` in a generated `stackkit.json` identifies the recipe logic used to create the project.

## Run the local checks

| Command | What it exercises |
| --- | --- |
| `npm test` | CLI behavior, catalog rules, output files, package installation, maintenance, conflicts, and recovery |
| `npm run check:catalog` | Structural rendering across supported catalog combinations |
| `node scripts/smoke.mjs npm` | One generated full-stack profile, from installation through a live API request |
| `npm run check:tui` | Keyboard navigation, file previews, cancellation, and workspace changes in a real Unix terminal (Python 3 required) |
| `npm run smoke` | The npm, pnpm, Yarn, and Bun full-stack fixtures |
| `SCAFFOLD_NATIVE_E2E=1 node --test tests/native.test.mjs` | Real first-party starter generation |

Smoke and native generation checks need the selected tools and network access or a populated cache. Smoke uses disposable projects and covers frozen installs, production builds, generated API tests, and requests through the dev proxy. Structural coverage includes many more combinations than the runtime fixtures.

## Version 0.2.0 coverage

The packed CLI and keyboard-driven builder and workspace ran on macOS and Linux arm64. The four full-stack package-manager fixtures ran on macOS. Windows terminal behavior has yet to be exercised for this release.

Direct recipe dependencies were checked against their stable upstream releases. The Preact recipe uses Babel 7.29.16 because its Vite preset requires the 7.x line. [Preset package metadata](https://registry.npmjs.org/@preact/preset-vite/2.10.6)

## Verify your own stack

1. Run `scaffold-kit doctor .` from the project root.
2. Use the build and test commands in its generated README.
3. Start the app and request `/api/ready` for a recipe with an API.
4. Inspect `scaffold-kit diff .` to distinguish your edits from the pinned recipe.
5. For hosted deployments, follow `OPERATIONS.md` and test the deployed URL in the target environment.

The static documentation site runs on Cloudflare. Deployment recipes produce files for your own applications. A local smoke check covers that fixture and environment.
