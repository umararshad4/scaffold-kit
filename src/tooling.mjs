import { posix } from 'node:path';

export function addTooling(p, files) {
  const json = value => JSON.stringify(value, null, 2) + '\n';
  function extend(path, deps, scripts) {
    const pkg = JSON.parse(files[path]);
    pkg.devDependencies = { ...pkg.devDependencies, ...deps };
    Object.assign(pkg.scripts, scripts);
    files[path] = json(pkg);
  }
  if (p.lint === 'biome') {
    extend('package.json', { '@biomejs/biome': '2.6.9' }, { lint: 'biome lint .', format: 'biome format --write .' });
    files['biome.json'] = json({ vcs: { enabled: true, clientKind: 'git', useIgnoreFile: true },
      ...(p.style === 'tailwind' && { css: { parser: { tailwindDirectives: true } } }), formatter: { enabled: true }, linter: { enabled: true } });
  }
  if (p.lint === 'ruff') {
    const manifest = posix.join(p.apiDir, 'pyproject.toml');
    files[manifest] = files[manifest].replace('dev = [', 'dev = ["ruff==0.17.6", ');
    files[posix.join(p.apiDir, 'ruff.toml')] = 'target-version = "py311"\nline-length = 100\n';
  }
  if (p.testing === 'vitest') {
    extend(posix.join(p.webDir, 'package.json'), { vitest: '5.1.2' }, { 'test:web': 'vitest run' });
    const test = "import { expect, test } from 'vitest';\nimport { toggleItem } from '../src/checklist.js';\ntest('completes a checklist item without mutating the previous state', () => {\n  const items = [{ label: 'Ship', done: false }];\n  expect(toggleItem(items, 0)[0].done).toBe(true);\n  expect(items[0].done).toBe(false);\n});\n";
    files[posix.join(p.webDir, 'tests/checklist.test.js')] = test;
  }
}
