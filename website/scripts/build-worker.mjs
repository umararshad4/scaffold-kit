// Bundle template text privately with the Worker. The public dist directory only contains the website.
import { build } from 'esbuild';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const templates = {};
for (const entry of await readdir(join(root, 'templates'), { recursive: true, withFileTypes: true })) {
  if (entry.isFile()) {
    const file = join(entry.parentPath, entry.name);
    templates[file.slice(root.length).replaceAll('\\', '/')] = await readFile(file, 'utf8');
  }
}
await build({
  absWorkingDir: join(root, 'website'), entryPoints: ['worker/index.mjs'], outfile: '.worker/index.mjs',
  bundle: true, format: 'esm', platform: 'neutral', external: ['node:*'], minify: true,
  define: { 'import.meta.url': JSON.stringify('file:///src/renderer.mjs') },
  plugins: [{
    name: 'worker-templates',
    setup(plugin) {
      plugin.onResolve({ filter: /^node:fs$/ }, args =>
        args.namespace === 'private-templates' ? { path: 'node:fs', external: true } : { path: 'fs', namespace: 'private-templates' });
      plugin.onLoad({ filter: /.*/, namespace: 'private-templates' }, () => ({
        contents: `export * from 'node:fs';
          const templates = ${JSON.stringify(templates)};
          export function readFileSync(url) {
            const path = url.pathname.slice(1);
            if (!Object.hasOwn(templates, path)) throw Error('Unknown generator template: ' + path);
            return templates[path];
          }`,
      }));
    },
  }],
});
