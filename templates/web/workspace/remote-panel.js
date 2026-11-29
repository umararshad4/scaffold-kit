function remoteAddress() {
  if (import.meta.env.VITE_REMOTE_URL) return import.meta.env.VITE_REMOTE_URL;
  if (!import.meta.env.DEV) return;
  const url = new URL('/remote.js', location.href);
  url.port = '5174';
  return url.href;
}

export function mountRemote(target) {
  let closed = false;
  let cleanup;
  const address = remoteAddress();
  target.textContent = address ? 'Loading remote…' : 'Set VITE_REMOTE_URL when building the host.';
  if (address) {
    import(/* @vite-ignore */ address).then(remote => {
      if (closed) return;
      if (remote.apiVersion !== 1 || typeof remote.mount !== 'function') throw Error('Incompatible remote');
      cleanup = remote.mount(target);
    }).catch(() => {
      if (!closed) target.textContent = 'Remote unavailable. The rest of the app is ready.';
    });
  }
  return () => { closed = true; cleanup?.(); };
}
