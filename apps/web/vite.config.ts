import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Three pages: the planner, "My dishes" and sign-in. `base: './'` keeps asset URLs relative,
// so the build works at a site root (Render) and under a sub-path (GitHub Pages).
export default defineConfig({
  base: './',
  server: {
    port: 8766,
    // The API runs separately in dev (npm run dev -w @thali/api); same-origin /api keeps
    // cookies simple, exactly like production where one service serves both.
    proxy: { '/api': 'http://127.0.0.1:8787' }
  },
  preview: { port: 8765, proxy: { '/api': 'http://127.0.0.1:8787' } },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        dishes: resolve(import.meta.dirname, 'my-meals.html'),
        login: resolve(import.meta.dirname, 'login.html')
      }
    }
  }
});
