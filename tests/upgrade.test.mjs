import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { catalogVersion, previousCatalogVersion } from '../src/catalog.mjs';

test('upgrade replays the prior revision and merges its guide into an edited workspace', t => {
  const dir = mkdtempSync(join(tmpdir(), 'stackkit-upgrade-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args, '--json'], { cwd: dir }));
  writeFileSync(join(dir, 'old.json'), JSON.stringify({ catalogVersion: previousCatalogVersion, mode: 'fullstack' }));
  run('create', 'sample', '--config', 'old.json');
  const guide = join(dir, 'sample/README.md');
  const original = readFileSync(guide, 'utf8');
  assert.doesNotMatch(original, /## Maintain this project/);
  writeFileSync(guide, original.replace('# sample', '# Our portal'));
  const preview = run('upgrade', 'sample');
  assert.deepEqual(preview.conflicts, []);
  for (const file of ['README.md', 'stackkit.json', 'apps/web/src/checklist.js']) assert.ok(preview.changes.some(change => change.file === file));
  assert.deepEqual(run('upgrade', 'sample', '--apply').changes, preview.changes);
  assert.match(readFileSync(guide, 'utf8'), /^# Our portal[\s\S]*## Maintain this project/);
  assert.equal(JSON.parse(readFileSync(join(dir, 'sample/stackkit.json'))).catalogVersion, catalogVersion);
  assert.deepEqual(run('upgrade', 'sample', '--apply').changes, []);
});
