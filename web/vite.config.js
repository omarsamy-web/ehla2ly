import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Content-Security-Policy for the built app only (the dev server needs inline scripts for hot reload).
// connect-src: set VITE_CSP_API to the API origin when the API lives on another domain than the web app.
const csp = (api) => [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  `connect-src 'self'${api ? ' ' + api : ''}`,
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const cspPlugin = () => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp(process.env.VITE_CSP_API)}" />`),
});

// In development the app calls /api and Vite forwards it to the backend, so no CORS setup is needed.
export default defineConfig({
  plugins: [react(), cspPlugin()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.API_TARGET || 'http://localhost:3000', rewrite: (p) => p.replace(/^\/api/, '') } },
  },
});
