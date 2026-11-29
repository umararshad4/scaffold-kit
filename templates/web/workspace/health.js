export async function apiStatus() {
  try {
    const response = await fetch(new URL('/api/health', import.meta.env.VITE_API_ORIGIN || location.origin), {
      signal: AbortSignal.timeout(5000), cache: 'no-store',
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.status !== 'ok' || typeof data.framework !== 'string') throw Error();
    return 'Connected to ' + data.framework + '.';
  } catch { return 'API unavailable. Check the server address and try again.'; }
}
