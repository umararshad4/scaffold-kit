import { linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { resolvePlan } from './catalog.mjs';
import { readConfig } from './disk.mjs';

function personalPath() {
  return join(process.env.SCAFFOLD_KIT_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'scaffold-kit'), 'default.json');
}

function preferences(stack) {
  const { name, ...settings } = resolvePlan(stack).stack;
  return settings;
}

export function personalPreset() {
  let content;
  try { content = readFileSync(personalPath(), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  return preferences(JSON.parse(content));
}

function storePreset(path, settings, replace) {
  const temporary = join(dirname(path), '.scaffold-preset-' + randomUUID());
  writeFileSync(temporary, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  try {
    if (replace) renameSync(temporary, path);
    else linkSync(temporary, path);
  } finally {
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

export function presetCommand(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { json: { type: 'boolean' } } });
  const [action, file, project] = positionals;
  let result;
  if (action === 'save' && file && positionals.length <= 3) {
    const settings = preferences(readConfig(join(resolve(project || '.'), 'stackkit.json')));
    storePreset(resolve(file), settings, false);
    result = { file: resolve(file), settings };
  } else if (action === 'use' && file && positionals.length === 2) {
    const settings = preferences(readConfig(resolve(file), { allowPreview: true }));
    mkdirSync(dirname(personalPath()), { recursive: true, mode: 0o700 });
    storePreset(personalPath(), settings, true);
    result = { file: personalPath(), settings };
  } else if (action === 'clear' && positionals.length === 1) {
    try { unlinkSync(personalPath()); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    result = { cleared: true };
  } else if (action === 'show' && positionals.length === 1) {
    result = { file: personalPath(), settings: personalPreset() };
  } else throw Error('Usage: preset save <new-file> [project-dir] | use <file> | show | clear [--json]');
  console.log(values.json ? JSON.stringify(result, null, 2) : result.cleared ? 'Personal default cleared.' :
    [result.file, result.settings ? JSON.stringify(result.settings, null, 2) : 'No personal default saved.'].join('\n'));
}
