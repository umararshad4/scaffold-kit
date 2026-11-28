# Scaffold Kit documentation

The site builds static HTML, local fonts, and a Pagefind search index. Its homepage generates the recipe previews with the CLI in the parent checkout.

From this directory, use Node.js 24.15+ in the 24.x series or Node.js 26+.

```sh
npm ci
npm run dev
```

Edit articles in `src/content/docs/`. Run `npm run build` for the production site and `npm run preview` to read it locally with search enabled.

## Deploy to Cloudflare

With Wrangler authenticated to the account that owns the site, run `npm run deploy`. The command rebuilds the site and uploads `dist/` to the dedicated `scaffold-kit-docs` static Worker. The target and 404 handling are defined in [wrangler.jsonc](./wrangler.jsonc).

[Production documentation](https://scaffold-kit-docs.mumararshad4444.workers.dev/)
