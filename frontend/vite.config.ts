import { defineConfig } from 'vite';

// GitHub Pages serves this project under /Blind-guard/, so every built
// asset URL must be relative. An absolute /assets/... path 404s there and
// the page renders as unstyled text (seen on mobile 30/12/2026).
export default defineConfig({
  base: './',
});
