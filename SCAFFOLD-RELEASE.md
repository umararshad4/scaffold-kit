# Release Scaffold Kit

1. Update the CLI version in `package.json` and the docs version in `website/package.json`.
2. Run `npm test`, `npm run check:tui`, `npm run check:catalog`, and the integration checks for changed recipes. Build the site with `npm --prefix website run build`.
3. From a clean checkout, pack the CLI with `npx --yes npm@11.20.0 pack --ignore-scripts --pack-destination dist`. Inspect the file list. Test the archive in an empty directory.
4. Publish that archive with `npm publish ./dist/king4red-create-scaffold-kit-<version>.tgz --access public`. Verify the registry integrity against the local archive and run `npm create @king4red/scaffold-kit@<version> -- --version`.
5. Push a matching `v<version>` tag. GitHub builds the release archive from tagged source and attaches it with SHA256SUMS in the private repository.
6. Deploy the docs with `npm --prefix website run deploy`. Check the live install command and recipe preview.

Registry credentials belong in the maintainer’s npm configuration. The npm package contains the runtime, templates, SDK, agent instructions and README. The docs Worker and repository development files ship separately.
