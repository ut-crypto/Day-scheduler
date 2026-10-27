import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** ビルドごとの ID。アプリ・sw.js・version.json に同じ値を入れて、新しい版があるか比べられるようにする */
const BUILD_ID = new Date().toISOString();
/** 画面に出すバージョン（package.json の version。付け方は README の「バージョン」を参照） */
const VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

function appVersion(): Plugin {
  return {
    name: 'app-version',
    apply: 'build',
    generateBundle(_, bundle) {
      // ビルドした JS・CSS は最初に開いた時点でまとめて保存し、電波が無くても開けるようにする
      const assets = Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => `/${f}`);
      const sw = readFileSync(new URL('./src/sw.template.js', import.meta.url), 'utf8')
        .replaceAll('__BUILD_ID__', BUILD_ID)
        .replace('__ASSETS__', JSON.stringify(assets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID, version: VERSION }) });
    },
  };
}

export default defineConfig({
  plugins: [react(), appVersion()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __APP_VERSION__: JSON.stringify(VERSION) },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
});
