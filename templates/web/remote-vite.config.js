import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { REMOTE_HOST_ORIGIN } = loadEnv(mode, process.cwd(), 'REMOTE_');
  const origins = REMOTE_HOST_ORIGIN || /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(?:5173|4173)$/;
  return {
    server: { port: Number(process.env.REMOTE_PORT || 5174), strictPort: true, cors: { origin: origins } },
    preview: { port: 4174, strictPort: true, cors: { origin: origins } },
  };
});
