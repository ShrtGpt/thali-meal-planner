import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Two pages: the planner and "My dishes". `base: './'` keeps asset URLs relative,
// so the build works at a site root (Render) and under a sub-path (GitHub Pages).
export default defineConfig({
  base: './',
  server: { port: 8766 },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        dishes: resolve(import.meta.dirname, 'my-meals.html')
      }
    }
  }
});
