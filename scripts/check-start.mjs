// Use an installed playwright-core or set SCAFFOLD_PLAYWRIGHT to its index.mjs.
// SCAFFOLD_CHROME optionally selects an installed Chromium executable.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { managers } from '../src/catalog.mjs';
import { managerCommand } from '../src/disk.mjs';

const { chromium } = await import(process.env.SCAFFOLD_PLAYWRIGHT || 'playwright-core');
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'scaffold-start-'));
const env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', SCAFFOLD_KIT_CONFIG_DIR: join(root, 'preferences') };

async function freePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function waitForPreview(url, child) {
  const until = Date.now() + 40000;
  while (Date.now() < until) {
    assert.equal(child.exitCode, null, 'Worker preview exited');
    let response;
    try { response = await fetch(url, { signal: AbortSignal.timeout(1500) }); } catch { /* Starting. */ }
    if (response) {
      assert.equal(response.status, 200, (await response.text()).slice(0, 600));
      return;
    }
    await delay(150);
  }
  throw Error('Worker preview timed out at ' + url);
}

async function check(browser, dir, ui) {
  const port = await freePort();
  const url = 'http://127.0.0.1:' + port + '/status';
  const child = spawn(process.execPath, [join(dir, 'node_modules/vite/bin/vite.js'), 'preview',
    '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: dir, env, stdio: ['ignore', 'ignore', 'inherit'] });
  const exited = once(child, 'close');
  const page = await browser.newPage();
  try {
    await waitForPreview(url, child);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => {
      if (msg.type() === 'error' && /hydrat|Minified React error/i.test(msg.text())) errors.push(msg.text());
    });
    const response = await page.goto(url);
    assert.equal(response.status(), 200);
    const html = await response.text();
    assert.match(html, /<h1[^>]*>Server status<\/h1>/);
    assert.match(html, /<time[^>]*>\d{4}-\d{2}-\d{2}T/);
    const initial = await page.locator('main time').innerText();
    const refresh = page.waitForResponse(r => new URL(r.url()).pathname.startsWith('/_serverFn/'));
    await page.getByRole('button', { name: 'Refresh from server' }).click();
    assert.equal((await refresh).status(), 200);
    await page.waitForFunction(value => Date.parse(document.querySelector('main time').textContent) > Date.parse(value), initial);
    const trigger = page.getByRole('button', { name: 'Open dialog' });
    if (ui === 'none') assert.equal(await trigger.count(), 0);
    else {
      assert.match(html, /Open dialog/);
      await trigger.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Project details' });
      await dialog.locator('input').focus();
      for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        await page.waitForFunction(el => el.contains(document.activeElement), await dialog.elementHandle(), { timeout: 3000 });
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction(el => el === document.activeElement, await trigger.elementHandle());
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), 5000).unref();
    try { await exited; } finally { clearTimeout(force); }
  }
}

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.SCAFFOLD_CHROME, headless: true });
  for (const ui of ['none', 'base-ui', 'radix', 'shadcn-base', 'shadcn-radix']) {
    const dir = join(root, 'start-' + ui);
    console.log('Checking TanStack Start', ui);
    execFileSync(process.execPath, [cli, 'native', 'create', 'tanstack-start', dir, '--ui', ui], { env, stdio: 'inherit', timeout: 250000 });
    const [bin, ...prefix] = managerCommand({ pm: 'npm', packageManagerVersion: managers.npm.version }, dir);
    const options = { cwd: dir, env, stdio: 'inherit', timeout: 240000 };
    execFileSync(bin, [...prefix, 'install', '--include=dev', '--no-audit', '--no-fund'], options);
    execFileSync(bin, [...prefix, 'ci', '--include=dev', '--no-audit', '--no-fund'], options);
    execFileSync(bin, [...prefix, 'run', 'build'], options);
    // The Start build writes routeTree.gen.ts before the type checker reads it.
    execFileSync(process.execPath, [join(dir, 'node_modules/typescript/bin/tsc'), '--noEmit'], options);
    await check(browser, dir, ui);
    console.log('PASS TanStack Start', ui);
    rmSync(dir, { recursive: true, force: true });
  }
} finally {
  await browser?.close();
  rmSync(root, { recursive: true, force: true });
}
