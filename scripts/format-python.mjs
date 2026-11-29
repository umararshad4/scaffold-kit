// Regenerate templates/maintenance/python-formatted.json after changing a Python template.
// Formats each FastAPI variant in its real layout so Ruff sorts first-party imports correctly.
// Requires uv. Usage: node scripts/format-python.mjs
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pythonVariants } from '../tests/python-variants.mjs';
import { render } from '../src/project.mjs';

const ruff = 'ruff@0.17.6';
const sha = text => createHash('sha256').update(text).digest('hex');
const table = { tool: ruff + ' check --fix, format, line-length 100', clean: new Set(), formatted: {} };
const root = mkdtempSync(join(tmpdir(), 'scaffold-ruff-'));
try {
  for (const [index, plan] of pythonVariants().entries()) {
    const dir = join(root, String(index));
    const files = render(plan, { rawPython: true });
    for (const [file, body] of Object.entries(files)) { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), body); }
    const api = join(dir, plan.apiDir);
    writeFileSync(join(api, 'ruff.toml'), 'target-version = "py311"\nline-length = 100\n');
    // Same order as the pre-commit hooks: safe lint fixes, then formatting.
    execFileSync('uvx', [ruff, 'check', '--fix', '--quiet', '--exit-zero', '.'], { cwd: api, stdio: 'inherit' });
    execFileSync('uvx', [ruff, 'format', '--quiet', '.'], { cwd: api, stdio: 'inherit' });
    for (const [file, body] of Object.entries(files)) {
      if (!file.endsWith('.py')) continue;
      const formatted = readFileSync(join(dir, file), 'utf8');
      if (formatted === body) { table.clean.add(sha(body)); continue; }
      const known = table.formatted[sha(body)];
      if (known !== undefined && known !== formatted) throw Error('One source formats two ways: ' + file);
      table.formatted[sha(body)] = formatted;
    }
  }
  const out = { tool: table.tool, clean: [...table.clean].sort(), formatted: Object.fromEntries(Object.entries(table.formatted).sort(([a], [b]) => a.localeCompare(b))) };
  writeFileSync(new URL('../templates/maintenance/python-formatted.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  console.log(out.clean.length + ' Python sources already formatted, ' + Object.keys(out.formatted).length + ' recorded.');
} finally { rmSync(root, { recursive: true, force: true }); }
