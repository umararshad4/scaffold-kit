import { DatabaseSync } from 'node:sqlite';
import { getConnInfo } from '@hono/node-server/conninfo';
import { betterAuth } from 'better-auth';

function openAuth(env) {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw Error('Set BETTER_AUTH_SECRET to at least 32 random characters.');
  const origin = new URL(env.BETTER_AUTH_URL);
  const secure = origin.protocol === 'https:';
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (!secure && !(env.NODE_ENV !== 'production' && origin.protocol === 'http:' && local)) {
    throw Error('Use HTTPS for BETTER_AUTH_URL, or HTTP on loopback during development.');
  }
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw Error('Set BETTER_AUTH_URL to the browser origin without a path or credentials.');
  }
  const database = new DatabaseSync(env.SQLITE_PATH || 'app.sqlite');
  try {
    database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000');
    if (!database.prepare('SELECT 1 FROM kit_auth_migrations WHERE version = 1').get()) throw Error('Run auth:migrate.');
    const auth = betterAuth({
      database, secret, baseURL: origin.origin, trustedOrigins: [origin.origin],
      emailAndPassword: { enabled: true, minPasswordLength: 12, revokeSessionsOnPasswordReset: true },
      user: { modelName: 'kit_auth_user' },
      account: { modelName: 'kit_auth_account' },
      session: { modelName: 'kit_auth_session', cookieCache: { enabled: false } },
      verification: { modelName: 'kit_auth_verification' },
      rateLimit: { enabled: true, storage: 'database', modelName: 'kit_auth_rate_limit' },
      advanced: {
        useSecureCookies: secure,
        defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure },
        disableOriginCheck: false, disableCSRFCheck: false,
        ipAddress: { ipAddressHeaders: ['x-kit-remote-address'] },
      },
    });
    return { auth, database };
  } catch (error) {
    database.close();
    throw error;
  }
}

export function registerAccountRoutes(app, env) {
  let session;
  function available(c) {
    try { session ??= openAuth(env); }
    catch { return c.json({ error: 'Account service unavailable. Check the server settings and auth migration.' }, 503); }
  }

  app.all('/api/auth/*', c => {
    const unavailable = available(c);
    if (unavailable) return unavailable;
    const headers = new Headers(c.req.raw.headers);
    // Behind a proxy the gate uses the proxy's socket address until you configure a trusted client-IP policy.
    headers.set('x-kit-remote-address', getConnInfo(c).remote.address);
    return session.auth.handler(new Request(c.req.raw, { headers }));
  });
  app.get('/api/account', async c => {
    const unavailable = available(c);
    if (unavailable) return unavailable;
    const account = await session.auth.api.getSession({ headers: c.req.raw.headers });
    if (!account) return c.json({ error: 'Sign in required.' }, 401);
    const { id, name, email } = account.user;
    return c.json({ id, name, email });
  });
  return () => session?.database.close();
}
