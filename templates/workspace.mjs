import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const units = __UNITS__;
const [action, selected] = process.argv.slice(2);
const tasks = Object.entries(units).filter(([name, unit]) => (!selected || name === selected) && unit[action]);
if (!['dev', 'build', 'test'].includes(action) || !tasks.length) {
  console.error('Choose a configured dev, build or test script from package.json.');
  process.exit(2);
}

const live = new Set();
const groups = new Set();
const children = [];
const supervisor = action === 'dev';
function stop(signal = 'SIGTERM') {
  if (supervisor && process.platform !== 'win32') {
    for (const pid of groups) {
      try { process.kill(-pid, signal); }
      catch (error) {
        if (error.code === 'ESRCH') groups.delete(pid);
        else console.error(error.message);
      }
    }
    return;
  }
  for (const child of live) {
    if (!child.pid) continue;
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      else process.kill(child.pid, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') console.error(error.message);
    }
  }
}
function launch([name, unit]) {
  const args = unit[action].map(arg => arg === '$apiPort' ? process.env.PORT || '3001' : arg);
  let bin = args.shift();
  if (bin === '$manager') {
    bin = process.env.npm_execpath || __PM__;
    if (/\.(?:c?js|mjs)$/i.test(bin)) {
      args.unshift(bin);
      bin = process.execPath;
    }
  }
  const cwd = fileURLToPath(new URL('../' + unit.directory + '/', import.meta.url));
  const child = spawn(bin, args, { cwd, stdio: 'inherit', detached: supervisor && process.platform !== 'win32' });
  live.add(child);
  if (supervisor && child.pid && process.platform !== 'win32') groups.add(child.pid);
  const done = new Promise(resolve => {
    child.once('error', error => {
      live.delete(child);
      console.error(name + ': ' + error.message);
      resolve(1);
    });
    child.once('exit', (code, signal) => {
      live.delete(child);
      resolve(code ?? (signal ? 1 : 0));
    });
  });
  children.push(done);
  return done;
}
let interrupted = 0;
let shutdownTimer;
function shutdown() {
  if (shutdownTimer) return;
  stop();
  shutdownTimer = setTimeout(() => stop('SIGKILL'), 1800);
}
for (const [signal, status] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.on(signal, () => { interrupted = status; shutdown(); });
}
let code = 0;
if (supervisor) {
  code = await Promise.race(tasks.map(launch));
  shutdown();
  await Promise.all(children);
} else {
  for (const task of tasks) {
    code = await launch(task);
    if (code || interrupted) break;
  }
}
if (supervisor && process.platform !== 'win32') stop(0);
if (!groups.size && !live.size) clearTimeout(shutdownTimer);
process.exitCode = interrupted || code;
