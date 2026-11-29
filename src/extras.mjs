import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { managers } from './catalog.mjs';
import { installSteps } from './guide.mjs';

const json = value => JSON.stringify(value, null, 2) + '\n';
const has = (p, id) => p.extras?.includes(id);
const checkout = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const codeql = 'f3bbb05694c2f74569081c28664c0866d64dec21 # v4.39.3';
const licenses = { mit: 'MIT', 'apache-2.0': 'Apache-2.0', isc: 'ISC' };
const year = p => p.catalogVersion.slice(0, 4);

function licenseText(p) {
  const text = readFileSync(new URL('../templates/licenses/' + p.license + '.txt', import.meta.url), 'utf8');
  const holder = p.name + ' contributors';
  return text.replace('<year> <copyright holders>', year(p) + ' ' + holder).replace('<year> <owner>', year(p) + ' ' + holder)
    .split('\n').map(line => line.trimEnd()).join('\n').trimEnd() + '\n';
}

function recommendations(p) {
  const ids = [];
  if (has(p, 'editorconfig')) ids.push('EditorConfig.EditorConfig');
  if (p.lint === 'biome') ids.push('biomejs.biome');
  if (p.lint === 'eslint') ids.push('dbaeumer.vscode-eslint', 'esbenp.prettier-vscode');
  if (p.lint === 'oxlint') ids.push('oxc.oxc-vscode', 'esbenp.prettier-vscode');
  if (p.frontend === 'vue') ids.push('Vue.volar');
  if (p.frontend === 'svelte') ids.push('svelte.svelte-vscode');
  if (p.style === 'tailwind') ids.push('bradlc.vscode-tailwindcss');
  if (p.python) ids.push('ms-python.python', ...(p.lint === 'ruff' ? ['charliermarsh.ruff'] : []));
  if (p.testing === 'vitest') ids.push('vitest.explorer');
  return ids;
}

function vscodeSettings(p) {
  const formatter = { biome: 'biomejs.biome', eslint: 'esbenp.prettier-vscode', oxlint: 'esbenp.prettier-vscode' }[p.lint];
  const settings = { 'editor.formatOnSave': true, ...(formatter && { 'editor.defaultFormatter': formatter }) };
  if (p.lint === 'biome') settings['editor.codeActionsOnSave'] = { 'source.fixAll.biome': 'explicit' };
  if (p.lint === 'eslint') settings['editor.codeActionsOnSave'] = { 'source.fixAll.eslint': 'explicit' };
  if (p.python) {
    settings['python.defaultInterpreterPath'] = posix.join(p.apiDir || '.', '.venv/bin/python');
    if (p.lint === 'ruff') settings['[python]'] = { 'editor.defaultFormatter': 'charliermarsh.ruff' };
  }
  return settings;
}

function devcontainer(p) {
  const setup = [];
  if (p.hasJs && (p.pm === 'pnpm' || p.pm === 'yarn')) setup.push('corepack enable');
  if (p.hasJs && (p.pm === 'bun' || p.runtime === 'bun')) setup.push('npm install --global bun@' + managers.bun.version);
  if (p.python) setup.push('python3 -m pip install --user uv==0.13.10');
  const ports = [p.hasWeb && 5173, p.remoteDir && 5174, p.hasApi && 3001].filter(Boolean);
  return json({
    name: p.name,
    image: p.hasJs ? 'mcr.microsoft.com/devcontainers/typescript-node:3-24-bookworm' : 'mcr.microsoft.com/devcontainers/python:1-3.13-bookworm',
    ...(p.hasJs && p.python && { features: { 'ghcr.io/devcontainers/features/python:1': { version: '3.13' } } }),
    forwardPorts: ports,
    postCreateCommand: [...setup, ...installSteps(p)].join(' && '),
    customizations: { vscode: { extensions: recommendations(p), settings: vscodeSettings(p) } },
  });
}

