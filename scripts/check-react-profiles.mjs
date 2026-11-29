// Run with playwright-core installed for verification, or point SCAFFOLD_PLAYWRIGHT at its index.mjs.
// SCAFFOLD_CHROME may name an existing Chromium executable instead of Playwright's browser.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolvePlan } from '../src/catalog.mjs';
import { managerCommand } from '../src/disk.mjs';

const { chromium } = await import(process.env.SCAFFOLD_PLAYWRIGHT || 'playwright-core');
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'scaffold-react-'));
const profiles = [
  ['none', 'none'], ['react-router', 'base-ui'], ['tanstack-router', 'radix'],
  ['react-router', 'shadcn-base'], ['tanstack-router', 'shadcn-radix'],
];

async function inspectPage(page, url, router, ui) {
  await page.goto(url);
  const item = page.getByRole('checkbox', { name: 'Build the project' });
  await item.check();
  await page.reload();
  await item.waitFor();
  assert.equal(await item.isChecked(), true);
  if (router !== 'none') {
    const deepLink = new URL('/guide/routing', url).href;
    await page.getByRole('link', { name: 'Routing guide' }).click();
    await page.waitForURL(deepLink);
    await page.reload();
    await page.getByRole('heading', { name: 'Routing guide' }).waitFor();
    await page.goBack();
    await item.waitFor();
    await page.goto(deepLink);
    await page.getByRole('heading', { name: 'Routing guide' }).waitFor();
    await page.getByRole('link', { name: 'Home', exact: true }).click();
  }
  if (ui !== 'none') {
    const trigger = page.getByRole('button', { name: 'Open dialog' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Project details' });
    await dialog.waitFor();
    await dialog.locator('input').focus();
    for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      await page.waitForFunction(el => el.contains(document.activeElement), await dialog.elementHandle(), { timeout: 3000 });
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(el => el === document.activeElement, await trigger.elementHandle());
  }
}

function addSecondComponent(dir, npm) {
  const css = join(dir, 'src/styles.css');
  const edited = readFileSync(css, 'utf8') + '\n:root { --primary: #432055; }\n';
  writeFileSync(css, edited);
  const cmd = ['exec', '--yes', '--package=shadcn@4.23.1', '--', 'shadcn', 'add', 'badge', '--yes'];
  npm(cmd, { encoding: 'utf8', stdio: 'pipe', input: '\n' });
  const paths = ['src/components/ui/badge.tsx', 'src/components/ui/dialog.tsx', 'src/components/ui/button.tsx',
    'src/styles.css', 'package.json', 'package-lock.json'];
  const snapshot = () => paths.map(file => readFileSync(join(dir, file), 'utf8'));
  const first = snapshot();
  npm(cmd, { encoding: 'utf8', stdio: 'pipe', input: '\n' });
  assert.deepEqual(snapshot(), first, 'repeat add preserves component, theme, manifest and lock bytes');
  assert.equal(readFileSync(css, 'utf8'), edited);
}

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.SCAFFOLD_CHROME, headless: true });
  for (const [router, ui] of profiles) {
    const dir = join(root, 'profile-' + ui);
    const env = { ...process.env, SCAFFOLD_KIT_CONFIG_DIR: join(root, 'preferences') };
    execFileSync(process.execPath, [cli, 'create', dir, '--preset', 'web', '--language', 'typescript', '--router', router, '--ui', ui], { env });
    const plan = resolvePlan(JSON.parse(readFileSync(join(dir, 'stackkit.json'), 'utf8')));
    const [bin, ...prefix] = managerCommand(plan, dir);
    const npm = (args, options = {}) => execFileSync(bin, [...prefix, ...args], {
      cwd: dir, stdio: 'inherit', timeout: 180000, ...options,
    });
    npm(['install', '--include=dev', '--no-audit', '--no-fund']);
    if (ui.startsWith('shadcn-')) addSecondComponent(dir, npm);
    npm(['ci', '--include=dev', '--no-audit', '--no-fund']);
    npm(['run', 'build']);
    const requireApp = createRequire(join(dir, 'package.json'));
    const { preview } = await import(pathToFileURL(requireApp.resolve('vite')).href);
    const server = await preview({ root: dir, preview: { host: '127.0.0.1', port: 0 } });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await inspectPage(page, 'http://127.0.0.1:' + server.httpServer.address().port, router, ui);
      assert.deepEqual(errors, []);
      console.log('PASS', router, ui);
    } finally {
      await page.close();
      await server.close();
    }
  }
} finally {
  await browser?.close();
  rmSync(root, { recursive: true, force: true });
}
