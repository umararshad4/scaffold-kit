import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';

const workflow = '.github/workflows/scaffold-release.yml';
const assetList = '.github/scaffold-release-assets.txt';
const publishPath = (target) => '.github/workflows/scaffold-publish-' + target + '.yml';
const changesetConfig = '.changeset/config.json';
const policies = ['tags', 'release-please', 'changesets'];
export const publicationTargets = ['npm', 'pypi', 'container'];
const template = (name) => readFileSync(new URL('../templates/releases/' + name, import.meta.url), 'utf8');
const stat = (path) => lstatSync(path, { throwIfNoEntry: false });
const hash = (text) => createHash('sha256').update(text).digest('hex');

function inspect(root, relative, directory = false) {
  let path = root;
  for (const [i, part] of relative.split('/').entries()) {
    path = join(path, part);
    const entry = stat(path);
    if (!entry) return null;
    if (path === join(root, relative) && !directory) {
      if (!entry.isFile()) throw Error('Expected regular file: ' + relative);
      return readFileSync(path, 'utf8');
    }
    if (!entry.isDirectory())
      throw Error(
        'Expected a regular directory: ' +
          relative
            .split('/')
            .slice(0, i + 1)
            .join('/'),
      );
  }
  return readdirSync(path);
}

function assetConfig(patterns) {
  const names = new Set();
  for (const pattern of patterns) {
    const path = pattern.replaceAll('{version}', '1.2.3');
    const name = basename(path);
    if (
      !/^[a-z0-9_][a-z0-9_./+ -]*$/i.test(path) ||
      path !== path.trim() ||
      path.split('/').some((p) => ['', '.', '..', '.git'].includes(p)) ||
      !/^[a-z0-9_](?:[a-z0-9_.-]*[a-z0-9_-])?$/i.test(name) ||
      name === 'SHA256SUMS' ||
      names.has(name)
    ) {
      throw Error('Invalid, reserved or duplicate release asset path: ' + pattern);
    }
    names.add(name);
  }
  return [
    '# One tracked file per line. Use {version} for the tag without its v prefix.',
    ...patterns,
    '',
  ].join('\n');
}

