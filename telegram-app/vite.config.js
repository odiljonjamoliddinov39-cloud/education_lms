import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/education_LMS/tg/' : '/',
  plugins: [react()],
  server: {
    port: 5175,
    // Telegram requires an HTTPS URL for Mini Apps, so local dev is normally
    // reached through a tunnel (ngrok/cloudflared) whose hostname Vite 5
    // would otherwise reject as an unrecognized Host header.
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
}));
