# Scaffold Kit documentation

The site builds static HTML, local fonts, and a Pagefind search index. The homepage and catalog render the same option directory that ships in the CLI. The builder guide generates its preset previews with that CLI. The one-command installer downloads the latest private GitHub release.

From this directory, use Node.js 24.15+ in the 24.x series or Node.js 26+.

```sh
npm ci
npm run dev
```

Edit articles in `src/content/docs/`. Run `npm run build` for the production site and `npm run preview` to read it locally with search enabled.

## Check onboarding

After the build, run `npm run check:installer` on macOS or Linux for private-release fixtures and an isolated npm prefix. Run `npm run check:browser` with Playwright Core and Chromium. Set `SCAFFOLD_PLAYWRIGHT` to the Playwright module and `SCAFFOLD_CHROME` to your browser executable if installed separately. The browser check starts a local preview and closes it on completion. Set `SCAFFOLD_DOCS_URL` to test a deployment or `SCAFFOLD_SCREENSHOTS` to save screenshots.

## Deploy to Cloudflare

With Wrangler authenticated to the account that owns the site, run `npm run deploy`. The command rebuilds the site and uploads `dist/` to the dedicated `scaffold-kit-docs` static Worker. The target and 404 handling are defined in [wrangler.jsonc](./wrangler.jsonc).

[Production documentation](https://scaffold-kit-docs.mumararshad4444.workers.dev/)
