import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ mode }) => ({
  root: resolve(import.meta.dirname, 'src'),
  base: './',
  plugins: mode === 'https' ? [basicSsl()] : [],
  server: {
    host: true,
  },
  build: {
    outDir: resolve(import.meta.dirname, 'fkradar'),
    emptyOutDir: true,
  },
  test: {
    root: import.meta.dirname,
    include: ['tests/**/*.test.js'],
  },
}));
