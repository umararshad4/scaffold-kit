import assert from 'node:assert/strict';
import test from 'node:test';
import { webFiles } from '../src/web.mjs';

const profile = { name: 'react-example', frontend: 'react', mode: 'frontend', webDir: '',
  structure: 'feature', architecture: 'single', language: 'typescript', ui: 'none', router: 'none', style: 'css' };

test('typed React typechecks in its build and both routers include a navigable deep link', () => {
  for (const router of ['none', 'react-router', 'tanstack-router']) {
    const files = webFiles({ ...profile, router });
    assert.ok(files['tsconfig.json']);
    assert.match(files['index.html'], /src\/main.tsx/);
    assert.match(JSON.parse(files['package.json']).scripts.build, /tsc/);
    assert.ok(files['src/features/home/Home.tsx']);
    if (router !== 'none') assert.match(files['src/router.tsx'], /\/guide\/routing/);
  }
});

test('UI profiles own their example, shadcn config and local components match the selected base', () => {
  for (const ui of ['base-ui', 'radix', 'shadcn-base', 'shadcn-radix']) {
    const files = webFiles({ ...profile, ui, style: ui.startsWith('shadcn-') ? 'tailwind' : 'css' });
    assert.ok(files['src/components/ExampleDialog.tsx']);
    assert.match(files['src/features/home/Home.tsx'], /<ExampleDialog/);
    assert.ok(files['UI.md']);
    if (ui.startsWith('shadcn-')) {
      assert.equal(JSON.parse(files['components.json']).style, ui.slice(7)+'-nova');
      assert.ok(files['src/components/ui/dialog.tsx']);
      assert.ok(files['src/components/ui/button.tsx']);
      assert.ok(files['src/lib/utils.ts']);
    } else assert.equal(files['components.json'], undefined);
  }
});

test('typed host declares each active custom element and keeps the remote build independent', () => {
  const files = webFiles({ ...profile, router: 'tanstack-router', ui: 'radix', mode: 'fullstack',
    architecture: 'microfrontend', structure: 'layered', sync: 'yjs', webDir: 'apps/web', remoteDir: 'apps/remote' });
  const declarations = files['apps/web/src/custom-elements.d.ts'];
  for (const tag of ['kit-api-status', 'kit-shared-list', 'kit-remote-panel']) {
    assert.ok(declarations.includes(tag));
    assert.ok(files['apps/web/src/pages/Home.tsx'].includes('<' + tag));
  }
  assert.match(files['apps/web/vite.config.js'], /API_ORIGIN/);
  assert.match(files['apps/web/src/router.tsx'], /pages\/Home.tsx/);
  assert.equal(JSON.parse(files['apps/remote/package.json']).scripts.build, 'vite build');
  assert.equal(files['apps/remote/tsconfig.json'], undefined);
});
