import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

export function addUserAuth(plan, files) {
  if (plan.auth !== 'session') return;
  const path = relative => posix.join(plan.apiDir, relative);
  const assets = {
    'src/auth/session.mjs': 'session.mjs',
    'scripts/migrate-auth.mjs': 'migrate.mjs',
    'migrations/auth/0001_accounts.sql': '0001_accounts.sql',
    'tests/session.test.mjs': 'session.test.mjs',
    'AUTH.md': 'AUTH.md',
  };
  for (const [target, template] of Object.entries(assets)) {
    files[path(target)] = readFileSync(new URL('../templates/api/auth/' + template, import.meta.url), 'utf8').replaceAll('{{PM}}', plan.pm);
  }
  const manifest = path('package.json');
  const pkg = JSON.parse(files[manifest]);
  pkg.dependencies['better-auth'] = '1.7.29';
  pkg.scripts['auth:migrate'] = 'node --env-file-if-exists=.env scripts/migrate-auth.mjs';
  files[manifest] = JSON.stringify(pkg, null, 2) + '\n';
  files[path('.env.example')] += '\n# Browser origin and server secret for email/password sessions. See AUTH.md.\nBETTER_AUTH_URL=\nBETTER_AUTH_SECRET=\n';
}
