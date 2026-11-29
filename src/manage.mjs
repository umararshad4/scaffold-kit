import { nativeDifferences, readNativeProject } from './native-project.mjs';
import { realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { availableAdditions, readProjectPlan, recipeChange } from './add.mjs';
import { releaseSetup } from './releases.mjs';
import { catalogVersion } from './catalog.mjs';
import { diagnose, differences } from './disk.mjs';
import { devCommand, installSteps } from './guide.mjs';
import { render } from './project.mjs';
import { BACK, CANCEL, openTerminal } from './terminal.mjs';

const option = (value, label, hint) => ({ value, label, hint });

function toolsFor(plan) {
  return [plan.hasJs && plan.pm + ' ' + plan.packageManagerVersion, plan.python && 'uv'].filter(Boolean).join(' + ');
}

function overview(plan, directory) {
  const details = [
    ['Project', plan.name], ['Directory', directory], ['Catalog', plan.catalogVersion],
    ['Application', plan.mode], ['Layout', plan.architecture], ['Structure', plan.structure],
    ['Frontend', plan.frontend], ['Backend', plan.backend], ['Tools', toolsFor(plan)],
    ...(plan.language ? [['Language', plan.language]] : []),
    ...(plan.router ? [['Router', plan.router], ['Components', plan.ui]] : []),
    ...(plan.runtime ? [['API runtime', plan.runtime]] : []),
    ['Styles', plan.style], ['Data', plan.database], ['ORM', plan.orm], ['Sync', plan.sync],
    ['Auth', plan.auth], ['Deployment', plan.deploy], ['CI', plan.ci ? 'GitHub Actions' : 'none'],
    ...(plan.lint ? [['Lint', plan.lint], ['Web tests', plan.testing]] : []),
    ...(plan.release ? [['Release', plan.release]] : []),
  ];
  return [...details.map(([key, value]) => key.padEnd(13) + value), '',
    ...installSteps(plan), devCommand(plan)];
}

function actions(plan) {
  const items = [
    option('overview', 'Project details', 'Stack, layout and start commands'),
    option('drift', 'Inspect recipe drift', 'Find changed and missing recipe files'),
    option('doctor', 'Check environment', 'Check local tools, packages and locks'),
  ];
  items.push(...availableAdditions(plan));
  items.push(option('release', 'Release workflows', 'Review or add GitHub release automation'));
  items.push(option('catalog-upgrade', 'Catalog upgrade', plan.catalogVersion === catalogVersion ? 'On the current catalog' : 'Review the new catalog revision'));
  items.push(option('quit', 'Close workspace', 'Return to your shell'));
  return items;
}

async function reviewChange(ui, dir, id, title) {
  ui.status({ section: title, title: 'Calculating file changes…' });
  const change = options => id === 'release' ? releaseSetup(dir, options) : recipeChange(dir, id, options);
  const preview = change();
  const { changes, conflicts, interrupted } = preview;
  if (!changes.length && !conflicts.length && !interrupted) {
    await ui.read({ section: title, title: 'Already up to date', lines: ['The recipe has no changes to apply.'] });
    return;
  }

  const files = [
    ...conflicts.map(c => option(c.file, c.file, 'Conflict · ' + c.reason)),
    ...changes.map(c => option(c.file, c.file, c.before === null ? 'New file' : c.after === null ? 'Remove file' : 'Modified file')),
  ];
  const items = [...files];
  if (!conflicts.length) items.push(option('apply', interrupted ? 'Resume operation' : 'Apply changes', 'Confirm the reviewed plan'));
  items.push(option('close', 'Back to workspace', 'Leave files as they are'));
  let selected;
  while (true) {
    const result = await ui.select({ section: title,
      title: conflicts.length ? 'Resolve conflicts before applying' : 'Review file changes',
      items, selected, searchable: true, details: value => {
        const change = changes.find(c => c.file === value);
        const conflict = conflicts.find(c => c.file === value);
        return [changes.length + ' files to write · ' + conflicts.length + ' conflicts',
          ...(interrupted ? ['Interrupted operation'] : []), '',
          ...(conflict ? [conflict.reason] : change ? change.diff.split('\n').slice(4, 12) : [])];
      } });
    if (result === BACK || result === 'close') return;
    selected = result;
    if (result !== 'apply') {
      const conflict = conflicts.find(c => c.file === result);
      const lines = conflict ? [conflict.reason, '', 'Resolve the overlap and preview again.'] :
        changes.find(c => c.file === result).diff.trimEnd().split('\n');
      await ui.read({ section: title, title: result, lines, format: conflict ? 'text' : 'diff' });
      continue;
    }
    const confirm = await ui.select({ section: title, title: 'Write the reviewed changes?',
      items: [option('back', 'Keep reviewing', 'Leave the project untouched'),
        option('yes', interrupted ? 'Resume now' : 'Apply now', 'Write this plan to disk')],
      details: () => [dir, ...changes.map(c => c.file)] });
    if (confirm !== 'yes') continue;
    ui.status({ section: title, title: 'Applying reviewed changes…' });
    const applied = change({ apply: true, reviewed: preview });
    const lines = [applied.changes.length + ' files updated.', id === 'release' ? 'Read SCAFFOLD-RELEASE.md for release instructions.' : 'Read README.md for the updated project instructions.'];
    if (applied.changes.some(c => /(?:^|\/)(?:package\.json|pyproject\.toml)$/.test(c.file)))
      lines.push('', 'Refresh the project lockfiles:', ...installSteps(readProjectPlan(dir)));
    await ui.read({ section: title, title: 'Changes applied', lines });
    return;
  }
}

async function workspace(ui, dir) {
  let selected = 'overview';
  while (true) {
    const native = readNativeProject(dir);
    if (native) {
      const picked = await ui.select({ section: native.framework, title: 'Manage official starter', items: [
        option('details', 'Project details', native.generator), option('drift', 'Inspect generated files'),
        option('doctor', 'Check environment'), option('quit', 'Close workspace')] });
      if (picked === BACK || picked === 'quit') return;
      const lines = picked === 'drift' ? nativeDifferences(dir, native).map(c => c.state + '  ' + c.file)
        : picked === 'doctor' ? diagnose(native, dir).map(c => (c.ok ? 'OK  ' : 'CHECK  ') + c.detail)
        : [dir, native.generator, native.pm + ' install', native.start, 'Configure releases with scaffold-kit release .'];
      await ui.read({ section: native.framework, title: picked, lines: lines.length ? lines : ['Generated files match the initial snapshot.'] });
      continue;
    }
    const plan = readProjectPlan(dir);
    const items = actions(plan);
    const section = plan.name + ' / Workspace';
    selected = await ui.select({ section, title: 'Manage this project', items, selected, searchable: true,
      details: () => [plan.name, [plan.hasWeb && plan.frontend, plan.hasApi && plan.backend].filter(Boolean).join(' + '),
        plan.architecture + ' · ' + toolsFor(plan), 'Catalog ' + plan.catalogVersion] });
    if (selected === BACK || selected === 'quit') return;
    try {
      if (selected === 'overview') {
        await ui.read({ section, title: 'Project details', lines: overview(plan, dir) });
      } else if (selected === 'drift') {
        const drift = differences(dir, render(plan));
        await ui.read({ section, title: 'Recipe drift', lines: drift.length ?
          drift.map(c => c.state.padEnd(10) + c.file) : ['All recipe-owned files match this catalog.'] });
      } else if (selected === 'doctor') {
        ui.status({ section, title: 'Checking the local toolchain…' });
        const checks = diagnose(plan, dir);
        await ui.read({ section, title: 'Environment checks',
          lines: checks.flatMap(c => [(c.ok ? 'OK     ' : 'CHECK  ') + c.item, '       ' + c.detail, '']) });
      } else {
        await reviewChange(ui, dir, selected, items.find(item => item.value === selected).label);
      }
    } catch (error) {
      if (error === CANCEL) throw error;
      await ui.read({ section, title: 'Operation stopped', lines: error.message.split('\n') });
    }
  }
}

export async function manageCommand(args) {
  const { positionals } = parseArgs({ args, allowPositionals: true });
  if (positionals.length > 1) throw Error('Usage: scaffold-kit manage [directory]');
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error('Project management needs a terminal. Use doctor, diff, add or upgrade with --json in scripts.');
  const dir = realpathSync(positionals[0] ?? '.');
  const ui = openTerminal({ title: 'Project workspace' });
  try { await workspace(ui, dir); }
  catch (error) { if (error !== CANCEL) throw error; }
  finally { ui.close(); }
}
