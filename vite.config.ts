import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In development the browser talks only to :3000; /api and /uploads are forwarded to the Node server on :4000.
// That keeps everything same-origin, so the session cookie works without CORS.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api/chat/live': { target: 'ws://localhost:4000', ws: true },
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000'
    }
  }
});
