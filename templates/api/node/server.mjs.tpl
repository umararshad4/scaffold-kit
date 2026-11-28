import { startApi } from './app.mjs';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? '3001');
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('PORT must be an integer between 0 and 65535.');
}

const api = await startApi({ host, port });
console.log('API listening on port ' + api.port);

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const deadline = setTimeout(() => {
    console.error('API shutdown timed out.');
    process.exit(1);
  }, 10_000);
  deadline.unref();

  try {
    await api.close();
  } catch {
    console.error('API shutdown failed.');
    process.exitCode = 1;
  } finally {
    clearTimeout(deadline);
  }
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
