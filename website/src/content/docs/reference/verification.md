---
title: Verify a release
description: Check the packed CLI, catalog output, generated applications, and native starters in your own environment.
---

A rendered file, a successful install, and a working HTTP request answer different questions. Run the checks below from the private repository root to verify the scope you use.

## Check the distribution

Compare the archive’s SHA-256 hash with the matching `dist/verification.json` record:

```sh
shasum -a 256 dist/scaffold-kit-local-0.4.0.tgz
```

On Linux, use `sha256sum`. The CLI package version identifies the executable. The `catalogVersion` in a generated `stackkit.json` identifies the recipe logic used to create the project.

## Run the local checks

| Command | What it exercises |
| --- | --- |
| `npm test` | CLI behavior, catalog rules, output files, package installation, maintenance, conflicts, and recovery |
| `npm run check:catalog` | Structural rendering across supported catalog combinations |
| `node scripts/smoke.mjs npm` | One generated full-stack profile, from installation through a live API request |
| `npm run check:react` and `npm run check:start` | Exercise production React and TanStack Start profiles in Chromium. Set `SCAFFOLD_PLAYWRIGHT` to a playwright-core module and `SCAFFOLD_CHROME` to a Chromium executable. |
| `npm run check:tui` | Keyboard navigation, file previews, cancellation, and workspace changes in a real Unix terminal (Python 3 required) |
| `npm run smoke` | The npm, pnpm, Yarn, and Bun full-stack fixtures |
| `node scripts/check-react-profiles.mjs` | Typed React production builds, nested routing, keyboard dialogs and adding a second shadcn component |
| `SCAFFOLD_BUN_E2E=1 node --test tests/bun-runtime.test.mjs` | Four installers, a frozen reinstall, production Bun build and HTTP health and SQLite readiness |
| `SCAFFOLD_NATIVE_E2E=1 node --test tests/native.test.mjs` | Real first-party starter generation |

Smoke and native generation checks need the selected tools and network access or a populated cache. Smoke uses disposable projects and covers frozen installs, production builds, generated API tests, and requests through the dev proxy. Structural coverage includes many more combinations than the runtime fixtures. The React browser check requires Playwright Core and Chromium. Set `SCAFFOLD_PLAYWRIGHT` to the absolute path of an installed `playwright-core/index.mjs` and `SCAFFOLD_CHROME` to a local Chromium executable when using an existing browser installation.

## Version 0.4.0 onboarding

From the repository root, run `npm run check:tui` to drive the builder in a real Unix terminal. It creates a React/Hono project using Bun and pnpm, creates a standalone Python API, and previews all five upstream generators.

From `website/`, run `npm run build` for category and link coverage. On macOS or Linux, `npm run check:installer` checks access failures, checksum rejection, a clean install and a repeat install with an isolated npm prefix. Use `npm run check:browser` with Chromium and Playwright Core for copy, search, filtering, keyboard, and mobile layout checks.

## Version 0.3.0 evidence

The historical record in `dist/verification-0.3.0.json` identifies the archive and the environments exercised. Hono on Bun ran locally with all four JavaScript managers. The macOS fixtures checked the built server over HTTP. A Linux arm64 Docker Compose fixture exercised Bun, SQLite readiness and the protected route. A disposable PostgreSQL service exercised the Bun driver and the Drizzle initializer.

Review generated workflows and run them in your chosen GitHub repository to verify hosted release permissions. A local Cloudflare Worker preview exercises the bundled TanStack Start application. A deployed Worker needs a separate request to its live URL.

## Version 0.2.0 coverage

The historical record is `dist/verification-0.2.0.json`.

The packed CLI and keyboard-driven builder and workspace ran on macOS and Linux arm64. The four full-stack package-manager fixtures ran on macOS. Windows terminal behavior has yet to be exercised for this release.

Direct recipe dependencies were checked against their stable upstream releases. The Preact recipe uses Babel 7.29.16 because its Vite preset requires the 7.x line. [Preset package metadata](https://registry.npmjs.org/@preact/preset-vite/2.10.6)

## Verify your own stack

1. Run `scaffold-kit doctor .` from the project root.
2. Use the build and test commands in its generated README.
3. Start the app and request `/api/ready` for a recipe with an API.
4. Inspect `scaffold-kit diff .` to distinguish your edits from the pinned recipe.
5. For hosted deployments, follow `OPERATIONS.md` and test the deployed URL in the target environment.

The static documentation site runs on Cloudflare. Deployment recipes produce files for your own applications. A local smoke check covers that fixture and environment.
