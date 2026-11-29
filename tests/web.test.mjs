import assert from 'node:assert/strict';
import test from 'node:test';
import { webFiles } from '../src/web.mjs';

const base = {
  name: 'sample-app', mode: 'frontend', frontend: 'react', backend: 'none',
  architecture: 'single', structure: 'feature', style: 'css', sync: 'none',
  pm: 'npm', webDir: '', remoteDir: null,
};

test('emits a pinned native Vite app for every supported frontend', () => {
  for (const frontend of ['react', 'vue', 'svelte', 'preact', 'solid', 'vanilla']) {
    const files = webFiles({ ...base, frontend });
    const manifest = JSON.parse(files['package.json']);
    assert.equal(manifest.name, 'sample-app-web');
    assert.equal(manifest.scripts.build, 'vite build');
    assert.ok(Object.keys(files).some(path => path.startsWith('src/features/home/Home.')), frontend);
    for (const version of Object.values({ ...manifest.dependencies, ...manifest.devDependencies })) {
      assert.match(version, /^\d+\.\d+\.\d+$/);
    }
    for (const source of Object.values(files)) {
      assert.doesNotMatch(source, /__[A-Z_]+__|localhost:3001|kit-api-status|kit-shared-list|kit-remote-panel/);
    }
  }
  assert.deepEqual(webFiles({ ...base, frontend: 'none' }), {});
});

test('emits only the enabled integrations, links real source paths, and includes an independent remote', () => {
  const files = webFiles({
    ...base, mode: 'fullstack', backend: 'hono', pm: 'bun', frontend: 'vue',
    architecture: 'microfrontend', webDir: 'apps/web', remoteDir: 'apps/remote',
    structure: 'layered', style: 'tailwind', sync: 'yjs',
  });
  const web = 'apps/web/';
  const manifest = JSON.parse(files[web + 'package.json']);
  const cells = files[web + 'src/pages/Home.vue'];
  assert.ok(manifest.devDependencies['@tailwindcss/vite']);
  assert.ok(manifest.dependencies['yjs']);
  assert.ok(manifest.dependencies['y-indexeddb']);
  for (const source of ['api-status', 'shared-list', 'remote-panel']) {
    assert.match(cells, new RegExp('<kit-' + source));
    assert.ok(files[web + 'src/components/' + source + '.js']);
    assert.ok(files[web + 'src/main.js'].includes('./components/' + source + '.js'));
  }
  assert.match(files[web + 'vite.config.js'], /API_ORIGIN/);
  assert.match(files[web + 'src/styles.css'], /tailwindcss/);
  assert.equal(JSON.parse(files['apps/remote/package.json']).name, 'sample-app-remote');
  assert.match(files['apps/remote/public/remote.js'], /export function mount/);
  assert.ok(files['apps/remote/index.html']);
});

test('regular workspaces omit remote assets and frontend-only projects omit the API proxy', () => {
  const files = webFiles({ ...base, webDir: 'apps/web', architecture: 'workspace' });
  assert.ok(files['apps/web/package.json']);
  assert.equal(files['package.json'], undefined);
  assert.ok(Object.keys(files).every(path => path.startsWith('apps/web/')));
  assert.doesNotMatch(files['apps/web/vite.config.js'], /API_ORIGIN|proxy/);
});

test('modern component frameworks own the Yjs controls and remote lifecycle', async () => {
  const { resolvePlan } = await import('../src/catalog.mjs');
  for (const frontend of ['react', 'vue', 'svelte', 'preact', 'solid']) {
    for (const language of ['javascript', 'typescript']) {
      const plan = resolvePlan({ frontend, language, architecture: 'microfrontend', sync: 'yjs', structure: 'layered' });
      const files = webFiles(plan);
      const prefix = 'apps/web/src/';
      const find = (dir, name) => Object.entries(files).find(([path]) => path.startsWith(prefix + dir + '/' + name + '.'))[1];
      const home = find('pages', 'Home');
      assert.ok(home.includes('<SharedList />') && home.includes('<RemotePanel />'));
      assert.match(find('components', 'SharedList'), /openSharedList/);
      assert.match(find('components', 'RemotePanel'), /mountRemote/);
      assert.ok(!Object.values(files).some(file => file.includes('customElements.define')));
      if (language === 'typescript') {
        const config = JSON.parse(files['apps/web/tsconfig.json']);
        assert.equal(config.compilerOptions.strict, true);
        if (frontend === 'solid') assert.equal(config.compilerOptions.jsxImportSource, '@solidjs/web');
      }
    }
  }
});
