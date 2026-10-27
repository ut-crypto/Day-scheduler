// アプリの更新（ホーム画面に追加したアプリでも新しい版にする）
import { isNewerVersion } from './version.ts';

declare const __APP_VERSION__: string;

export const APP_VERSION = __APP_VERSION__;

/**
 * 公開中の版の番号がこの版より大きければ、その番号を返す。同じ・古い・つながらない時は null。
 * 配信の途中で古い version.json が返ってくることがあるので、番号が大きい時だけ新しいとみなす。
 */
export async function newerVersion(): Promise<string | null> {
  if (!import.meta.env.PROD) return null;
  try {
    // 途中で保存された古いファイルが返らないよう、毎回 URL を変える
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const { version } = (await res.json()) as { version?: string };
    return version && isNewerVersion(version, APP_VERSION) ? version : null;
  } catch {
    return null;
  }
}

/** キャッシュを捨てて最新版を読み込み直す。予定などのデータは消えない */
export async function updateNow() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch {
    /* 対応していなくても続ける */
  }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch {
    /* 同上 */
  }
  location.replace(`/?v=${Date.now()}`);
}

export function registerServiceWorker() {
  if (location.search.includes('v=')) history.replaceState(null, '', '/');
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        // ブラウザ任せだと新しい sw.js の確認がされないことがあるので、開いた時と画面に戻った時に自分で確認する
        const check = () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        };
        check();
        document.addEventListener('visibilitychange', check);
      })
      .catch(() => {
        /* オフライン対応なしでも動く */
      });
  });
}
