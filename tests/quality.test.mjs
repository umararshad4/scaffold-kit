import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { extraIds, resolvePlan } from '../src/catalog.mjs';
import { render } from '../src/project.mjs';
import { recipeCommand, changeSetting } from '../src/recipe-command.mjs';
import { overlayPacks, packChange, readPack } from '../src/packs.mjs';

const pkg = (files, dir = '') => JSON.parse(files[(dir ? dir + '/' : '') + 'package.json']);

test('extras are a validated, ordered list that replays through the CLI command', () => {
  const plan = resolvePlan({ extras: 'vscode,editorconfig', lint: 'eslint', hooks: 'husky' });
  assert.deepEqual(plan.stack.extras, ['editorconfig', 'vscode']);
  assert.match(recipeCommand(plan.stack), /--extras editorconfig,vscode/);
  assert.match(recipeCommand(plan.stack), /--hooks husky/);
  assert.throws(() => resolvePlan({ extras: 'vscode,vscode' }), /once/);
  assert.throws(() => resolvePlan({ extras: 'nope' }), /Unknown extra/);
  assert.throws(() => resolvePlan({ extras: 'commitlint' }), /commit-msg hook/);
  assert.throws(() => resolvePlan({ backend: 'fastapi', extras: 'turborepo' }), /Turborepo/);
  assert.throws(() => resolvePlan({ mode: 'frontend', extras: 'mypy' }), /mypy/);
  assert.throws(() => resolvePlan({ hooks: 'husky' }), /Choose --lint/);
  assert.throws(() => resolvePlan({ mode: 'backend', backend: 'fastapi', hooks: 'husky' }), /pre-commit/);
  // Changing an upstream choice keeps the extras that still fit and drops the rest.
  const edited = changeSetting(resolvePlan({ mode: 'frontend', testing: 'vitest', extras: 'coverage,vscode' }).stack, 'testing', 'none');
  assert.deepEqual(edited.extras, ['vscode']);
});

test('ESLint and Oxlint pair with Prettier, pin a TypeScript parser and lint in CI', () => {
  for (const frontend of ['react', 'vue', 'svelte', 'preact', 'solid', 'vanilla']) {
    const files = render(resolvePlan({ mode: 'frontend', frontend, lint: 'eslint', ci: true }));
    const root = pkg(files);
    assert.equal(root.devDependencies.typescript, '6.0.3', frontend);
    assert.equal(root.scripts.lint, 'eslint .');
    assert.ok(files['.prettierrc.json'] && files['.prettierignore']);
    assert.match(files['eslint.config.mjs'], /prettier,\n\]\);/);
    assert.match(files['.github/workflows/ci.yml'], /run: npm run lint/);
  }
  const vue = render(resolvePlan({ mode: 'frontend', frontend: 'vue', lint: 'eslint' }))['eslint.config.mjs'];
  assert.match(vue, /vue\.configs\['flat\/essential'\]/);
  const oxlint = render(resolvePlan({ mode: 'frontend', frontend: 'svelte', lint: 'oxlint' }));
  assert.equal(pkg(oxlint).scripts.lint, 'oxlint');
  assert.deepEqual(JSON.parse(oxlint['.prettierrc.json']).plugins, ['prettier-plugin-svelte']);
  const legacy = render(resolvePlan({ catalogVersion: '2026-11-29.4', lint: 'biome', ci: true }));
  assert.doesNotMatch(legacy['.github/workflows/ci.yml'], /run lint/);
});

test('Git hooks run the selected tools on staged files and commitlint guards messages', () => {
  const husky = render(resolvePlan({ lint: 'eslint', hooks: 'husky', pm: 'pnpm', extras: 'commitlint' }));
  const root = pkg(husky);
  assert.equal(root.scripts.prepare, 'husky');
  assert.deepEqual(root['lint-staged']['*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue,svelte}'], ['eslint --fix', 'prettier --write']);
  assert.equal(husky['.husky/pre-commit'], 'pnpm exec lint-staged\n');
  assert.equal(husky['.husky/commit-msg'], 'pnpm exec commitlint --edit "$1"\n');
  assert.ok(husky['commitlint.config.mjs']);
  const lefthook = render(resolvePlan({ mode: 'frontend', lint: 'biome', hooks: 'lefthook', pm: 'pnpm' }));
  assert.match(lefthook['lefthook.yml'], /biome check --write --no-errors-on-unmatched \{staged_files\}/);
  assert.match(lefthook['pnpm-workspace.yaml'], /allowBuilds:\n {2}lefthook: false/);
  const python = render(resolvePlan({ mode: 'backend', backend: 'fastapi', lint: 'ruff', hooks: 'pre-commit', extras: 'gitleaks,mypy' }));
  const config = python['.pre-commit-config.yaml'];
  assert.match(config, /ruff-pre-commit\n {4}rev: v0\.17\.6/);
  assert.match(config, /gitleaks\n {4}rev: v8\.30\.1/);
  assert.match(python['pyproject.toml'], /"mypy==2\.4\.1"/);
  assert.match(python['pyproject.toml'], /\[tool\.mypy\]/);
});

