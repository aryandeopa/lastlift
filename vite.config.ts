import { defineConfig } from 'vite';

export default defineConfig({
  // Relative addresses, so the built game also works from a subfolder.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
});
