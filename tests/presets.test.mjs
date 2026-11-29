import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

test('a portable team preset replays without personal state and reports overrides', t => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-presets-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
  const opts = { cwd: dir, env: {...process.env, SCAFFOLD_KIT_CONFIG_DIR:join(dir,'config')} };
  const run = (...args) => JSON.parse(execFileSync(process.execPath,[cli,...args,'--json'],opts));
  run('create','original','--preset','web','--pm','pnpm');
  run('preset','save','team-v1.json','original');
  const team = JSON.parse(readFileSync(join(dir,'team-v1.json')));
  assert.ok(team.catalogVersion && !team.name);
  assert.notEqual(spawnSync(process.execPath,[cli,'preset','save','team-v1.json','original'],opts).status,0);
  const plan = run('plan','second','--config','team-v1.json','--pm','bun');
  assert.equal(plan.stack.name,'second');
  assert.deepEqual(plan.overrides,[{field:'pm',from:'pnpm',to:'bun'}]);
  run('preset','use','team-v1.json');
  assert.deepEqual(run('preset','show').settings,team);
  assert.equal(run('plan','third','--preset','personal').stack.pm,'pnpm');
  assert.equal(run('plan','ci','--preset','web').stack.pm,'npm');
  run('preset','clear');
  assert.equal(run('preset','show').settings,null);
});
