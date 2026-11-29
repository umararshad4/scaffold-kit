# User accounts

This Hono API uses Better Auth for email/password accounts. Sessions live in SQLite and travel in an HttpOnly cookie. `GET /api/account` reads the current user's ID, name and email. The example task API remains public.

## Local setup

Run these steps from the API directory. Copy `.env.example` to a new `.env`, or add the missing settings to your existing `.env`.

| Setting | Value |
| --- | --- |
| `BETTER_AUTH_URL` | Exact browser origin. Use `http://localhost:5173` for the Vite web app, or `http://127.0.0.1:3001` for an API-only client. |
| `BETTER_AUTH_SECRET` | Generate a private value with `openssl rand -hex 32`. Keep it stable across restarts. |
| `SQLITE_PATH` | Writable persistent SQLite file shared by the migration and server. Defaults to `app.sqlite`. |

```sh
{{PM}} run auth:migrate
{{PM}} run test
{{PM}} run dev
```

Inspect `migrations/auth/0001_accounts.sql` before applying it. The migration runs once inside a transaction and can be rerun. The account endpoints return 503 until configuration and migration are complete. Tests generate their own credentials and SQLite files.

## Sign up and sign in

From browser code on the configured origin, POST JSON to these endpoints. Keep the browser and API on one origin through the development proxy or your production reverse proxy. The browser manages the cookie.

```js
const signup = await fetch('/api/auth/sign-up/email', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name, email, password }),
});
if (!signup.ok) throw new Error('Could not create the account.');
const profile = await fetch('/api/account').then(response => response.json());
```

| Endpoint | Request |
| --- | --- |
| `POST /api/auth/sign-up/email` | `name`, `email`, and a password of at least 12 characters |
| `POST /api/auth/sign-in/email` | `email` and `password` |
| `GET /api/account` | Send the session cookie. Anonymous requests receive 401. |
| `POST /api/auth/sign-out` | Send the session cookie, the trusted Origin and an empty JSON object. Logout revokes the stored session. |

## Deployment

Use the public HTTPS origin, set the secret through your host, back up the database and run the migration on the persistent volume before accepting signups. Production cookies require HTTPS. The baseline rate limiter uses the connection's socket IP. If a reverse proxy serves several clients, configure its trusted IP policy before raising rate limits. Email verification and password recovery require a mail provider and callbacks. Add authorization checks to each application route that reads or writes private data.

[Better Auth with Hono](https://better-auth.com/docs/integrations/hono) · [SQLite adapter](https://better-auth.com/docs/adapters/sqlite) · [Email and password](https://better-auth.com/docs/authentication/email-password)