test('every extra writes its files and a README line', () => {
  const files = render(resolvePlan({ lint: 'eslint', hooks: 'husky', testing: 'vitest', license: 'mit', updates: 'dependabot', ci: true,
    extras: extraIds.filter(id => id !== 'mypy').join(',') }));
  for (const file of ['turbo.json', '.editorconfig', '.vscode/extensions.json', '.vscode/settings.json', '.nvmrc', '.node-version',
    '.devcontainer/devcontainer.json', 'commitlint.config.mjs', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md',
    '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/pull_request_template.md', '.github/CODEOWNERS',
    '.github/workflows/codeql.yml', '.github/workflows/secrets.yml', '.github/dependabot.yml', 'LICENSE']) assert.ok(files[file], file);
  assert.match(files.LICENSE, /^MIT License\n\nCopyright \(c\) 2026 my-app contributors/);
  assert.equal(pkg(files).license, 'MIT');
  assert.equal(pkg(files).scripts.build, 'turbo run build');
  assert.ok(pkg(files, 'apps/web').devDependencies['@vitest/coverage-v8']);
  assert.match(files['.gitignore'], /^coverage\/$/m);
  assert.match(files['.gitignore'], /^\.turbo\/$/m);
  assert.deepEqual(JSON.parse(files['.vscode/extensions.json']).recommendations.slice(0, 3), ['EditorConfig.EditorConfig', 'dbaeumer.vscode-eslint', 'esbenp.prettier-vscode']);
  assert.match(files['.github/workflows/codeql.yml'], /language: \[javascript-typescript, python, actions\]|language: \[javascript-typescript, actions\]/);
  assert.match(files['.github/dependabot.yml'], /package-ecosystem: npm[\s\S]*package-ecosystem: github-actions/);
  assert.match(files['README.md'], /## Project conventions/);
  for (const text of Object.values(files)) assert.doesNotMatch(text, /[ \t]+$/m, 'no trailing whitespace');
  const apache = render(resolvePlan({ mode: 'backend', backend: 'fastapi', license: 'apache-2.0', updates: 'renovate' }));
  assert.match(apache.LICENSE, /Apache License\s+Version 2\.0/);
  assert.equal(JSON.parse(apache['renovate.json']).extends[0], 'config:recommended');
});

function writePack(dir, manifest, files = {}) {
  for (const [file, body] of Object.entries({ 'scaffold-pack.json': JSON.stringify({ schemaVersion: 1, name: 'demo-pack', version: '1.0.0', ...manifest }), ...files })) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), body);
  }
}

