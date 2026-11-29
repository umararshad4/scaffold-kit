import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startApi } from '../src/app.mjs';

test('email accounts, session persistence and logout over HTTP', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'kit-accounts-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const origin = 'http://localhost:5173';
  const env = { BETTER_AUTH_SECRET: randomBytes(32).toString('hex'), BETTER_AUTH_URL: origin,
    SQLITE_PATH: join(directory, 'test.sqlite') };
  const migrate = () => execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/migrate-auth.mjs', import.meta.url))], {
    env: { ...process.env, SQLITE_PATH: env.SQLITE_PATH }, stdio: 'pipe',
  });
  let api = await startApi({ port: 0, databaseEnv: env });
  t.after(() => api.close());
  const endpoint = path => 'http://127.0.0.1:' + api.port + path;
  const account = cookie => fetch(endpoint('/api/account'), { headers: cookie ? { cookie } : {} });
  const post = (path, body, cookie, from = origin) => fetch(endpoint('/api/auth/' + path), {
    method: 'POST', headers: { 'content-type': 'application/json', origin: from, ...(cookie && {cookie}) },
    body: JSON.stringify(body),
  });
  function sessionCookie(response) {
    const header = response.headers.getSetCookie().find(value => value.startsWith('better-auth.session_token='));
    assert.ok(header, 'Expected the local HTTP session cookie');
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Lax/i);
    return header.split(';')[0];
  }

  assert.equal((await account()).status, 503);
  migrate();
  migrate();
  assert.equal((await account()).status, 401);
  const person = { name: 'Example reader', email: 'reader@example.test', password: randomBytes(24).toString('hex') };
  const signup = await post('sign-up/email', person);
  assert.ok(signup.ok, 'Signup status ' + signup.status);
  const first = sessionCookie(signup);
  const profile = await (await account(first)).json();
  assert.deepEqual(Object.keys(profile).sort(), ['email','id','name']);
  assert.equal(profile.email, person.email);
  assert.equal((await post('sign-out', {}, first, 'https://other.example')).status, 403);
  assert.equal((await account(first)).status, 200);
  assert.equal((await post('sign-out', {}, first)).status, 200);
  assert.equal((await account(first)).status, 401);

  const login = await post('sign-in/email', { email: person.email, password: person.password });
  assert.ok(login.ok, 'Login status ' + login.status);
  const second = sessionCookie(login);
  assert.notEqual(first, second);
  await api.close();
  api = await startApi({ port: 0, databaseEnv: env });
  assert.deepEqual(await (await account(second)).json(), profile);
  assert.equal((await post('sign-out', {}, second)).status, 200);
  assert.equal((await account(second)).status, 401);

  await api.close();
  api = await startApi({ port: 0, databaseEnv: { ...env, NODE_ENV:'production' } });
  assert.equal((await account()).status, 503, 'Production requires an HTTPS origin.');
  await api.close();
  const httpsOrigin = 'https://account.example.test';
  api = await startApi({ port: 0, databaseEnv: { ...env, BETTER_AUTH_URL:httpsOrigin, NODE_ENV:'production' } });
  const secureLogin = await post('sign-in/email', { email:person.email, password:person.password }, undefined, httpsOrigin);
  assert.equal(secureLogin.status, 200);
  const secureCookie = secureLogin.headers.getSetCookie().find(header => header.startsWith('__Secure-better-auth.session_token='));
  assert.ok(secureCookie);
  assert.match(secureCookie, /; Secure/i);
  assert.match(secureCookie, /HttpOnly/i);
});
