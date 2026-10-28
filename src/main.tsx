import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { initStore } from './lib/store.ts';
import { installPressFeedback } from './lib/press.ts';
import { registerServiceWorker } from './lib/update.ts';
import './styles/index.css';

initStore();
// ブラウザ側の判断でデータが消されないようにお願いしておく（対応ブラウザのみ）
navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
installPressFeedback();
