import { posix } from 'node:path';

// Releases older than two weeks at catalog 2026-11-30.1. ESLint's TypeScript parser loads the
// TypeScript 6 compiler API, so ESLint recipes keep TypeScript 6 at the workspace root.
const versions = {
  eslint: '10.15.0', '@eslint/js': '10.0.1', 'typescript-eslint': '8.72.2', globals: '17.14.0',
  'eslint-config-prettier': '10.1.8', 'eslint-plugin-react-hooks': '7.1.1', 'eslint-plugin-vue': '10.12.1',
  'vue-eslint-parser': '10.4.2', 'eslint-plugin-svelte': '3.24.1', prettier: '3.10.1', 'prettier-plugin-svelte': '4.1.1',
  oxlint: '1.93.0', husky: '9.1.7', 'lint-staged': '17.6.1', lefthook: '2.2.2',
  '@commitlint/cli': '21.2.4', '@commitlint/config-conventional': '21.2.4', typescript: '6.0.3',
};
const pick = (...names) => Object.fromEntries(names.map(name => [name, versions[name]]));
const json = value => JSON.stringify(value, null, 2) + '\n';
export const jsSources = '*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue,svelte}';
const formatted = '*.{json,md,css,html,yml,yaml}';

// Run a locally installed binary through the selected package manager.
export function localBin(pm, command) {
  return { npm: 'npx --no -- ', pnpm: 'pnpm exec ', yarn: 'yarn ', bun: 'bun x ' }[pm] + command;
}

function eslintConfig(p) {
  const imports = ["import js from '@eslint/js';", "import prettier from 'eslint-config-prettier';",
    "import { defineConfig, globalIgnores } from 'eslint/config';", "import globals from 'globals';", "import tseslint from 'typescript-eslint';"];
  const blocks = [
    "  globalIgnores(['**/dist', '**/coverage', '**/.turbo', '**/.wrangler', '**/.venv', '**/node_modules']),",
    "  { files: ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'], extends: [js.configs.recommended] },",
    '  tseslint.configs.recommended,',
    '  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },',
  ];
  if (p.frontend === 'react' || p.frontend === 'preact') {
    imports.push("import reactHooks from 'eslint-plugin-react-hooks';");
    blocks.push("  { files: ['**/*.{jsx,tsx}'], extends: [reactHooks.configs.flat.recommended] },");
  }
  if (p.frontend === 'vue') {
    imports.push("import vue from 'eslint-plugin-vue';");
    blocks.push("  vue.configs['flat/essential'],",
      "  { files: ['**/*.vue'], languageOptions: { parserOptions: { parser: tseslint.parser } }, rules: { 'vue/multi-word-component-names': 'off' } },");
  }
  if (p.frontend === 'svelte') {
    imports.push("import svelte from 'eslint-plugin-svelte';");
    blocks.push('  svelte.configs.recommended,',
      "  { files: ['**/*.svelte', '**/*.svelte.ts'], languageOptions: { parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.svelte'] } } },");
  }
  blocks.push('  // Prettier owns formatting. Keep this last so it turns off conflicting style rules.', '  prettier,');
  return imports.sort().join('\n') + '\n\nexport default defineConfig([\n' + blocks.join('\n') + '\n]);\n';
}

function prettierFiles(p, files) {
  files['.prettierrc.json'] = json({ singleQuote: true, printWidth: 100, ...(p.frontend === 'svelte' && { plugins: ['prettier-plugin-svelte'] }) });
  files['.prettierignore'] = ['dist/', 'coverage/', '.turbo/', '.wrangler/', '.venv/', 'package-lock.json', 'pnpm-lock.yaml',
    'yarn.lock', 'bun.lock', 'uv.lock', '*.sqlite', ''].join('\n');
}

// Commands that check and fix staged files for the selected linter.
function stagedTasks(p) {
  if (p.lint === 'biome') return { [jsSources.replace(',vue,svelte', ',json,jsonc,css')]: 'biome check --write --no-errors-on-unmatched' };
  const fix = p.lint === 'eslint' ? 'eslint --fix' : 'oxlint --fix';
  return { [jsSources]: [fix, 'prettier --write'], [formatted]: 'prettier --write' };
}

