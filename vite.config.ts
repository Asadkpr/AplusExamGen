import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Prevent Vite from exiting when stdin is closed by non-interactive daemon runners
process.env.CI = 'true';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: false
  },
  define: {
    // Expose only API_KEY safely without serializing full server process.env into browser bundles
    'process.env.API_KEY': JSON.stringify(process.env.GEMINI_API_KEY || process.env.API_KEY || '')
  }
});