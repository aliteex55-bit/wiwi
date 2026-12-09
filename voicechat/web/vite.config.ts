import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development the Vite server serves the app and forwards API and WebSocket traffic to the
// backend, so the browser sees a single origin (same as production, where the backend serves the build).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': { target: 'http://localhost:3000' },
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
  // livekit-client alone is ~450 kB; the app is used on desktops over a LAN or broadband.
  build: { outDir: 'dist', sourcemap: true, chunkSizeWarningLimit: 1200 },
});
