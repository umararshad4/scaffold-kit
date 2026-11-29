// Production browser checks for every component framework, including cross-tab storage,
// real API responses, remote-module lifecycle and persisted checklist state.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, delimiter, extname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { managers } from '../src/catalog.mjs';
import { managerCommand } from '../src/disk.mjs';

const { chromium } = await import(process.env.SCAFFOLD_PLAYWRIGHT || 'playwright-core');
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'scaffold-frameworks-'));
const env = { ...process.env, PATH: dirname(process.execPath) + delimiter + process.env.PATH };
function run(command, args, cwd, extra = {}) {
  execFileSync(command, args, { cwd, env: { ...env, ...extra }, timeout: 180000, stdio: 'inherit' });
}

async function serve(handler) {
  const server = createServer(handler);
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  return { url: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}

async function check(frontend, browser) {
  const dir = join(root, frontend + '-workspace');
  run(process.execPath, [cli, 'create', dir, '--frontend', frontend, '--backend', 'hono', '--architecture', 'microfrontend',
    '--sync', 'yjs', '--structure', frontend === 'preact' || frontend === 'vue' ? 'layered' : 'feature', '--install'], root);
  const [cmd, ...prefix] = managerCommand({ pm: 'npm', packageManagerVersion: managers.npm.version }, dir);
  const remote = await serve((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/javascript', 'access-control-allow-origin': '*' });
    res.end(readFileSync(join(dir, 'apps/remote/dist/remote.js')));
  });
  let api, site, context;
  try {
    run(cmd, [...prefix, 'run', 'build'], dir, { VITE_REMOTE_URL: remote.url + '/remote.js' });
    const { startApi } = await import(pathToFileURL(join(dir, 'apps/api/src/app.mjs')));
    api = await startApi({ port: 0 });
    const dist = join(dir, 'apps/web/dist');
    site = await serve(async (req, res) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/health') {
        const upstream = await fetch('http://127.0.0.1:' + api.port + url.pathname);
        res.writeHead(upstream.status, { 'content-type': 'application/json' });
        return res.end(await upstream.text());
      }
      const file = resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
      if (!file.startsWith(dist + sep)) { res.writeHead(403); return res.end(); }
      try {
        const body = readFileSync(file);
        const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
        res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
        res.end(body);
      } catch { res.writeHead(404); res.end(); }
    });
    context = await browser.newContext();
    const errors = [];
    const open = async () => {
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(site.url);
      return page;
    };
    const first = await open();
    const item = first.getByRole('checkbox', { name: 'Build the project' });
    await item.check();
    await first.reload();
    await item.waitFor();
    assert.equal(await item.isChecked(), true);
    await first.getByText('Connected to hono.', { exact: true }).waitFor();
    await first.getByRole('button', { name: 'Run remote action' }).click();
    await first.getByText('Remote action completed.').waitFor();
    await first.getByText('Local storage ready.').waitFor();
    const second = await open();
    await second.getByText('Local storage ready.').waitFor();
    await first.getByRole('textbox', { name: 'Item' }).fill('Across two tabs');
    await first.getByRole('button', { name: 'Add item' }).click();
    const shared = second.getByRole('listitem').filter({ hasText: 'Across two tabs' });
    await shared.waitFor();
    await second.reload();
    await shared.waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS', frontend, '· native checklist, Hono health, cross-tab Yjs persistence and remote action');
  } finally {
    await context?.close(); await site?.close(); await api?.close(); await remote.close();
  }
}

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.SCAFFOLD_CHROME });
  const selected = process.argv.slice(2);
  for (const frontend of selected.length ? selected : ['solid', 'preact', 'svelte', 'vue', 'react', 'vanilla']) await check(frontend, browser);
} finally {
  await browser?.close();
  rmSync(root, { recursive: true, force: true });
}