function community(p, files) {
  const checks = p.hasJs ? [p.pm + ' run build', ...(p.lint !== 'none' && p.lint !== 'ruff' ? [p.pm + ' run lint'] : []), ...(p.hasApi ? [p.pm + ' run test'] : [])]
    : ['uv run python -m unittest discover -s tests'];
  files['CONTRIBUTING.md'] = ['# Contributing to ' + p.name, '',
    'Thanks for helping. This guide covers local setup, the checks every change must pass and how to propose a change.', '',
    '## Set up', '', 'Follow **Start locally** in [README.md](./README.md). Install the exact tool versions it names.', '',
    '## Make a change', '',
    '1. Create a branch from `main`.',
    '2. Keep each pull request focused on one change and include tests for behavior changes.',
    '3. Run the checks below before pushing.',
    '4. ' + (has(p, 'commitlint') ? 'Write commit messages in the Conventional Commits format, for example `fix: handle empty carts`. A commit-msg hook enforces it.' : 'Write commit messages that explain why the change is needed.'),
    '5. Open a pull request and complete its template.', '',
    '## Checks', '', '~~~sh', ...checks, '~~~', '',
    'Report security issues privately as described in [SECURITY.md](./SECURITY.md), not in public issues.', ''].join('\n');
  files['CODE_OF_CONDUCT.md'] = ['# Code of conduct', '',
    'This project adopts the [Contributor Covenant, version 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/).', '',
    'Everyone who participates is expected to be respectful, assume good intent and keep feedback about the work.', '',
    'Report unacceptable behavior privately to the maintainers. Replace this line with a monitored contact address before publishing the repository.', ''].join('\n');
  files['SECURITY.md'] = ['# Security policy', '',
    '## Report a vulnerability', '',
    'Use **Report a vulnerability** on the repository Security tab to open a private advisory. Do not file public issues for security problems.', '',
    'Include the affected version or commit, steps to reproduce and the impact you observed. Maintainers acknowledge reports within five working days.', '',
    '## Supported versions', '', 'Security fixes target the latest release on `main`.', ''].join('\n');
  files['.github/ISSUE_TEMPLATE/bug_report.yml'] = ['name: Bug report', 'description: Report something that does not work as documented.', 'labels: [bug]', 'body:',
    '  - type: textarea', '    id: what-happened', '    attributes:', '      label: What happened?', '      description: Include the steps to reproduce and what you expected.', '    validations:', '      required: true',
    '  - type: input', '    id: version', '    attributes:', '      label: Version or commit', '    validations:', '      required: true',
    '  - type: textarea', '    id: logs', '    attributes:', '      label: Relevant output', '      render: shell', ''].join('\n');
  files['.github/ISSUE_TEMPLATE/feature_request.yml'] = ['name: Feature request', 'description: Suggest a change or a new capability.', 'labels: [enhancement]', 'body:',
    '  - type: textarea', '    id: problem', '    attributes:', '      label: What problem would this solve?', '    validations:', '      required: true',
    '  - type: textarea', '    id: proposal', '    attributes:', '      label: Proposed solution', ''].join('\n');
  files['.github/ISSUE_TEMPLATE/config.yml'] = 'blank_issues_enabled: false\n';
  files['.github/pull_request_template.md'] = ['## What changed', '', '## Why', '', '## How it was tested', '', '- [ ] Checks in CONTRIBUTING.md pass', '- [ ] Docs updated where behavior changed', ''].join('\n');
}

function codeowners(p) {
  const dirs = [p.webDir, p.apiDir, p.remoteDir].filter(Boolean);
  return ['# Owners are requested for review when a pull request touches their paths. The last matching line wins.',
    '# Replace the example teams, then uncomment. See https://docs.github.com/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners',
    '# * @your-org/maintainers', ...dirs.map(dir => '# /' + dir + '/ @your-org/' + dir.split('/').at(-1) + '-team'), '# /.github/ @your-org/maintainers', ''].join('\n');
}

function codeqlWorkflow(p) {
  const languages = [p.hasJs && 'javascript-typescript', p.python && 'python', 'actions'].filter(Boolean);
  return `name: CodeQL
on:
  push:
    branches: [main]
  pull_request:
  schedule:
    - cron: '27 4 * * 1'
permissions:
  contents: read
jobs:
  analyze:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    permissions:
      contents: read
      security-events: write
    strategy:
      fail-fast: false
      matrix:
        language: [${languages.join(', ')}]
    steps:
      - uses: ${checkout}
        with:
          persist-credentials: false
      - uses: github/codeql-action/init@${codeql}
        with:
          languages: \${{ matrix.language }}
          build-mode: none
      - uses: github/codeql-action/analyze@${codeql}
        with:
          category: /language:\${{ matrix.language }}
`;
}

const gitleaksWorkflow = `name: Secret scan
on: [push, pull_request]
permissions:
  contents: read
jobs:
  gitleaks:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: ${checkout}
        with:
          fetch-depth: 0
          persist-credentials: false
      - name: Scan history for committed secrets
        run: docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:v8.30.1 git /repo --redact --verbose
`;

function dependabot(p) {
  const updates = [];
  const entry = (ecosystem, directory) => updates.push(`  - package-ecosystem: ${ecosystem}\n    directory: "${directory}"\n    schedule:\n      interval: weekly\n    groups:\n      minor-and-patch:\n        update-types: [minor, patch]`);
  if (p.hasJs) entry(p.pm === 'bun' ? 'bun' : 'npm', '/');
  if (p.python) entry('uv', '/' + (p.apiDir || ''));
  if (p.ci || p.release !== 'none' || has(p, 'codeql') || has(p, 'gitleaks')) entry('github-actions', '/');
  if (['docker', 'render', 'fly', 'railway'].includes(p.deploy)) entry('docker', '/');
  return 'version: 2\nupdates:\n' + updates.join('\n') + '\n';
}

