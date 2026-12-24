import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { port: 4601, proxy: { '/api': 'http://localhost:4600', '/socket.io': { target: 'http://localhost:4600', ws: true } } },
});
