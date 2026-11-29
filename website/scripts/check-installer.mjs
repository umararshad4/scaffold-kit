// Exercise the hosted installer with a private release fixture and a real, isolated global npm installation.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cli from '../../package.json' with { type: 'json' };

const root = fileURLToPath(new URL('../../', import.meta.url));
const installer = readFileSync(new URL('../public/install.cjs', import.meta.url));
const fixture = mkdtempSync(join(tmpdir(), 'scaffold-kit bootstrap '));
const asset = cli.name.replace(/^@/, '').replace('/', '-') + '-' + cli.version + '.tgz';
const toolDir = join(fixture, 'tools');
const prefix = join(fixture, 'isolated prefix');
const env = { ...process.env, PATH: [toolDir, dirname(process.execPath), process.env.PATH].join(delimiter),
  npm_config_prefix: prefix, npm_config_cache: join(fixture, 'empty cache'), npm_config_offline: 'true',
  npm_config_update_notifier: 'false', FIXTURE: fixture, RELEASE: 'v' + cli.version, ASSET: asset };
const boot = () => spawnSync(process.execPath, ['-', '--no-launch'], { input: installer, env, cwd: fixture, encoding: 'utf8' });
try {
  mkdirSync(toolDir);
  const pack = spawnSync('npm', ['pack', '--ignore-scripts', '--pack-destination', fixture], { cwd: root, env, encoding: 'utf8' });
  assert.equal(pack.status, 0, pack.stderr);
  writeFileSync(join(toolDir, 'gh'), `#!/usr/bin/env node
const {copyFileSync} = require('node:fs');
const {join} = require('node:path');
const args = process.argv.slice(2);
if (args[0] !== 'release' || args[args.indexOf('--repo') + 1] !== 'github.com/umararshad4/scaffold-kit') process.exit(2);
if (process.env.DENY) process.exit(1);
if (args[1] === 'view') console.log(process.env.RELEASE);
else if (args[1] === 'download' && args[2] === process.env.RELEASE) {
  const dest = args[args.indexOf('--dir') + 1];
  for (const file of [process.env.ASSET, 'SHA256SUMS']) copyFileSync(join(process.env.FIXTURE, file), join(dest, file));
} else process.exit(2);
`, { mode: 0o755 });
  env.DENY = '1';
  const denied = boot();
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /gh auth login/);
  delete env.DENY;
  const checksum = createHash('sha256').update(readFileSync(join(fixture, asset))).digest('hex');
  const sums = join(fixture, 'SHA256SUMS');
  for (const invalid of ['0'.repeat(64) + '  ' + asset, checksum + '  other.tgz',
    [checksum + '  ' + asset, checksum + '  ' + asset].join('\n')]) {
    writeFileSync(sums, invalid + '\n');
    const corrupt = boot();
    assert.equal(corrupt.status, 1);
    assert.match(corrupt.stderr, /checksum mismatch/);
    assert.equal(existsSync(join(prefix, 'bin/scaffold-kit')), false);
  }
  writeFileSync(sums, checksum + '  ' + asset + '\n');
  for (let attempt = 0; attempt < 2; attempt++) {
    const installed = boot();
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(installed.stdout, /Ready\s+scaffold-kit/);
  }
  const list = spawnSync(join(prefix, 'bin/scaffold-kit'), ['list', '--json'], { cwd: fixture, env, encoding: 'utf8' });
  assert.equal(list.status, 0, list.stderr);
  assert.ok(JSON.parse(list.stdout).categories.some(g => g.id === 'native' && g.rows[0].options.length === 5));
  console.log('PASS - access failure, incorrect/missing/duplicate checksum refusal, offline install, repeat install and installed catalog.');
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
