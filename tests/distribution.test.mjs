import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the packed public CLI installs offline and generates projects outside its checkout', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'scaffold-kit-distribution-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, npm_config_cache: join(cwd, 'cache'), npm_config_offline: 'true',
    npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' };
  function npm(args, directory = cwd) {
    const command = process.env.npm_execpath;
    // cmd.exe resolves npm.cmd on Windows. Shell arguments in that branch are
    // fixed names or the internally generated package filename.
    const viaNode = command?.endsWith('npm-cli.js');
    const result = spawnSync(viaNode ? process.execPath : 'npm', viaNode ? [command, ...args] : args, {
      cwd: directory, env, encoding: 'utf8', timeout: 30000, shell: !viaNode && process.platform === 'win32',
    });
    assert.equal(result.status, 0, result.error?.message ?? result.stderr);
    return result.stdout;
  }

  // Set the output directory through npm's environment to support paths with spaces.
  env.npm_config_pack_destination = cwd;
  // npm 12 keys the pack report by package name. Earlier releases return an array.
  const [packed] = Object.values(JSON.parse(npm(['pack', '--json', '--ignore-scripts'], root)));
  const paths = packed.files.map(file => file.path);
  for (const required of ['templates/workspace.mjs', 'SKILL.md', 'src/terminal.mjs',
    'src/manage.mjs', 'create.mjs']) assert.ok(paths.includes(required), required);
  assert.ok(paths.every(path => /^(?:create\.mjs|SKILL\.md|cli\.mjs|README\.md|package\.json|(?:src|templates)\/.+)$/.test(path)));

  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, scripts: { kit: 'scaffold-kit' } }));
  npm(['install', '--offline', '--ignore-scripts', './' + packed.filename]);
  const installed = JSON.parse(readFileSync(join(cwd, 'node_modules', packed.name, 'package.json')));
  assert.equal(installed.publishConfig.access, 'public');
  const creator = spawnSync(process.execPath, [join(cwd, 'node_modules', packed.name, installed.bin['create-scaffold-kit']), 'runner-project', '--preset', 'web', '--json'], { cwd, env, encoding: 'utf8' });
  assert.equal(creator.status, 0, creator.stderr);
  assert.equal(JSON.parse(creator.stdout).stack.name, 'runner-project');
  const sdk = spawnSync(process.execPath, ['--input-type=module', '-e',
    "import { resolvePlan, render } from '@king4red/create-scaffold-kit'; console.log(Object.keys(render(resolvePlan({ name: 'sdk-demo' }))).length)"],
    { cwd, env, encoding: 'utf8' });
  assert.equal(sdk.status, 0, sdk.stderr);
  assert.ok(Number(sdk.stdout) > 5);
  const exec = args => JSON.parse(npm(['run', '--silent', 'kit', '--', ...args, '--json']));
  assert.deepEqual(exec(['native', 'list']).map(row => row.id).sort(), ['astro', 'elysia', 'nest', 'next', 'nuxt', 'react-router', 'solid-start', 'sveltekit', 'tanstack-start']);
  const options = ['example', '--preset', 'python-web', '--architecture', 'microfrontend', '--sync', 'yjs'];
  const plan = exec(['plan', ...options]);
  assert.equal(existsSync(join(cwd, 'example')), false);
  const generated = exec(['create', ...options]);
  assert.deepEqual(generated.files, plan.files);
  assert.equal(JSON.parse(readFileSync(join(cwd, 'example/stackkit.json'))).backend, 'fastapi');
  assert.deepEqual(exec(['diff', 'example']), []);
  const expanded = exec(['create', 'typed', '--backend', 'hono', '--runtime', 'bun', '--router', 'tanstack-router',
    '--ui', 'shadcn-base', '--pm', 'pnpm', '--release', 'tags']);
  assert.equal(expanded.stack.language, 'typescript');
  assert.ok(expanded.files.includes('apps/web/src/components/ui/dialog.tsx'));
  assert.deepEqual(exec(['release', 'typed']).changes, []);
  exec(['preset', 'save', 'team.json', 'typed']);
  assert.deepEqual(exec(['plan', 'typed-copy', '--config', 'team.json']).overrides, []);
  assert.equal(exec(['native', 'plan', 'tanstack-start', 'start-app', '--ui', 'shadcn-radix']).example, '/status');
});
