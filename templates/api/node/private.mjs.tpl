import { createHash, timingSafeEqual } from 'node:crypto';

function digest(value) {
  return createHash('sha256').update(value).digest();
}

export function registerPrivateRoute(app, token) {
  const expected = token ? digest(token) : undefined;

  function authorized(header) {
    const match = /^Bearer +([^\s,]+)$/i.exec(header ?? '');
    return Boolean(expected && match && timingSafeEqual(digest(match[1]), expected));
  }

{{HANDLER}}
}
