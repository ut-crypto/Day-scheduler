import type { FirebaseOptions } from 'firebase/app';
import { firebaseConfig as configured } from '../firebaseConfig.ts';

/**
 * テスト用のビルドでは本番の Firebase につながない。
 * - `vite build --mode offline`（.env.offline：VITE_FIREBASE=off）…同期なし
 * - `vite build --mode emulator`（.env.emulator：VITE_FIREBASE=emulator）…手元のエミュレーター（demo プロジェクト）
 */
const mode = import.meta.env.VITE_FIREBASE as string | undefined;

export const EMULATOR = mode === 'emulator';

export const firebaseConfig: FirebaseOptions | null =
  mode === 'off'
    ? null
    : EMULATOR
      ? {
          apiKey: 'demo-key',
          authDomain: 'demo-day-scheduler.firebaseapp.com',
          projectId: 'demo-day-scheduler',
          appId: '1:000000000000:web:0000000000000000',
        }
      : configured;
