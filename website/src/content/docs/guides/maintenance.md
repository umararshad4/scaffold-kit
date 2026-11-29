---
title: Maintain a generated project
description: Inspect drift, add Tailwind or SQLite, and resume interrupted operations without losing developer edits.
---

Run maintenance commands in a project containing `stackkit.json`. Open `scaffold-kit manage .` in your terminal to inspect the recipe, run checks, or review a proposed addition. The commands below also work in scripts.

## Check the current state

```sh
scaffold-kit doctor .
scaffold-kit diff . --json
```

`doctor` checks required tools, installed dependencies, and lockfiles. `diff` compares recipe-owned files against the recorded catalog and reports edits or missing files. A nonzero exit from `diff` can mean an intentional source change. User-created files outside the recipe stay in place.

## Review changes in the workspace

Select an integration or **Catalog upgrade**. Open a changed file to read its unified diff, then return to the list. Choose **Apply changes** and confirm with **Apply now**. If a target file changed after you opened the preview, the workspace stops and asks you to review it again.

![A terminal diff of the Vite configuration, showing the Tailwind import and plugin before applying the change.](../../../assets/terminal-diff.png)

## Add Tailwind to the web app

```sh
scaffold-kit add tailwind .
scaffold-kit add tailwind . --apply
```

The preview shows unified diffs. Applying updates the web manifest, Vite plugin, stylesheet, project guide, and recipe. Run the selected manager’s normal install from the workspace root to refresh its lockfile, then build and commit the result. For example, in a pnpm project:

```sh
pnpm install
pnpm run build
```

The standalone `scaffold-kit install` enforces an existing lockfile. Use the manager directly when intentionally changing the dependencies recorded in that lock.

## Add SQLite to an API

```sh
scaffold-kit add sqlite . --json
scaffold-kit add sqlite . --apply
```

This adds the server adapter, environment example, readiness check, and matching documentation. Start the API and request `/api/ready`. Its default database file is `app.sqlite` under the API working directory. Set `SQLITE_PATH` to a writable persistent path when needed. The operation refuses projects already configured for PostgreSQL and layouts without a compatible API.

## Resolve a conflict

The planner compares the original recipe, your working copy, and the desired recipe. It can merge independent text edits and preserve custom package scripts. An overlapping edit, a conflicting dependency version, a removed owned file, or a symlink in the target path can block the operation.

1. Read the reported file and reason. With `--json`, inspect `conflicts` alongside the planned `changes`.
2. Preserve your edit and reconcile the overlap in the working file. Preview again.
3. Apply once the plan has no conflicts. Repeating the same completed operation should produce an empty plan.

## Resume after interruption

Keep `.scaffold-kit-add.sqlite` in the project directory. This local journal records file fingerprints and the pending operation. Re-run the same preview and use `--apply` to resume. The tool checks completed and remaining changes before continuing. If a pending file was edited during recovery, save the new edit separately and restore the reviewed contents before resuming.

Each file is replaced atomically. Wait for the complete operation before building or committing the workspace.

## Add release automation

Use `scaffold-kit release .` to inspect a standalone release workflow in an existing repo. Follow the [release policy guide](/guides/delivery/#choose-a-release-policy) for tagged releases or a versioning PR.

## Upgrade the recorded catalog

```sh
scaffold-kit upgrade .
scaffold-kit upgrade . --apply
```

The preview compares your project with a supported newer recipe revision and shows the guide and manifest changes. A project already on the current revision produces an empty plan. Installing a new CLI alone leaves the project’s recorded catalog revision in place.
