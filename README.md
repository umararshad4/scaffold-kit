# Scaffold Kit

Compose, inspect and safely evolve a web app, API or mixed JavaScript/Python workspace. Preview the files before creation and review patches when adding integrations.

[Documentation](https://scaffold-kit-docs.mumararshad4444.workers.dev/) · [Stack catalog](https://scaffold-kit-docs.mumararshad4444.workers.dev/reference/catalog/)

## Create a project

Run the interactive builder with Node.js 22.13 or newer.

```sh
npm create @king4red/scaffold-kit@latest
```

Choose a frontend, API, runtime and package manager. Inspect the file plan, then generate the project. The generated README includes its runtime requirements and start command.

## Manage a project

```sh
npm install --global @king4red/create-scaffold-kit
scaffold-kit plan portal --preset python-web --orm sqlalchemy --json
scaffold-kit create portal --preset python-web --git
scaffold-kit add docker portal
```

The last command previews the changes. Add `--apply` to write them. You can also install the downloaded release archive with `npm install --global ./<archive>.tgz`.
