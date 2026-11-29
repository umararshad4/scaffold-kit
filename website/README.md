# Scaffold Kit documentation

The site builds static HTML, local fonts, and a Pagefind search index. The landing page shares the CLI resolver and command formatter. Its file tree and changes view call the read-only `/api/plan` Worker, which renders the selected recipe in memory and returns paths and SHA-256 fingerprints. The Worker bundle stays outside the static-assets directory.

From this directory, use Node.js 24.15+ in the 24.x series or Node.js 26+.

```sh
npm ci
npm run dev
```

Edit articles in `src/content/docs/`. Run `npm run build` for the production site and `npm run preview` to read it locally with search enabled.

## Check onboarding

After the build, run `npm run check:installer` on macOS or Linux for private-release fixtures and an isolated npm prefix. Run `npm run check:browser` with Playwright Core and Chromium. Set `SCAFFOLD_PLAYWRIGHT` to the Playwright module and `SCAFFOLD_CHROME` to your browser executable if installed separately. The browser check starts a local preview and closes it on completion. Set `SCAFFOLD_DOCS_URL` to test a deployment or `SCAFFOLD_SCREENSHOTS` to save screenshots.

## Deploy to Cloudflare

With Wrangler authenticated to the account that owns the site, run `npm run deploy`. The command rebuilds the site and deploys the bundled preview handler and `dist/` assets to the dedicated `scaffold-kit-docs` Worker. The target and 404 handling are defined in [wrangler.jsonc](./wrangler.jsonc).

[Production documentation](https://scaffold-kit-docs.mumararshad4444.workers.dev/)
