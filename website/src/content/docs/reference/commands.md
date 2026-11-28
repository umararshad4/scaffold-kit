---
title: CLI commands
description: Look up Scaffold Kit commands, positional arguments, output formats, and exit behavior.
---

Run `scaffold-kit --help` for the installed command list and `scaffold-kit --version` for the package version. Without arguments in an interactive terminal, the CLI opens the builder or manages the current recipe project.

## Create and plan

| Command | Result |
| --- | --- |
| `scaffold-kit list [--json]` | Catalog choices, package managers, and presets |
| `scaffold-kit plan [new-dir] [options]` | Resolved recipe, file list, install steps, and start command |
| `scaffold-kit create [new-dir] [options]` | New directory containing the generated source, README, and recipe |

`plan` is read-only. `create` requires a new destination with an existing parent. Pass `--wizard` in a terminal or use `--yes` for unattended defaults. For non-interactive recipes, use [catalog flags](/reference/catalog/) and the controls below.

| Option | Use |
| --- | --- |
| `--preset <id>` | Start from a named recipe |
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

An omitted directory defaults to the current directory. These commands read `stackkit.json`. `manage` opens an interactive terminal. The other three accept `--json`.

- **install** runs the selected managers, using frozen installs when locks exist. JSON output includes the actual start command.
- **doctor** checks local tools, dependencies, and locks. A failed check produces a nonzero exit.
- **diff** reports modified or missing recipe-owned paths. It returns a nonzero exit when drift exists.

## Add or upgrade

```sh
scaffold-kit add tailwind [dir] [--apply] [--json]
scaffold-kit add sqlite [dir] [--apply] [--json]
scaffold-kit upgrade [dir] [--apply] [--json]
```

Square brackets denote optional arguments. The default is a preview. `--apply` writes the reviewed changes and updates the recipe. A conflicting file stops the operation. JSON output lists the changed paths, diffs, hashes, and conflicts. See [Maintain a project](/guides/maintenance/).

## Native commands

```sh
scaffold-kit native list [--json]
scaffold-kit native plan <id> <new-dir> [--json]
scaffold-kit native create <id> <new-dir> [--json]
```

The supported IDs are `next`, `nuxt`, `astro`, and `nest`. `native create` runs a pinned upstream generator. Use its project README and the start command printed on completion. See [Native starters](/guides/native/).

## Automate with JSON

```sh
scaffold-kit plan dashboard --preset python-web --json > dashboard.plan.json
scaffold-kit create dashboard --config dashboard.plan.json --json
scaffold-kit diff dashboard --json
```

A plan contains `stack`, `directory`, `files`, `install`, and `start`. A clean diff returns `[]`. Check exit status before consuming command output.