function lefthook(p) {
  const jobs = Object.entries(stagedTasks(p)).flatMap(([glob, commands]) => [].concat(commands).map(command =>
    `    - name: ${command.split(' ')[0]} ${glob.includes('json,md') ? 'format' : 'check'}\n      glob: "${glob}"\n      run: ${localBin(p.pm, command)} {staged_files}\n      stage_fixed: true`));
  const sections = ['# Hooks install on the next package install. Run `' + localBin(p.pm, 'lefthook install') + '` after cloning without installing.',
    'pre-commit:', '  piped: true', '  jobs:', ...jobs];
  if (p.extras?.includes('commitlint')) sections.push('', 'commit-msg:', '  jobs:', '    - name: commitlint', '      run: ' + localBin(p.pm, 'commitlint --edit {1}'));
  return sections.join('\n') + '\n';
}

function preCommitConfig(p) {
  const out = ['# Install once per clone: uvx pre-commit install', 'repos:',
    '  - repo: https://github.com/pre-commit/pre-commit-hooks', '    rev: v6.0.0', '    hooks:',
    ...['trailing-whitespace', 'end-of-file-fixer', 'check-yaml', 'check-json', 'check-merge-conflict', 'check-added-large-files', 'detect-private-key'].map(id => '      - id: ' + id)];
  if (p.lint === 'ruff') out.push('  - repo: https://github.com/astral-sh/ruff-pre-commit', '    rev: v0.17.6', '    hooks:',
    '      - id: ruff-check', '        args: [--fix]', '      - id: ruff-format');
  if (p.extras?.includes('gitleaks')) out.push('  - repo: https://github.com/gitleaks/gitleaks', '    rev: v8.30.1', '    hooks:', '      - id: gitleaks');
  if (['biome', 'eslint', 'oxlint'].includes(p.lint)) out.push('  - repo: local', '    hooks:', '      - id: lint', '        name: ' + p.lint,
    '        entry: ' + p.pm + ' run lint', '        language: system', '        pass_filenames: false', '        types_or: [javascript, jsx, ts, tsx]');
  return out.join('\n') + '\n';
}

