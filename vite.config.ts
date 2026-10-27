import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** ビルドごとの版。アプリ・sw.js・version.json に同じ値を入れて、新しい版があるか比べられるようにする */
const BUILD_ID = new Date().toISOString();

function appVersion(): Plugin {
  return {
    name: 'app-version',
    apply: 'build',
    generateBundle() {
      const sw = readFileSync(new URL('./src/sw.template.js', import.meta.url), 'utf8').replaceAll('__BUILD_ID__', BUILD_ID);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) });
    },
  };
}

export default defineConfig({
  plugins: [react(), appVersion()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
});
