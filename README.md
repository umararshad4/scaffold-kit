# Scaffold Kit

Create a web app, an API or a full-stack workspace. Pick frameworks, runtimes and libraries in the terminal, review the files, then generate a project you own.

[Scaffold Kit documentation](https://scaffold-kit-docs.mumararshad4444.workers.dev/)

## Install and open the builder

```sh
curl -fsSL https://scaffold-kit-docs.mumararshad4444.workers.dev/install.cjs | node
```

Use `curl.exe` on Windows. Requires Node.js 24.15+ on 24.x or 26+, npm, and `gh` signed in with access to this private repository. The installer verifies the release checksum. Run `scaffold-kit` to return to the builder.

```sh
scaffold-kit list
scaffold-kit plan portal --preset web --router tanstack-router --ui shadcn-base
scaffold-kit create portal --preset web --router tanstack-router --ui shadcn-base
```

[Stack catalog](https://scaffold-kit-docs.mumararshad4444.workers.dev/reference/catalog/) · [Install guide](https://scaffold-kit-docs.mumararshad4444.workers.dev/guides/quickstart/) · [CLI reference](https://scaffold-kit-docs.mumararshad4444.workers.dev/reference/commands/)
