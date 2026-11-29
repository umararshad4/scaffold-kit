---
title: CLI commands
description: Look up Scaffold Kit commands, positional arguments, output formats, and exit behavior.
---

Run `scaffold-kit --help` for the installed command list and `scaffold-kit --version` for the package version. Without arguments in an interactive terminal, the CLI opens the builder or manages the current recipe project.

## Create and plan

| Command | Result |
| --- | --- |
| `scaffold-kit list [--json]` | Supported options by category, including official starters. JSON also contains exact IDs, managers and presets. |
| `scaffold-kit plan [new-dir] [options]` | Resolved recipe, file list, install steps, and start command |
| `scaffold-kit create [new-dir] [options]` | New directory containing the generated source, README, and recipe |

`plan` is read-only. `create` requires a new destination with an existing parent. Pass `--wizard` in a terminal or use `--yes` for unattended defaults. For non-interactive recipes, use [catalog flags](/reference/catalog/) and the controls below.

| Option | Use |
| --- | --- |
| `--preset <id>` | Start from a built-in recipe or the saved `personal` preset |
| `--config <file>` | Read a saved recipe or JSON plan |
| `--name <slug>` | Set the project name separately from the destination |
| `--install` | Install dependencies after creation |
| `--json` | Print machine-readable results |

## Inspect or install

```sh
scaffold-kit manage ./portal
scaffold-kit install ./portal --json
scaffold-kit doctor ./portal --json
scaffold-kit diff ./portal --json
```

An omitted directory defaults to the current directory. These commands read a composable recipe’s `stackkit.json` or a native starter’s `scaffold-native.json`. `manage` opens an interactive terminal. The other three accept `--json`.

- **install** runs the selected managers, using frozen installs when locks exist. JSON output includes the actual start command.
- **doctor** checks local tools, dependencies, and locks. A failed check produces a nonzero exit.
- **diff** reports modified or missing generated paths. Native starters use their initial file hashes. It returns a nonzero exit when drift exists.

## Add or upgrade

```sh
scaffold-kit add tailwind [dir] [--apply] [--json]
scaffold-kit add sqlite [dir] [--apply] [--json]
scaffold-kit upgrade [dir] [--apply] [--json]
```

Square brackets denote optional arguments. The default is a preview. `--apply` writes the reviewed changes and updates the recipe. A conflicting file stops the operation. JSON output lists the changed paths, diffs, hashes, and conflicts. See [Maintain a project](/guides/maintenance/).

## Release setup for an existing repository

```sh
scaffold-kit release . --json
scaffold-kit release . --apply
```

The default tag policy creates a GitHub workflow, an asset list and a release guide. Choose `--policy release-please` for release PRs or `--policy changesets` for JS package versioning. The command supports directories without `stackkit.json`. Inspect conflicts before using `--apply`. See [release policies](/guides/delivery/#choose-a-release-policy).

| Release option | Purpose |
| --- | --- |
| `--policy tags\|release-please\|changesets` | Pick one release policy. The initial default is `tags`. |
| `--asset <path>` | Add a tagged-checkout asset, with optional `{version}` substitution. Repeat for multiple files. |
| `--base-branch <name>` | Choose the Changesets base branch. |
| `--publish npm\|pypi\|container` | Generate a manual publishing workflow for that destination. Repeat for additional destinations. |
| `--apply`, `--json` | Write after review, or request a machine-readable plan. |

## Personal and team presets

```sh
scaffold-kit preset save team-web.json ./portal
scaffold-kit preset use team-web.json
scaffold-kit preset show --json
scaffold-kit plan another-site --preset personal --json
scaffold-kit preset clear
```

`save` writes to a new file and omits the project name. Commit that file to reuse it with `--config` in CI. `use` stores it as your personal starter. See [Save a team preset](/guides/presets/#save-a-team-preset).

## Native commands

```sh
scaffold-kit native list [--json]
scaffold-kit native plan <id> <new-dir> [--pm <manager>] [--json]
scaffold-kit native create <id> <new-dir> [--pm <manager>] [--json]
```

Frontend IDs are `next`, `nuxt`, `astro`, `tanstack-start`, `sveltekit`, `react-router` and `solid-start`. Backend IDs are `nest` and `elysia`. The Start adapter accepts `--ui`. Use `--pm npm|pnpm|yarn|bun` on either plan or create. Add `--install` on create to install with that manager and write its lockfile. `native create` runs a pinned upstream generator. Use its project README and the start command printed on completion. See [Native starters](/guides/native/).

## Automate with JSON

```sh
scaffold-kit plan dashboard --preset python-web --json > dashboard.plan.json
scaffold-kit create dashboard --config dashboard.plan.json --json
scaffold-kit diff dashboard --json
```

A plan contains `stack`, `directory`, `files`, `install`, and `start`. A clean diff returns `[]`. Check exit status before consuming command output.
