import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import fs from 'node:fs';

const manifest = JSON.parse(fs.readFileSync('./src/manifest.json', 'utf-8'));

export default defineConfig({
  root: 'src',
  plugins: [crx({ manifest })],
  build: {
    outDir: '../dist',
    emptyOutDir: true
  }
});