function changesetsBranch(root, requested, currentConfig) {
  const git = (...args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' }).stdout?.trim();
  let saved;
  try {
    saved = JSON.parse(currentConfig)?.baseBranch;
  } catch {
    /* A different config will report a file conflict. */
  }
  const remote = git('symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD');
  const branch =
    requested ??
    saved ??
    (remote?.replace(/^origin\//, '') || git('symbolic-ref', '--quiet', '--short', 'HEAD') || 'main');
  if (
    typeof branch !== 'string' ||
    branch.startsWith('-') ||
    !/^[A-Za-z0-9_./-]+$/.test(branch) ||
    spawnSync('git', ['check-ref-format', 'refs/heads/' + branch]).status !== 0
  )
    throw Error('Invalid Changesets base branch: ' + branch);
  return branch;
}

function guide(policy) {
  const text = {
    tags: 'Push a maintainer-created version tag such as `v1.2.3` to run the GitHub Release workflow. A prerelease tag such as `v1.2.3-rc.1` creates a prerelease. The workflow generates GitHub release notes.\n\nList optional files in `.github/scaffold-release-assets.txt`, one relative path per line. Use asset filenames containing letters, numbers, underscores, dots or hyphens, beginning with a letter, number or underscore. The tagged checkout must contain each file. Use `{version}` for the tag without its leading v. The workflow attaches the files and a SHA-256 manifest. Download the assets together and run `sha256sum -c SHA256SUMS`. A rerun compares requested assets on an existing published release. Review an existing draft before retrying.',
    'release-please':
      'Use Conventional Commits on the GitHub default branch. Release Please opens a release pull request with a changelog and version bump. Review and merge it to create the Git tag and GitHub Release. The repository must allow GitHub Actions to create pull requests. Branch protection and token-triggered workflow rules still apply.',
    changesets:
      'Add a change entry in each relevant pull request with `npm exec --yes --package=@changesets/cli@3.1.0 -- changeset`. Select the affected packages and their semantic version bumps. After merge, the Changesets action opens or updates a version pull request against the default branch. Review package versions, changelogs and internal dependency changes before merging. The repository must allow GitHub Actions to create pull requests. Commit exactly one root JavaScript lockfile. The version workflow refreshes that lockfile and the affected package manifests.',
  }[policy];
  return (
    '# Release guide\n\n' +
    text +
    '\n\n## Optional registry publication\n\nTo preview an additional publication workflow, run `scaffold-kit release . --publish npm`, `--publish pypi` or `--publish container`. Review the changes and repeat with `--apply`. Each workflow runs manually on a selected tag in the release environment. Configure an approval rule for that environment. For npm and PyPI, register the exact repository, workflow filename and environment as a trusted publisher. For GHCR, allow the repository to write packages. For npm publication, commit package-lock.json or npm-shrinkwrap.json for the frozen npm ci build. Commit build inputs and review the generated workflow before dispatching.\n'
  );
}

function policyFiles(policy, { pkg, python, workspace, branch = 'main', assets = assetConfig([]) }) {
  if (!policies.includes(policy)) throw Error('Choose release policy tags, release-please or changesets.');
  const files = {};
  if (policy === 'tags') {
    files[workflow] = template('tags.yml');
    files[assetList] = assets;
  } else if (policy === 'release-please') {
    const type = pkg?.version ? 'node' : python ? 'python' : 'simple';
    files[workflow] = template('release-please.yml').replace('__RELEASE_TYPE__', type);
  } else {
    if (!pkg || !(workspace || (pkg.name && pkg.version))) {
      throw Error(
        'Changesets requires a package.json with a named, versioned package or JavaScript workspaces.',
      );
    }
    files[workflow] = template('changesets.yml');
    files['.github/scripts/scaffold-version.sh'] = template('version.sh');
    files[changesetConfig] =
      JSON.stringify(
        {
          $schema: 'https://unpkg.com/@changesets/config/schema.json',
          changelog: '@changesets/cli/changelog',
          commit: false,
          fixed: [],
          linked: [],
          access: 'restricted',
          baseBranch: branch,
          updateInternalDependencies: 'patch',
          ignore: [],
          privatePackages: { version: true, tag: false },
        },
        null,
        2,
      ) + '\n';
  }
  files['SCAFFOLD-RELEASE.md'] = guide(policy);
  return files;
}

export function newProjectReleaseFiles(files, policy) {
  if (!policy || policy === 'none') return {};
  const pkg = files['package.json'] ? JSON.parse(files['package.json']) : null;
  return policyFiles(policy, {
    pkg,
    python: Object.hasOwn(files, 'pyproject.toml'),
    workspace: pkg?.workspaces || Object.hasOwn(files, 'pnpm-workspace.yaml'),
  });
}

function proposed(root, options) {
  const installed = inspect(root, workflow);
  const currentPolicy = installed?.match(/^# Scaffold Kit release policy: ([\w-]+)$/m)?.[1];
  const policy = options.policy ?? currentPolicy ?? 'tags';
  if (!policies.includes(policy)) throw Error('Choose release policy tags, release-please or changesets.');
  if (options.assets && policy !== 'tags') throw Error('Asset lists require the tags policy.');
  if (options.baseBranch && policy !== 'changesets') throw Error('--base-branch applies to changesets.');
  const savedTargets = publicationTargets.filter((target) =>
    inspect(root, publishPath(target))?.startsWith('# Scaffold Kit publication: ' + target + '\n'),
  );
  const publish = [...new Set([...savedTargets, ...(options.publish ?? [])])].sort();
  if (publish.some((p) => !publicationTargets.includes(p)))
    throw Error('Choose publication target npm, pypi or container.');

  const pkgBody = inspect(root, 'package.json');
  const pkg = pkgBody === null ? null : JSON.parse(pkgBody);
  const python = inspect(root, 'pyproject.toml') !== null;
  const workspace =
    pkg?.workspaces || (policy === 'changesets' && inspect(root, 'pnpm-workspace.yaml') !== null);
  const branch =
    policy === 'changesets'
      ? changesetsBranch(root, options.baseBranch, inspect(root, changesetConfig))
      : undefined;
  const existing = policy === 'tags' ? inspect(root, assetList) : null;
  const keepAssets = !options.assets && existing !== null && currentPolicy === 'tags';
  if (keepAssets) assetConfig(existing.split(/\r?\n/).filter((p) => p && !p.startsWith('#')));
  const assets = keepAssets ? existing : assetConfig(options.assets ?? []);
  const files = policyFiles(policy, { pkg, python, workspace, branch, assets });
  const conflicts = [];
  if (publish.includes('npm') && (!pkg?.name || !pkg.version || pkg.private))
    throw Error('npm publication requires a named, versioned, publishable root package.json.');
  if (
    publish.includes('npm') &&
    !['package-lock.json', 'npm-shrinkwrap.json'].some((file) => inspect(root, file) !== null)
  ) {
    throw Error(
      'npm publication requires package-lock.json or npm-shrinkwrap.json for its frozen npm ci build.',
    );
  }
  if (publish.includes('pypi') && !python) throw Error('PyPI publication requires a root pyproject.toml.');
  if (publish.includes('container') && inspect(root, 'Dockerfile') === null)
    throw Error('Container publication requires a root Dockerfile.');
  for (const target of publish) files[publishPath(target)] = template('publish-' + target + '.yml');
  const workflows = (inspect(root, '.github/workflows', true) ?? [])
    .filter((f) => /\.ya?ml$/i.test(f))
    .sort();
  for (const file of workflows.map((f) => '.github/workflows/' + f)) {
    if (Object.hasOwn(files, file)) continue;
    const source = inspect(root, file);
    if (
      /release|publish|changeset/i.test(basename(file)) ||
      /(?:gh\s+release\s+(?:create|upload)|release-please-action@|changesets\/action@|semantic-release|action-gh-release@|release-action@|actions\/create-release@|npm\s+publish\b|gh-action-pypi-publish@)/i.test(
        source,
      )
    ) {
      conflicts.push({
        file,
        reason: 'Existing release or publication automation. Reconcile it before adding another workflow.',
      });
    }
  }
  const entries = readdirSync(root);
  for (const file of [
    '.changeset',
    'release-please-config.json',
    '.release-please-manifest.json',
    '.github/release-please-config.json',
    '.github/.release-please-manifest.json',
    ...entries.filter((x) => /^\.(?:releaserc|release-it)(?:\.|$)|^release\.config\.[cm]?js$/.test(x)),
  ]) {
    if (
      file === '.changeset' &&
      policy === 'changesets' &&
      (currentPolicy === policy || inspect(root, changesetConfig) === files[changesetConfig])
    )
      continue;
    if (stat(join(root, file))) conflicts.push({ file, reason: 'Existing release configuration.' });
  }
  const dependencies = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const otherReleaseTool = ['semantic-release', 'release-it', 'standard-version'].some(name => name in dependencies) ||
    (policy !== 'release-please' && 'release-please' in dependencies) ||
    (policy !== 'changesets' && '@changesets/cli' in dependencies);
  if (pkg?.release || otherReleaseTool)
    conflicts.push({ file: 'package.json', reason: 'Existing release configuration or dependency.' });
  const changes = [];
  for (const [file, body] of Object.entries(files)) {
    const current = inspect(root, file);
    if (current === body) continue;
    if (current !== null)
      conflicts.push({
        file,
        reason: 'An existing file has different contents. Preserve it and reconcile manually.',
      });
    else {
      const lines = body
        .trimEnd()
        .split('\n')
        .map((l) => '+' + l);
      changes.push({
        file,
        before: null,
        after: hash(body),
        diff: [
          'diff --git a/' + file + ' b/' + file,
          'new file mode 100644',
          '--- /dev/null',
          '+++ b/' + file,
          '@@ -0,0 +1,' + lines.length + ' @@',
          ...lines,
          '',
        ].join('\n'),
      });
    }
  }
  const assetPatterns = policy === 'tags' ? assets.split(/\r?\n/).filter((p) => p && !p.startsWith('#')) : [];
  return { directory: root, policy, publish, assets: assetPatterns, files, changes, conflicts, workflows };
}

function installFile(root, file, body) {
  let at = root;
  for (const part of dirname(file)
    .split('/')
    .filter((part) => part !== '.')) {
    at = join(at, part);
    try {
      mkdirSync(at);
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    if (!stat(at)?.isDirectory()) throw Error('Expected regular directory: ' + at);
  }
  const temp = join(at, '.scaffold-release-' + randomUUID());
  writeFileSync(temp, body, { flag: 'wx' });
  try {
    try {
      linkSync(temp, join(root, file));
    } catch (error) {
      if (error.code !== 'EEXIST' || inspect(root, file) !== body)
        throw Error('Release destination changed during apply: ' + file + '. Review and retry.');
    }
  } finally {
    rmSync(temp, { force: true });
  }
}

export function releaseSetup(directory, options = {}) {
  const root = realpathSync(directory);
  if (!stat(root).isDirectory()) throw Error('Expected an existing project directory.');
  const { files, ...plan } = proposed(root, options);
  if (
    options.reviewed &&
    (!isDeepStrictEqual({ ...plan, applied: false }, options.reviewed) || plan.conflicts.length)
  ) {
    throw Error('The project changed since your preview. Review the current release plan before applying.');
  }
  const applied = !!options.apply && !plan.conflicts.length;
  if (applied) for (const { file } of plan.changes) installFile(root, file, files[file]);
  return { ...plan, applied };
}

export function releaseCommand(args) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      policy: { type: 'string' },
      asset: { type: 'string', multiple: true },
      publish: { type: 'string', multiple: true },
      'base-branch': { type: 'string' },
      apply: { type: 'boolean' },
      json: { type: 'boolean' },
    },
  });
  if (positionals.length > 1)
    throw Error(
      'Usage: scaffold-kit release [directory] [--policy tags|release-please|changesets] [--asset path] [--publish npm|pypi|container] [--apply] [--json]',
    );
  const result = releaseSetup(positionals[0] ?? '.', {
    policy: values.policy,
    assets: values.asset,
    publish: values.publish,
    baseBranch: values['base-branch'],
    apply: values.apply,
  });
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    if (result.workflows.length) console.log('Existing workflows: ' + result.workflows.join(', '));
    for (const change of result.changes) console.log(change.diff.trimEnd());
    for (const conflict of result.conflicts)
      console.error('Conflict in ' + conflict.file + ': ' + conflict.reason);
    if (!result.conflicts.length)
      console.log(
        !result.changes.length
          ? 'Already configured.'
          : result.applied
            ? 'Applied. Read SCAFFOLD-RELEASE.md.'
            : 'Preview only. Repeat with --apply to write these files.',
      );
  }
  if (result.conflicts.length) process.exitCode = 1;
}
