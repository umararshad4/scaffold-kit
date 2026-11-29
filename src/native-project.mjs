import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { managers } from './catalog.mjs';

export const nativeManifest = 'scaffold-native.json';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// Every starter id the native adapters can record. Keep in step with src/native.mjs.
export const nativeIds = ['next', 'nuxt', 'astro', 'nest', 'tanstack-start', 'sveltekit', 'react-router', 'solid-start', 'elysia'];

export function nativeSnapshot(plan, files) {
  if (Object.hasOwn(files, nativeManifest)) throw Error('The upstream generator already owns ' + nativeManifest);
  return JSON.stringify({
    version: 1, framework: plan.id, generator: plan.generator, pm: plan.packageManager,
    packageManagerVersion: managers[plan.packageManager].version, start: plan.nextSteps.at(-1),
    files: Object.fromEntries(Object.entries(files).map(([file, bytes]) => [file, digest(bytes)])),
  }, null, 2) + '\n';
}

export function readNativeProject(dir) {
  const path = join(dir, nativeManifest);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isFile()) throw Error('Expected a regular ' + nativeManifest);
  const project = JSON.parse(readFileSync(path, 'utf8'));
  if (project.version !== 1 || !Object.hasOwn(managers, project.pm) || !/^\d+\.\d+\.\d+$/.test(project.packageManagerVersion)
    || !project.files || typeof project.files !== 'object' || Array.isArray(project.files)
    || !nativeIds.includes(project.framework)) throw Error('Invalid ' + nativeManifest);
  return { ...project, hasJs: true, python: false };
}

export function nativeDifferences(dir, project) {
  const drift = [];
  for (const [file, hash] of Object.entries(project.files)) {
    const parts = file.split('/');
    if (parts.some(p => !p || p === '.' || p === '..' || p === '.git' || /[\\:\x00-\x1f]/.test(p)) || !/^[a-f0-9]{64}$/.test(hash))
      throw Error('Invalid file record in ' + nativeManifest);
    let path = dir;
    for (const [i, part] of parts.entries()) {
      path = join(path, part);
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (!stat) { drift.push({ file, state: 'missing' }); break; }
      if (i === parts.length - 1 ? !stat.isFile() || digest(readFileSync(path)) !== hash : !stat.isDirectory()) {
        drift.push({ file, state: 'modified' }); break;
      }
    }
  }
  return drift.sort((a, b) => a.file.localeCompare(b.file));
}
