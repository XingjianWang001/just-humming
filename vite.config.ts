/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the static build works from a ZIP root on Bilibili Toy hosting
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { include: ['test/**/*.test.ts'] },
});
