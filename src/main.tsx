import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { initStore } from './lib/store.ts';
import './styles.css';

initStore();
// ブラウザ側の判断でデータが消されないようにお願いしておく（対応ブラウザのみ）
navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* オフライン対応なしでも動く */
    });
  });
}