export function addTooling(p, files) {
  function extend(path, deps, scripts, fields = {}) {
    const pkg = JSON.parse(files[path]);
    pkg.devDependencies = { ...pkg.devDependencies, ...deps };
    if (scripts) pkg.scripts = { ...pkg.scripts, ...scripts };
    Object.assign(pkg, fields);
    files[path] = json(pkg);
  }
  if (p.lint === 'biome') {
    extend('package.json', { '@biomejs/biome': '2.6.9' }, { lint: 'biome lint .', format: 'biome format --write .' });
    files['biome.json'] = json({ vcs: { enabled: true, clientKind: 'git', useIgnoreFile: true },
      ...(p.style === 'tailwind' && { css: { parser: { tailwindDirectives: true } } }), formatter: { enabled: true }, linter: { enabled: true } });
  }
  if (p.lint === 'eslint') {
    const plugins = { react: ['eslint-plugin-react-hooks'], preact: ['eslint-plugin-react-hooks'], vue: ['eslint-plugin-vue', 'vue-eslint-parser'],
      svelte: ['eslint-plugin-svelte', 'prettier-plugin-svelte'] }[p.frontend] ?? [];
    extend('package.json', pick('eslint', '@eslint/js', 'typescript-eslint', 'globals', 'eslint-config-prettier', 'prettier', 'typescript', ...plugins),
      { lint: 'eslint .', format: 'prettier --write .', 'format:check': 'prettier --check .' });
    files['eslint.config.mjs'] = eslintConfig(p);
    prettierFiles(p, files);
  }
  if (p.lint === 'oxlint') {
    extend('package.json', pick('oxlint', 'prettier', ...(p.frontend === 'svelte' ? ['prettier-plugin-svelte'] : [])),
      { lint: 'oxlint', format: 'prettier --write .', 'format:check': 'prettier --check .' });
    files['.oxlintrc.json'] = json({ $schema: './node_modules/oxlint/configuration_schema.json', categories: { correctness: 'error' },
      ignorePatterns: ['**/dist/**', '**/coverage/**', '**/.turbo/**', '**/.wrangler/**'] });
    prettierFiles(p, files);
  }
  if (p.lint === 'ruff') {
    const manifest = posix.join(p.apiDir, 'pyproject.toml');
    files[manifest] = files[manifest].replace('dev = [', 'dev = ["ruff==0.17.6", ');
    files[posix.join(p.apiDir, 'ruff.toml')] = 'target-version = "py311"\nline-length = 100\n';
  }
  if (p.testing === 'vitest') {
    const coverage = p.extras?.includes('coverage');
    extend(posix.join(p.webDir, 'package.json'), { vitest: '5.1.2', ...(coverage && { '@vitest/coverage-v8': '5.1.2' }) },
      { 'test:web': 'vitest run', ...(coverage && { 'test:coverage': 'vitest run --coverage' }) });
    const test = "import { expect, test } from 'vitest';\nimport { toggleItem } from '../src/checklist.js';\ntest('completes a checklist item without mutating the previous state', () => {\n  const items = [{ label: 'Ship', done: false }];\n  expect(toggleItem(items, 0)[0].done).toBe(true);\n  expect(items[0].done).toBe(false);\n});\n";
    files[posix.join(p.webDir, 'tests/checklist.test.js')] = test;
  }
  const commitlint = p.extras?.includes('commitlint');
  if (commitlint) {
    extend('package.json', pick('@commitlint/cli', '@commitlint/config-conventional'));
    files['commitlint.config.mjs'] = "export default { extends: ['@commitlint/config-conventional'] };\n";
  }
  if (p.hooks === 'husky') {
    extend('package.json', pick('husky', 'lint-staged'), { prepare: 'husky' }, { 'lint-staged': stagedTasks(p) });
    files['.husky/pre-commit'] = localBin(p.pm, 'lint-staged') + '\n';
    if (commitlint) files['.husky/commit-msg'] = localBin(p.pm, 'commitlint --edit "$1"') + '\n';
  }
  if (p.hooks === 'lefthook') {
    extend('package.json', pick('lefthook'), { prepare: 'lefthook install' });
    files['lefthook.yml'] = lefthook(p);
    // pnpm 12 stops on unreviewed build scripts. prepare runs lefthook install, so its postinstall is not needed.
    if (p.pm === 'pnpm') files['pnpm-workspace.yaml'] = (files['pnpm-workspace.yaml'] ?? '') + 'allowBuilds:\n  lefthook: false\n';
  }
  if (p.hooks === 'pre-commit') files['.pre-commit-config.yaml'] = preCommitConfig(p);
  if (p.extras?.includes('mypy')) {
    const manifest = posix.join(p.apiDir, 'pyproject.toml');
    files[manifest] = files[manifest].replace('dev = [', 'dev = ["mypy==2.4.1", ') +
      '\n[tool.mypy]\npython_version = "3.11"\nfiles = ["main.py", "app", "tests"]\ncheck_untyped_defs = true\nwarn_unused_ignores = true\nignore_missing_imports = true\n';
  }
}

export function toolingGuideLines(p) {
  const lines = [];
  const run = script => '`' + p.pm + ' run ' + script + '`';
  if (p.lint === 'eslint') lines.push('- ESLint checks JavaScript and TypeScript with ' + run('lint') + '. Prettier formats with ' + run('format') + ' and verifies with ' + run('format:check') + '.');
  if (p.lint === 'oxlint') lines.push('- Oxlint checks the code with ' + run('lint') + '. Prettier formats with ' + run('format') + '.');
  if (p.hooks === 'husky') lines.push('- Husky installs Git hooks on `' + p.pm + ' install`. Before each commit lint-staged fixes and formats the staged files.');
  if (p.hooks === 'lefthook') lines.push('- Lefthook installs Git hooks on `' + p.pm + ' install` and checks staged files before each commit.');
  if (p.hooks === 'pre-commit') lines.push('- Run `uvx pre-commit install` once per clone. `uvx pre-commit run --all-files` checks the whole repository.');
  if (p.extras?.includes('commitlint')) lines.push('- Commit messages follow Conventional Commits, for example `feat: add billing page`. commitlint rejects other formats.');
  if (p.extras?.includes('coverage')) lines.push('- From the web directory, ' + run('test:coverage') + ' writes a coverage report to coverage/.');
  if (p.extras?.includes('mypy')) lines.push('- From the API directory, `uv run mypy` type-checks the Python code.');
  return lines;
}
