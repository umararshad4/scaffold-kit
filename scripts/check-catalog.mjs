import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { choices, managers, resolvePlan } from '../src/catalog.mjs';
import { render } from '../src/project.mjs';

// Independently describe the supported shapes. A resolver change that rejects
// a previously supported shape must fail this check, even if its own tests pass.
function* combinations(dimensions, current = {}, index = 0) {
  if (index === dimensions.length) { yield { ...current }; return; }
  const [key, values] = dimensions[index];
  for (const value of values) {
    current[key] = value;
    yield* combinations(dimensions, current, index + 1);
  }
}

const counts = {};
for (const mode of choices.mode) {
  counts[mode] = 0;
  const web = mode !== 'backend';
  const api = mode !== 'frontend';
  for (const frontend of web ? choices.frontend.filter(x => x !== 'none') : ['none']) {
    for (const backend of api ? choices.backend.filter(x => x !== 'none') : ['none']) {
      const js = web || backend !== 'fastapi';
      const layouts = choices.architecture.filter(a =>
        (a !== 'microfrontend' || web) && (a !== 'single' || mode !== 'fullstack') && (js || a === 'single'));
      for (const architecture of layouts) {
        for (const database of api ? choices.database : ['none']) {
          const orms = ['none'];
          if (backend === 'fastapi' && database !== 'none') orms.push('sqlalchemy');
          if (api && backend !== 'fastapi' && database === 'postgres') orms.push('drizzle');
          const targets = ['none'];
          if (architecture !== 'microfrontend') {
            targets.push('docker');
            if (!api) targets.push('netlify');
            if (!web && database !== 'sqlite') targets.push('render');
          }
          const dimensions = Object.entries({
            ...(js && { pm: choices.pm }), structure: choices.structure, style: web ? ['css', 'tailwind'] : ['none'],
            orm: orms, auth: api ? choices.auth.filter(choice => choice !== 'session' || backend === 'hono' && database === 'sqlite') : ['none'], sync: web ? choices.sync : ['none'],
            deploy: targets, ci: [false, true],
          });
          for (const options of combinations(dimensions)) {
            const p = resolvePlan({ name: 'audit', mode, frontend, backend, architecture, database, ...options });
            const files = render(p);
            assert.deepEqual(JSON.parse(files['stackkit.json']), p.stack);
            assert.equal(Boolean(files['package.json']), js);
            if (js) assert.equal(JSON.parse(files['package.json']).packageManager, p.pm + '@' + managers[p.pm].version);
            assert.equal(Boolean(files['.github/workflows/ci.yml']), p.ci);
            assert.equal(Boolean(files['OPERATIONS.md']), p.ci || p.deploy !== 'none');
            assert.equal(Boolean(files['compose.yaml']), p.deploy === 'docker');
            assert.equal(Boolean(files['netlify.toml']), p.deploy === 'netlify');
            assert.equal(Boolean(files['render.yaml']), p.deploy === 'render');
            assert.equal(Boolean(files['apps/remote/public/remote.js']), architecture === 'microfrontend');
            for (const [, linked] of files['README.md'].matchAll(/\]\(\.\/([^)]+)\)/g)) {
              assert.ok(Object.hasOwn(files, posix.normalize(linked)), 'Missing guide target: ' + linked);
            }
            counts[mode]++;
          }
        }
      }
    }
  }
}
// Exercise every new React/router/component and release/runtime pair on a mixed workspace.
let expanded = 0;
for (const options of combinations(Object.entries({
  pm: choices.pm, router: choices.router, ui: choices.ui, release: choices.release, runtime: choices.runtime,
}))) {
  const plan = resolvePlan({ name: 'expanded', mode: 'fullstack', backend: 'hono', language: 'typescript', ...options });
  const files = render(plan);
  assert.deepEqual(resolvePlan(JSON.parse(files['stackkit.json'])).stack, plan.stack);
  assert.ok(files['apps/web/src/main.tsx']);
  assert.equal(Boolean(files['apps/web/components.json']), options.ui.startsWith('shadcn-'));
  assert.equal(Boolean(files['.github/workflows/scaffold-release.yml']), options.release !== 'none');
  for (const [, link] of files['README.md'].matchAll(/\]\(\.\/([^)]+)\)/g)) assert.ok(files[posix.normalize(link)], link);
  expanded++;
}
console.log(JSON.stringify({ rendered: Object.values(counts).reduce((a, b) => a + b, 0), byMode: counts, expanded }, null, 2));