test('packs validate their manifest and refuse unsafe content', () => {
  const root = mkdtempSync(join(tmpdir(), 'scaffold-pack-'));
  try {
    writePack(join(root, 'ok'), { requires: { hasWeb: true } }, { 'files/web/src/team.ts': 'export const team = "{{name}}";\n' });
    assert.deepEqual(Object.keys(readPack(join(root, 'ok')).files), ['web/src/team.ts']);
    writePack(join(root, 'bad-field'), { run: 'rm -rf /' });
    assert.throws(() => readPack(join(root, 'bad-field')), /Unknown pack field: run/);
    writePack(join(root, 'bad-place'), {}, { 'files/elsewhere/x.txt': 'x' });
    assert.throws(() => readPack(join(root, 'bad-place')), /files\/root, files\/web or files\/api/);
    writePack(join(root, 'link'), {}, { 'files/root/a.txt': 'a' });
    symlinkSync('/etc/hosts', join(root, 'link/files/root/hosts'));
    assert.throws(() => readPack(join(root, 'link')), /symbolic links/);
    writePack(join(root, 'reserved'), {}, { 'files/root/stackkit.json': '{}' });
    const plan = resolvePlan({ mode: 'frontend' });
    assert.throws(() => overlayPacks(plan, render(plan), [join(root, 'reserved')]), /cannot write stackkit\.json/);
    assert.throws(() => overlayPacks(resolvePlan({ mode: 'backend' }), render(resolvePlan({ mode: 'backend' })), [join(root, 'ok')]), /hasWeb must be true/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('packs preview, apply once, preserve edits and update files they own', () => {
  const root = mkdtempSync(join(tmpdir(), 'scaffold-pack-'));
  try {
    const pack = join(root, 'pack');
    writePack(pack, { packages: { root: { scripts: { 'check:team': 'node scripts/team.mjs' }, devDependencies: { 'left-pad': '1.3.0' } } }, gitignore: ['.cache/'],
      notes: ['Run {{pm}} run check:team.'] }, { 'files/root/scripts/team.mjs': "console.log('{{name}}');\n", 'files/web/src/team.css': '/* team */\n' });
    const project = join(root, 'app');
    execFileSync(process.execPath, [join(import.meta.dirname, '../cli.mjs'), 'create', project, '--frontend', 'react', '--backend', 'hono'], { stdio: 'ignore' });
    const preview = packChange(project, pack);
    assert.equal(preview.applied, false);
    assert.deepEqual(preview.changes.map(c => c.file), ['.gitignore', 'apps/web/src/team.css', 'package.json', 'scripts/team.mjs', '.scaffold-kit/packs.json']);
    assert.equal(existsSync(join(project, 'scripts/team.mjs')), false);
    const applied = packChange(project, pack, { apply: true });
    assert.ok(applied.applied);
    assert.deepEqual(applied.notes, ['Run npm run check:team.']);
    assert.equal(readFileSync(join(project, 'scripts/team.mjs'), 'utf8'), "console.log('app');\n");
    assert.equal(JSON.parse(readFileSync(join(project, 'package.json'))).scripts['check:team'], 'node scripts/team.mjs');
    assert.deepEqual(packChange(project, pack).changes, [], 'second run is a no-op');
    // A new pack version updates untouched files and reports edited ones as conflicts.
    writeFileSync(join(pack, 'scaffold-pack.json'), readFileSync(join(pack, 'scaffold-pack.json'), 'utf8').replace('1.0.0', '1.1.0'));
    writeFileSync(join(pack, 'files/web/src/team.css'), '/* team v2 */\n');
    writeFileSync(join(pack, 'files/root/scripts/team.mjs'), "console.log('v2');\n");
    writeFileSync(join(project, 'scripts/team.mjs'), "console.log('mine');\n");
    const update = packChange(project, pack, { apply: true });
    assert.equal(update.applied, false);
    assert.deepEqual(update.conflicts.map(c => c.file), ['scripts/team.mjs']);
    writeFileSync(join(project, 'scripts/team.mjs'), "console.log('app');\n");
    assert.ok(packChange(project, pack, { apply: true }).applied);
    assert.equal(readFileSync(join(project, 'apps/web/src/team.css'), 'utf8'), '/* team v2 */\n');
    // A conflicting package.json entry is reported, never overwritten.
    const clash = join(root, 'clash');
    writePack(clash, { name: 'clash', packages: { root: { scripts: { 'check:team': 'echo other' } } } });
    assert.throws(() => packChange(project, clash), /already sets script check:team/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('generated Python on the current catalog matches ruff format, and older revisions keep their bytes', async () => {
  const { pythonVariants } = await import('./python-variants.mjs');
  const { formattedHashes } = await import('../src/python-format.mjs');
  const { createHash } = await import('node:crypto');
  const known = formattedHashes();
  for (const plan of pythonVariants())
    for (const [file, body] of Object.entries(render(plan)))
      if (file.endsWith('.py')) assert.ok(known.has(createHash('sha256').update(body).digest('hex')), file + ' changed: run node scripts/format-python.mjs');
  const named = render(resolvePlan({ name: 'a', mode: 'backend', backend: 'fastapi', database: 'sqlite', orm: 'sqlalchemy' }))['main.py'];
  assert.match(named, /title="a API"/);
  assert.match(named, /\n\n\napp\.include_router\(tasks_router\)\n$/);
  const legacy = render(resolvePlan({ mode: 'backend', backend: 'fastapi', catalogVersion: '2026-11-29.4' }));
  assert.match(legacy['API.md'], /example data\. \n/);
  assert.match(legacy['app/export_openapi.py'], /"""\nimport json/);
});
