// The startup request and the button both exercise the same health endpoint.
class ApiStatus extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<section>
      <h2>API connection</h2>
      <p role="status"></p>
      <button type="button">Check connection</button>
    </section>`;
    const status = this.querySelector('[role="status"]');
    const button = this.querySelector('button');
    const check = async () => {
      button.disabled = true;
      status.textContent = 'Checking connection…';
      try {
        const url = new URL('/api/health', import.meta.env.VITE_API_ORIGIN || location.origin);
        const response = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const health = await response.json();
        if (health.status !== 'ok' || typeof health.framework !== 'string') {
          throw new Error('Unexpected health response');
        }
        status.textContent = `Connected to ${health.framework}.`;
      } catch {
        status.textContent = 'API unavailable. Check the server address and try again.';
      } finally {
        button.disabled = false;
      }
    };
    button.addEventListener('click', check);
    void check();
  }
}

customElements.define('kit-api-status', ApiStatus);
