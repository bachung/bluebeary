import { defineConfig } from 'vite';

// Relative base so the build works at any path (user.github.io/repo/ or a custom domain).
export default defineConfig({
  base: './',
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 },
});
