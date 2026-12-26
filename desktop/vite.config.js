import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' is important so Electron can load dist/index.html via file://
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