function turbo(p, files) {
  files['turbo.json'] = json({ $schema: 'https://turborepo.com/schema.json', tasks: {
    build: { dependsOn: ['^build'], outputs: ['dist/**'] },
    test: { dependsOn: ['^build'] },
    typecheck: {},
    dev: { cache: false, persistent: true },
  } });
  const root = JSON.parse(files['package.json']);
  root.scripts = { ...root.scripts, build: 'turbo run build', ...(root.scripts.test && { test: 'turbo run test' }) };
  root.devDependencies = { ...root.devDependencies, turbo: '2.11.11' };
  files['package.json'] = json(root);
}

export function addExtras(p, files) {
  if (p.license && p.license !== 'none') {
    files.LICENSE = licenseText(p);
    if (files['package.json']) {
      const root = JSON.parse(files['package.json']);
      root.license = licenses[p.license];
      files['package.json'] = json(root);
    }
  }
  if (p.updates === 'renovate') files['renovate.json'] = json({ $schema: 'https://docs.renovatebot.com/renovate-schema.json',
    extends: ['config:recommended'], lockFileMaintenance: { enabled: true },
    packageRules: [{ matchUpdateTypes: ['minor', 'patch'], groupName: 'minor and patch updates' }] });
  if (p.updates === 'dependabot') files['.github/dependabot.yml'] = dependabot(p);
  if (has(p, 'turborepo')) turbo(p, files);
  if (has(p, 'editorconfig')) files['.editorconfig'] = ['root = true', '', '[*]', 'charset = utf-8', 'end_of_line = lf', 'insert_final_newline = true',
    'trim_trailing_whitespace = true', 'indent_style = space', 'indent_size = 2', '', '[*.py]', 'indent_size = 4', '', '[*.md]', 'trim_trailing_whitespace = false', ''].join('\n');
  if (has(p, 'vscode')) {
    files['.vscode/extensions.json'] = json({ recommendations: recommendations(p) });
    files['.vscode/settings.json'] = json(vscodeSettings(p));
  }
  if (has(p, 'nvmrc')) files['.nvmrc'] = files['.node-version'] = '24\n';
  if (has(p, 'devcontainer')) files['.devcontainer/devcontainer.json'] = devcontainer(p);
  if (has(p, 'community')) community(p, files);
  if (has(p, 'codeowners')) files['.github/CODEOWNERS'] = codeowners(p);
  if (has(p, 'codeql')) files['.github/workflows/codeql.yml'] = codeqlWorkflow(p);
  if (has(p, 'gitleaks')) files['.github/workflows/secrets.yml'] = gitleaksWorkflow;
}

export function extrasGuideLines(p) {
  const lines = [];
  if (p.license && p.license !== 'none') lines.push('- Licensed under ' + licenses[p.license] + '. See LICENSE.');
  if (p.updates === 'renovate') lines.push('- Install the Renovate GitHub app on the repository. It reads renovate.json and groups minor and patch updates.');
  if (p.updates === 'dependabot') lines.push('- Dependabot reads .github/dependabot.yml and opens weekly grouped update pull requests after you push.');
  if (has(p, 'turborepo')) lines.push('- Turborepo runs and caches workspace builds and tests through `' + p.pm + ' run build` and `' + p.pm + ' run test`.');
  if (has(p, 'editorconfig') || has(p, 'vscode')) lines.push('- Editor settings live in ' + [has(p, 'editorconfig') && '.editorconfig', has(p, 'vscode') && '.vscode/'].filter(Boolean).join(' and ') + '. Open the folder in VS Code to get the recommended extensions.');
  if (has(p, 'nvmrc')) lines.push('- .nvmrc and .node-version select Node.js 24 in nvm, fnm, Volta-compatible and mise shells.');
  if (has(p, 'devcontainer')) lines.push('- Reopen in a dev container to get Node.js' + (p.python ? ', Python and uv' : '') + ' with dependencies installed.');
  if (has(p, 'community')) lines.push('- CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md and GitHub issue and pull request templates are included. Add a contact address to CODE_OF_CONDUCT.md before publishing.');
  if (has(p, 'codeowners')) lines.push('- Edit .github/CODEOWNERS with your teams to request reviews automatically.');
  if (has(p, 'codeql')) lines.push('- CodeQL scans pushes to main, pull requests and a weekly schedule. Results appear on the Security tab.');
  if (has(p, 'gitleaks')) lines.push('- The secret scan workflow checks the full Git history with gitleaks on every push and pull request.');
  return lines;
}
