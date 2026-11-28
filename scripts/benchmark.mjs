import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const { values } = parseArgs({ options: { 'vite-cli': { type: 'string' } } });
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const profiles = [
  ['kit-react', name => [cli, 'create', name, '--preset', 'web']],
  ['kit-fullstack', name => [cli, 'create', name, '--preset', 'python-web', '--style', 'tailwind', '--auth', 'bearer', '--ci', '--deploy', 'docker']],
];
if (values['vite-cli']) profiles.push(['create-vite-react', name => [values['vite-cli'], name, '--template', 'react', '--no-interactive']]);
const samples = Object.fromEntries(profiles.map(([name]) => [name, []]));
const dir = mkdtempSync(join(tmpdir(), 'scaffold-kit-bench-'));
try {
  for (let round = 0; round < 17; round++) {
    for (let i = 0; i < profiles.length; i++) {
      const [id, args] = profiles[(round + i) % profiles.length];
      const project = 'bench-' + round + '-' + i;
      const start = performance.now();
      const r = spawnSync(process.execPath, args(project), { cwd: dir, encoding: 'utf8', timeout: 15000 });
      const elapsed = performance.now() - start;
      if (r.status !== 0) throw Error(id + ': ' + (r.stderr || r.error?.message || r.stdout));
      if (round >= 2) samples[id].push(elapsed);
    }
  }
  for (const [name, times] of Object.entries(samples)) {
    times.sort((a, b) => a - b);
    const percentile = p => Math.round(times[Math.ceil(p * times.length) - 1]);
    console.log(name, 'n=' + times.length, 'median=' + percentile(0.5) + 'ms', 'p95=' + percentile(0.95) + 'ms');
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
