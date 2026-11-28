import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { recipeChange } from '../src/add.mjs';
import { resolvePlan } from '../src/catalog.mjs';
import { createDirectory } from '../src/disk.mjs';
import { render } from '../src/project.mjs';

function project(t) {
  const scratch = mkdtempSync(join(tmpdir(), 'scaffold-kit-manage-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const project = join(scratch, 'sample');
  createDirectory(project, render(resolvePlan({ name: 'sample', mode: 'frontend' })));
  return project;
}

test('confirmation is bound to the exact patch shown in the terminal', t => {
  const dir = project(t);
  const preview = recipeChange(dir, 'tailwind');
  const manifest = readFileSync(join(dir, 'stackkit.json'));
  appendFileSync(join(dir, 'src/styles.css'), '\n.editor { color: teal; }\n');
  assert.throws(() => recipeChange(dir, 'tailwind', { apply: true, reviewed: preview }), /changed since.*preview/i);
  assert.deepEqual(readFileSync(join(dir, 'stackkit.json')), manifest);
  assert.equal(existsSync(join(dir, '.scaffold-kit-add.sqlite')), false);
  const current = recipeChange(dir, 'tailwind');
  const applied = recipeChange(dir, 'tailwind', { apply: true, reviewed: current });
  assert.deepEqual(applied.changes, current.changes);
  assert.match(readFileSync(join(dir, 'src/styles.css'), 'utf8'), /\.editor/);
  assert.deepEqual(recipeChange(dir, 'tailwind').changes, []);
});

test('the reviewed patch uses real project paths for existing and newly created files', t => {
  const dir = project(t);
  const patch = recipeChange(dir, 'tailwind').changes.map(c => c.diff).join('');
  assert.match(patch, /diff --git a\/vite.config.js b\/vite.config.js/);
  execFileSync('git', ['apply', '--check', '-'], { cwd: dir, input: patch });
  const api = join(dir, 'api');
  createDirectory(api, render(resolvePlan({ name: 'server', mode: 'backend' })));
  const addition = recipeChange(api, 'sqlite').changes.map(c => c.diff).join('');
  assert.match(addition, /--- \/dev\/null/);
  execFileSync('git', ['apply', '--check', '-'], { cwd: api, input: addition });
});
