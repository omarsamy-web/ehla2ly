import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the app calls /api and Vite forwards it to the backend, so no CORS setup is needed.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.API_TARGET || 'http://localhost:3000', rewrite: (p) => p.replace(/^\/api/, '') } },
  },
});
