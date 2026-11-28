---
title: Use the interactive builder
description: Choose a starting recipe, inspect its source files, and confirm before writing a project.
---

Launch the builder in a terminal where you want to create a project.

```sh
scaffold-kit
```

You can also give the destination up front with `scaffold-kit create ../portal --wizard`. To explore a recipe without creating anything, run `scaffold-kit plan ../portal --wizard`.

![The terminal builder showing the Full stack preset and its React, Fastify, npm and workspace settings.](../../../assets/terminal-builder.png)

## Build a recipe

1. **Choose a starting point.** Pick a preset for a working stack or choose the custom path to select your own components.
2. **Choose a name.** Use a lowercase name such as `client-portal`. The directory must be new. When a destination was given on the command line, the builder uses it.
3. **Set up the stack.** The choices follow your application type. A standalone FastAPI service uses uv. A full-stack workspace can pair a JavaScript web app with a Python API.
4. **Review the result.** Check the destination and selected stack. Select **Browse files** to inspect generated source or **Customize stack** to change a setting.
5. **Confirm creation.** Follow the displayed installation and start commands. You can install project dependencies separately.

## Keyboard controls

| Key | Action |
| --- | --- |
| Up / Down | Move through choices |
| Enter | Select the highlighted item |
| Left or Shift+Tab | Return to the previous step in selection screens |
| / | Filter a searchable menu, including the generated file list |
| Page Up / Page Down | Scroll a file preview by a page |
| `/` | Filter a list of starters, settings or files |
| Esc | Clear an active filter, otherwise cancel the builder |
| Ctrl+C | Cancel from any screen |
| Page Up / Page Down | Scroll through a file preview |

The builder respects `NO_COLOR`. A basic terminal with `TERM=dumb` uses numbered prompts. For automation, pass a preset or explicit flags. The [CLI reference](/reference/commands/) describes JSON output and unattended creation.

## Reopen a project

When the current directory contains `stackkit.json`, running `scaffold-kit` opens project management. Use `scaffold-kit manage ../portal` to open another recipe project. Inspect its stack, check drift or environment health, and preview additions and upgrades before applying them. See [Maintain a project](/guides/maintenance/) for lockfile updates and recovery.
