// Run against the static build, or pass SCAFFOLD_DOCS_URL to check a deployment.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { unstable_dev } from 'wrangler';
import { createHash } from 'node:crypto';
import { resolvePlan } from '../../src/catalog.mjs';
import { render } from '../../src/project.mjs';
import cli from '../../package.json' with { type: 'json' };
import { directory } from '../../src/directory.mjs';

const { chromium } = await import(process.env.SCAFFOLD_PLAYWRIGHT || 'playwright-core');
const server = process.env.SCAFFOLD_DOCS_URL ? null : await unstable_dev('.worker/index.mjs', { config: './wrangler.jsonc', local: true, port: 0, ip: '127.0.0.1', logLevel:'error', experimental: { disableExperimentalWarning:true, showInteractiveDevSession:false, watch:false } });
const url = process.env.SCAFFOLD_DOCS_URL || 'http://127.0.0.1:' + server.port;
const images = process.env.SCAFFOLD_SCREENSHOTS;
if (images) mkdirSync(images, { recursive: true });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.SCAFFOLD_CHROME });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  for (const query of ['?frontend=bogus','?ci=maybe','?ci=true&ci=false','?extra=unexpected']) {
    assert.equal((await page.request.get(new URL('/api/plan' + query,url).href)).status(), 400, query);
  }
  assert.equal((await page.request.post(new URL('/api/plan',url).href)).status(), 405);
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('heading', {name:'Compose your full stack.'}).waitFor();
  await page.locator('[data-status]').filter({hasText:'generated files'}).waitFor();
  assert.equal(await page.locator('h1').count(), 1);
  assert.equal(await page.locator('html[data-has-sidebar]').count(), 0);
  if (images) await page.screenshot({ path: join(images, 'install-desktop.png') });
  await page.getByRole('button',{name:'Copy launch command'}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()), 'npm create ' + cli.name.replace('create-', '') + '@latest');
  await page.locator('[data-example=hono]').click();
  await page.locator('[data-status]').filter({hasText:'generated files'}).waitFor();
  const shared = new URL(page.url());
  const response = await page.request.get(new URL('/api/plan' + shared.search, url).href);
  assert.equal(response.status(),200);
  const data=await response.json();
  const local=render(resolvePlan(data.stack));
  assert.equal(data.files.length, Object.keys(local).length);
  for (const {path,hash} of data.files) assert.equal(hash,createHash('sha256').update(local[path]).digest('hex'),path);
  await page.getByRole('button',{name:'Changes from starter'}).click();
  assert.match(await page.locator('[data-files]').innerText(), /backend: fastapi → hono/);
  assert.match(await page.locator('[data-files]').innerText(), /Added|Changed|Removed/);
  await page.getByRole('button',{name:'Share this recipe'}).click();
  const copied=new URL(await page.evaluate(()=>navigator.clipboard.readText()));
  assert.equal(copied.search,shared.search);
  await page.goto(copied.href);
  await page.locator('[data-status]').filter({hasText:'generated files'}).waitFor();
  assert.equal(await page.locator('[data-example=hono]').getAttribute('aria-pressed'),'true');
  await page.getByLabel('Project directory').fill('my-workspace');
  await page.getByRole('button',{name:'Apply',exact:true}).click();
  assert.equal(new URL(page.url()).searchParams.get('name'),'my-workspace');
  assert.match(await page.locator('[data-command]').textContent(), /my-workspace/);
  // Composer tabs mirror the catalog categories: each tab holds only that category's recipe settings.
  for (const group of directory.filter(g => !['maintenance'].includes(g.id))) {
    const expected = group.rows.filter(r => r.kind === 'recipe' && r.id !== 'presets' && r.id !== 'python').map(r => r.multi ? 'extras' : r.id);
    await page.locator('[data-part=' + group.id + ']').click();
    const shown = await page.locator('[data-section=' + group.id + '] fieldset').evaluateAll(sets => sets.map(f => f.dataset.field));
    assert.deepEqual(shown, expected, group.id + ' tab');
  }
  await page.locator('[data-part=frontend]').click();
  assert.ok(await page.locator('[data-section=frontend] .starters a', { hasText: 'TanStack Start' }).isVisible());
  await page.locator('[data-field=query] button[data-value=tanstack-query]').click();
  await page.locator('[data-status]').filter({hasText:'generated files'}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('query'), 'tanstack-query');
  // Extras are multi-select: two can be on at once, and a second click turns one off.
  await page.locator('[data-part=toolchain]').click();
  await page.locator('[data-field=lint] button[data-value=eslint]').click();
  await page.locator('[data-status]').filter({hasText:'generated files'}).waitFor();
  for (const extra of ['editorconfig', 'vscode']) {
    await page.locator('[data-field=extras] button[data-value=' + extra + ']').click();
    await page.locator('[data-status]').filter({hasText:'generated files'}).waitFor();
  }
  assert.equal(new URL(page.url()).searchParams.get('extras'), 'editorconfig,vscode');
  assert.equal(await page.locator('[data-field=extras] button[data-value=commitlint]').getAttribute('aria-disabled'), 'true');
  await page.locator('[data-field=extras] button[data-value=editorconfig]').click();
  await page.locator('[data-status]').filter({hasText:'generated files'}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('extras'), 'vscode');
  await page.locator('[data-part=backend]').click();
  await page.locator('[data-field=backend] button[data-value=express]').click();
  const unavailable=page.locator('[data-field=runtime] [data-value=bun]');
  assert.equal(await unavailable.getAttribute('aria-disabled'),'true');
  await unavailable.dispatchEvent('click');
  assert.match(await page.locator('[data-notice]').textContent(), /requires Hono/);
  await page.goto(new URL('/guides/quickstart/',url).href);
  await page.locator('kit-install button[data-command]').filter({hasText:'pnpm'}).click();
  await page.locator('kit-install [data-copy]').click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()), 'pnpm dlx ' + cli.name + '@latest');
  await page.goto(new URL('/reference/catalog/',url).href);
  const search=page.getByRole('searchbox',{name:'Filter supported options'});
  const groups=page.locator('stack-directory [data-group]:visible');
  await search.fill('shadcn');
  assert.ok(await groups.count() >= 1);
  const frontend = page.locator('[data-group=frontend]');
  assert.ok(await frontend.isVisible());
  await frontend.locator('a').filter({hasText:'shadcn/ui (Radix)'}).first().click();
  assert.equal(new URL(page.url()).searchParams.get('ui'),'shadcn-radix');
  await page.goBack();
  await search.fill('no-such-option');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await groups.count(), directory.length);
  assert.ok(await search.evaluate(el => el === document.activeElement));
  await page.getByRole('button', { name: 'Frontend', exact: true }).click();
  assert.equal(await groups.count(), 1);
  assert.equal(await groups.locator('.kind.starter').count(), 1);
  await groups.locator('a', { hasText: 'SvelteKit' }).click();
  assert.equal(new URL(page.url()).pathname, '/guides/native/');
  assert.equal(new URL(page.url()).hash, '#sveltekit');
  await page.goto(new URL('/reference/catalog/', url).href);
  const visibleRows = page.locator('stack-directory [data-row]:visible');
  assert.equal(await visibleRows.count(), directory.flatMap(g => g.rows).length);
  await page.getByRole('button', { name: /Search docs/i }).click();
  await page.locator('dialog[open] input').fill('SQLite');
  await page.locator('dialog .pagefind-ui__result-link').first().waitFor();
  await page.keyboard.press('Escape');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    for (const path of ['/', '/reference/catalog/', '/guides/quickstart/']) {
      await page.goto(new URL(path, url).href);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' overflow at ' + width);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  if (images) await page.screenshot({ path: join(images, 'install-mobile.png') });
  await page.goto(new URL('/reference/catalog/',url).href);
  await page.getByRole('combobox', { name: 'Show category' }).selectOption('backend');
  assert.equal(await groups.count(), 1);
  assert.equal(await groups.getAttribute('data-group'), 'backend');
  await page.locator('[popovertarget="starlight__sidebar"]').first().click();
  await page.locator('#starlight__sidebar').getByRole('link', { name: 'Terminal builder' }).click();
  assert.equal(new URL(page.url()).pathname, '/guides/builder/');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.locator('starlight-theme-select select').first().selectOption('dark');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  if (images) await page.screenshot({ path: join(images, 'install-dark.png') });
  assert.deepEqual(errors, []);
  console.log('PASS - shared recipe round-trip, generated file and hash parity, copy, incompatibility explanations, keyboard controls, catalog/filter/reset, guide navigation, search, dark mode and layout at five widths.');
} finally {
  await browser?.close();
  await server?.stop();
}
