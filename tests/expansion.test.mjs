import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvePlan } from '../src/catalog.mjs';
import { editChoices } from '../src/wizard.mjs';

test('React choices resolve their prerequisites through flags and the editor', () => {
  const plan = resolvePlan({ mode: 'frontend', router: 'tanstack-router', ui: 'shadcn-base' });
  assert.equal(plan.language, 'typescript');
  assert.equal(plan.style, 'tailwind');
  assert.deepEqual(resolvePlan(plan.stack), plan);
  const start = resolvePlan({mode:'frontend'}).stack;
  assert.equal(editChoices(start, 'ui').find(o => o.value === 'shadcn-radix').stack.style, 'tailwind');
  assert.throws(() => resolvePlan({ frontend:'vue', ui:'radix' }), /React/);
  assert.throws(() => resolvePlan({ ui:'shadcn-base', style:'css' }), /Tailwind/);
  assert.throws(() => resolvePlan({ router:'react-router', language:'javascript' }), /TypeScript/);
});

test('Bun runtime and manager are independent, older recipe shapes still round trip', () => {
  const bun = resolvePlan({backend:'hono', pm:'pnpm', runtime:'bun'});
  assert.equal(bun.runtime,'bun');
  assert.equal(bun.pm,'pnpm');
  assert.throws(() => resolvePlan({backend:'fastify', runtime:'bun'}), /Hono/);
  assert.throws(() => resolvePlan({mode:'frontend', runtime:'node'}), /API/);
  const previous = resolvePlan({ catalogVersion:'2026-11-29.2' }).stack;
  assert.ok(!Object.hasOwn(previous,'language'));
  assert.deepEqual(resolvePlan(previous).stack,previous);
  assert.throws(() => resolvePlan({...previous, ui:'radix'}), /catalog/i);
});

test('generated release configuration replays as an empty existing-repo setup', async t => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createDirectory } = await import('../src/disk.mjs');
  const { render } = await import('../src/project.mjs');
  const { releaseSetup } = await import('../src/releases.mjs');
  const root = mkdtempSync(join(tmpdir(), 'kit-policies-'));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  for (const policy of ['tags','release-please','changesets']) {
    for (const mode of ['frontend','backend','fullstack']) {
      const dir = join(root, mode + '-' + policy);
      createDirectory(dir,render(resolvePlan({mode, release:policy, ci:true})));
      const replay = releaseSetup(dir, {policy});
      assert.deepEqual(replay.changes,[]);
      assert.deepEqual(replay.conflicts,[]);
    }
  }
  assert.throws(()=>resolvePlan({mode:'backend', backend:'fastapi',release:'changesets'}),/JavaScript package/);
});
