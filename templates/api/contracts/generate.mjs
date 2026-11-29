import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const web = fileURLToPath(new URL('../', import.meta.url));
const stage = mkdtempSync(resolve(tmpdir(), 'api-schema-'));
const destination = resolve(web, 'src/api/schema.d.ts');
const temporary = destination + '.' + randomUUID();
try {
  const json = execFileSync('uv', ['run', 'python', '-m', 'app.export_openapi'], { cwd: resolve(web, '../api'), maxBuffer: 32 * 1024 * 1024 });
  const spec = resolve(stage, 'openapi.json');
  writeFileSync(spec, json);
  const require = createRequire(import.meta.url);
  const bin = resolve(dirname(require.resolve('openapi-typescript/package.json')), 'bin/cli.js');
  const declarations = resolve(stage, 'schema.d.ts');
  execFileSync(process.execPath, [bin, spec, '-o', declarations], { stdio: 'inherit' });
  const generated = readFileSync(declarations);
  const current = existsSync(destination) && readFileSync(destination);
  if (current && generated.equals(current)) {
    console.log('API types match the FastAPI application.');
  } else if (process.argv.includes('--check')) {
    throw new Error('API types have changed. Run the api:types script and commit src/api/schema.d.ts.');
  } else {
    writeFileSync(temporary, generated, { flag: 'wx' });
    renameSync(temporary, destination);
    console.log('Updated src/api/schema.d.ts.');
  }
} finally {
  rmSync(stage, { recursive: true, force: true });
  rmSync(temporary, { force: true });
}
