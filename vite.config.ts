import { copyFile, readFile, writeFile } from 'node:fs/promises';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Copies of the page for Cloudflare Pages:
 * - app.html is what public/_redirects serves for the app's own addresses.
 * - 404.html answers everything else, so a missing script gets a 404 status instead of a web page.
 */
const pagesCopies = (): Plugin => ({
  name: 'cloudflare-pages-copies',
  apply: 'build',
  async closeBundle() {
    await copyFile('dist/index.html', 'dist/app.html');
    await copyFile('dist/index.html', 'dist/404.html');
  },
});

const { version } = JSON.parse(await readFile('package.json', 'utf8')) as { version: string };

/** Lets an open page find out that a newer version is online. */
const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  closeBundle: () => writeFile('dist/version.json', JSON.stringify({ version })),
});

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), tailwindcss(), pagesCopies(), versionFile()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') } },
  // React, the router and zod load up front. Screens are split into their own files.
  build: { chunkSizeWarningLimit: 600 },
  // Lets workers load the encoders only when they are needed.
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
