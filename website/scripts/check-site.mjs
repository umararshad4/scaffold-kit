import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('../dist/', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const pages = readdirSync(output, { recursive: true }).filter(path => path.endsWith('.html'));
const targets = new Map();
const read = file => readFileSync(join(output, file), 'utf8');

for (const page of pages) {
  const path = '/' + page.replaceAll('\\', '/').replace(/index\.html$/, '');
  const headingIds = new Set([...read(page).matchAll(/\sid="([^"]+)"/g)].map(match => match[1]));
  targets.set(path, headingIds);
  if (path.endsWith('/')) targets.set(path + 'index.html', headingIds);
  else targets.set(path.replace(/\.html$/, ''), headingIds);
}

let checked = 0;
for (const page of pages) {
  const current = new URL(page.replaceAll('\\', '/').replace(/index\.html$/, ''), manifest.homepage);
  for (const [, raw] of read(page).matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const url = new URL(raw.replaceAll('&amp;', '&'), current);
    if (url.origin !== current.origin) continue;
    const path = decodeURIComponent(url.pathname);
    const pageIds = targets.get(path) ?? targets.get(path.endsWith('/') ? path.slice(0, -1) : path + '/');
    if (!pageIds && !existsSync(join(output, path))) throw Error(page + ' links to missing ' + raw);
    if (url.hash && pageIds && !pageIds.has(decodeURIComponent(url.hash.slice(1)))) {
      throw Error(page + ' links to missing anchor ' + raw);
    }
    checked++;
  }
}
assert.ok(targets.has('/guides/quickstart/') && targets.has('/reference/commands/') && targets.has('/404.html'));
assert.ok(read('guides/quickstart/index.html').includes(manifest.name + '-' + manifest.version + '.tgz'), 'Install guide must reference the current CLI archive.');
assert.ok(existsSync(join(output, 'pagefind/pagefind.js')), 'Missing production search index.');
console.log('Verified ' + pages.length + ' pages, ' + checked + ' internal links/assets, release install path and search bundle.');

const { directory } = await import('../../src/directory.mjs');
const { choices } = await import('../../src/catalog.mjs');
const rows = directory.flatMap(group => group.rows);
for (const [key, values] of Object.entries(choices)) {
  assert.deepEqual(rows.find(row => row.id === key)?.options.map(o => o.value), values, 'Catalog coverage for ' + key);
}
for (const target of ['index.html', 'reference/catalog/index.html']) {
  const html = read(target);
  for (const row of rows) {
    const match = html.match(new RegExp('data-row="' + row.id + '"[^>]*>(.*?)</dd>', 's'));
    assert.ok(match, target + ' missing ' + row.id);
    for (const { value } of row.options) assert.ok(match[1].includes('data-value="' + value + '"'), row.id + '/' + value);
  }
}
const installer = read('install.cjs');
assert.equal(installer, readFileSync(new URL('../public/install.cjs', import.meta.url), 'utf8'));
for (const target of ['index.html', 'guides/quickstart/index.html']) {
  for (const curl of ['curl', 'curl.exe']) assert.ok(read(target).includes(curl + ' -fsSL ' + manifest.homepage + 'install.cjs | node'), target);
}
console.log('Verified the installer, both copy commands and ' + rows.length + ' capability rows across ' + directory.length + ' categories.');
