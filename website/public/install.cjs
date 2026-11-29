// Scaffold Kit installer. Requires Node.js with npm, and gh signed in to the private repository.
// Run with --no-launch to install without opening the terminal builder.
'use strict';

async function install() {
  const { execFile, spawnSync } = require('node:child_process');
  const { createHash } = require('node:crypto');
  const { accessSync, constants, closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync } = require('node:fs');
  const { homedir, tmpdir } = require('node:os');
  const { delimiter, dirname, join } = require('node:path');
  const exec = require('node:util').promisify(execFile);
  const repo = 'github.com/umararshad4/scaffold-kit';
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (!(major > 22 || (major === 22 && minor >= 13))) throw Error('Use Node.js 22.13+, with npm.');
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--no-launch')) throw Error('The installer accepts --no-launch.');

  const color = process.stdout.isTTY && !('NO_COLOR' in process.env) && process.env.TERM !== 'dumb';
  const ink = (value, code) => color ? '\x1b[' + code + 'm' + value + '\x1b[0m' : value;
  const step = (name, info) => console.log('  ' + ink(name.padEnd(10), '1;36') + info);
  async function run(bin, args, guidance) {
    try {
      const result = exec(bin, args, { encoding: 'utf8', windowsHide: true });
      result.child.stdin.end();
      return (await result).stdout.trim();
    } catch (error) {
      throw Error(guidance + '\n' + (error.stderr?.trim() || error.message));
    }
  }
  async function progress(name, info, action) {
    if (!color || process.env.CI) { step(name, info); return action(); }
    const frames = ['\u280b', '\u2819', '\u2839', '\u2838', '\u283c', '\u2834', '\u2826', '\u2827'];
    let index = 0;
    function draw() {
      const width = Math.max(1, (process.stdout.columns || 80) - 1);
      const line = '  ' + frames[index++ % frames.length] + ' ' + name.padEnd(10) + info;
      process.stdout.write('\r\x1b[2K' + ink(line.slice(0, width), '36'));
    }
    draw();
    const interval = setInterval(draw, 100);
    let value;
    try { value = await action(); }
    finally { clearInterval(interval); process.stdout.write('\r\x1b[2K'); }
    step(name, info);
    return value;
  }
  // A .cmd shim needs a command shell on Windows. Invoke the npm JavaScript entry directly.
  const win = process.platform === 'win32';
  const npmScript = win && [dirname(process.execPath), ...(process.env.PATH || '').split(delimiter)]
    .map(dir => join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js')).find(existsSync);
  if (win && !npmScript) throw Error('Install Node.js with npm, then retry in a new terminal.');
  const npm = (args, guidance) => run(win ? process.execPath : 'npm', npmScript ? [npmScript, ...args] : args, guidance);
  const configuredPrefix = await npm(['prefix', '--global'], 'Install npm alongside Node.js and retry.');
  const binDir = prefix => win ? prefix : join(prefix, 'bin');
  function writable(path) {
    while (!existsSync(path) && path !== dirname(path)) path = dirname(path);
    try { accessSync(path, constants.W_OK); return true; } catch { return false; }
  }
  let prefix = configuredPrefix;
  const globalArgs = ['--global'];
  let globalRoot = await npm(['root', ...globalArgs], 'Check your npm installation.');
  if (!writable(globalRoot) || !writable(binDir(prefix))) {
    prefix = win ? join(process.env.LOCALAPPDATA || homedir(), 'ScaffoldKit') : join(homedir(), '.local');
    globalArgs.push('--prefix', prefix);
    globalRoot = await npm(['root', ...globalArgs], 'Check your npm installation.');
  }
  const ghHelp = 'Install GitHub CLI (gh), run gh auth login, and use an account with access to umararshad4/scaffold-kit.';
  console.log('\n  ' + ink('Scaffold Kit', '1') + '  /  Install\n');
  const tag = await progress('Connect', 'Private GitHub release', () =>
    run('gh', ['release', 'view', '--repo', repo, '--json', 'tagName', '--jq', '.tagName'], ghHelp));
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw Error('Expected a stable Scaffold Kit release tag.');
  const version = tag.slice(1);
  const packageName = /^0\.[1-4]\./.test(version) ? 'scaffold-kit-local' : '@king4red/create-scaffold-kit';
  const archive = packageName.replace(/^@/, '').replace('/', '-') + '-' + version + '.tgz';
  const temporary = mkdtempSync(join(tmpdir(), 'scaffold-kit-install-'));
  try {
    await progress('Download', 'Scaffold Kit ' + tag, () =>
      run('gh', ['release', 'download', tag, '--repo', repo, '--pattern', archive, '--pattern', 'SHA256SUMS', '--dir', temporary],
        'Could not download the release archive and SHA256SUMS. ' + ghHelp));
    const file = join(temporary, archive);
    const checksum = createHash('sha256').update(readFileSync(file)).digest('hex');
    const matches = readFileSync(join(temporary, 'SHA256SUMS'), 'utf8').split(/\r?\n/)
      .map(line => /^([a-f\d]{64}) [ *](.+)$/i.exec(line)).filter(match => match && match[2] === archive);
    if (matches.length !== 1 || matches[0][1].toLowerCase() !== checksum) throw Error('Release checksum mismatch. Installation stopped.');
    step('Verified', 'SHA-256 ' + checksum.slice(0, 12));
    await progress('Install', prefix === configuredPrefix ? 'Link scaffold-kit with npm' : 'Using writable user prefix ' + prefix, () =>
      npm(['install', ...globalArgs, '--offline', '--ignore-scripts', '--no-audit', '--no-fund', file],
        'Could not install into the npm global prefix. Use a writable npm prefix and retry.'));
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  const cli = join(globalRoot, packageName, 'cli.mjs');
  if (await run(process.execPath, [cli, '--version'], 'Check your npm global prefix.') !== version) throw Error('Installed CLI version differs from ' + tag);
  step('Ready', 'scaffold-kit ' + tag);
  const executable = win ? 'scaffold-kit.cmd' : 'scaffold-kit';
  if (!(process.env.PATH || '').split(delimiter).some(dir => dir && existsSync(join(dir, executable)))) {
    step('PATH', 'Add ' + binDir(prefix) + ' to PATH to run scaffold-kit in future terminals.');
  }
  console.log('\n  scaffold-kit        Open the builder\n  scaffold-kit list   List every supported option\n');
  if (args.includes('--no-launch') || process.env.CI || !process.stdout.isTTY) return;
  let input;
  try { input = process.stdin.isTTY ? 0 : openSync(win ? 'CONIN$' : '/dev/tty', 'r'); }
  catch { return; } // A captured or detached session can still install the CLI.
  try {
    const result = spawnSync(process.execPath, [cli, 'create', '--wizard'], { stdio: [input, 'inherit', 'inherit'] });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    if (input !== 0) closeSync(input);
  }
}

install().catch(error => { console.error('\n  Scaffold Kit: ' + error.message); process.exitCode = 1; });
