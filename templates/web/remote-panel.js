function remoteAddress() {
  if (import.meta.env.VITE_REMOTE_URL) return import.meta.env.VITE_REMOTE_URL;
  if (import.meta.env.DEV) {
    const url = new URL('/remote.js', location.href);
    url.port = '5174';
    return url.href;
  }
  return null;
}

class RemotePanel extends HTMLElement {
  async connectedCallback() {
    this.innerHTML = '<section><h2>Remote panel</h2><div role="status">Loading remote…</div></section>';
    const target = this.querySelector('[role="status"]');
    const address = remoteAddress();
    if (!address) {
      target.textContent = 'Set VITE_REMOTE_URL when building the host.';
      return;
    }
    try {
      // The chosen deployment URL is the trusted source of the remote's code.
      const remote = await import(/* @vite-ignore */ address);
      if (!target.isConnected) return;
      if (remote.apiVersion !== 1 || typeof remote.mount !== 'function') {
        throw new Error('Incompatible remote interface');
      }
      this.unmount = remote.mount(target);
    } catch {
      if (target.isConnected) target.textContent = 'Remote unavailable. The rest of the app is ready.';
    }
  }

  disconnectedCallback() {
    this.unmount?.();
  }
}

customElements.define('kit-remote-panel', RemotePanel);
