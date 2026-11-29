// Run against the static build, or pass SCAFFOLD_DOCS_URL to check a deployment.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { preview } from 'astro';
import cli from '../../package.json' with { type: 'json' };
import { directory } from '../../src/directory.mjs';

const { chromium } = await import(process.env.SCAFFOLD_PLAYWRIGHT || 'playwright-core');
const server = process.env.SCAFFOLD_DOCS_URL ? null : await preview({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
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
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('heading', { name: 'Install Scaffold Kit', exact: true }).waitFor();
  const search = page.getByRole('searchbox', { name: 'Filter supported options' });
  await search.waitFor();
  const groups = page.locator('stack-directory [data-group]:visible');
  assert.equal(await groups.count(), directory.length);
  if (images) await page.screenshot({ path: join(images, 'install-desktop.png') });
  for (const [radio, exe] of [['Windows', 'curl.exe'], ['macOS / Linux', 'curl']]) {
    await page.getByRole('radio', { name: radio }).focus();
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'Copy install command' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), exe + ' -fsSL ' + cli.homepage + 'install.cjs | node');
  }
  await search.fill('shadcn');
  assert.equal(await groups.count(), 1);
  assert.equal(await groups.getAttribute('data-group'), 'frontend');
  await groups.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.ok(await groups.locator('details').getAttribute('open') !== null);
  await search.fill('no-such-option');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await groups.count(), directory.length);
  assert.ok(await search.evaluate(el => el === document.activeElement));
  await page.getByRole('button', { name: 'Official starters', exact: true }).click();
  assert.equal(await groups.count(), 1);
  await groups.getByRole('link', { name: 'Guide for Official starters' }).click();
  assert.equal(new URL(page.url()).pathname, '/guides/native/');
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
  await page.getByRole('combobox', { name: 'Show category' }).selectOption('data');
  assert.equal(await groups.count(), 1);
  assert.equal(await groups.getAttribute('data-group'), 'data');
  await page.locator('[popovertarget="starlight__sidebar"]').first().click();
  await page.locator('#starlight__sidebar').getByRole('link', { name: 'Terminal builder' }).click();
  assert.equal(new URL(page.url()).pathname, '/guides/builder/');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.locator('starlight-theme-select select').first().selectOption('dark');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  if (images) await page.screenshot({ path: join(images, 'install-dark.png') });
  assert.deepEqual(errors, []);
  console.log('PASS - copy on both platform tabs, keyboard controls, catalog/filter/reset, guide navigation, search, dark mode and layout at five widths.');
} finally {
  await browser?.close();
  await server?.stop();
}
