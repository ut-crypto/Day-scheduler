// アプリの更新（ホーム画面に追加したアプリでも新しい版にする）
declare const __BUILD_ID__: string;
declare const __APP_VERSION__: string;

export const BUILD_ID = __BUILD_ID__;
export const APP_VERSION = __APP_VERSION__;

/**
 * 公開中の版がこの版と違えば、そのバージョン（不明なら ''）を返す。同じ・つながらない時は null。
 * 比べるのはビルドごとの ID なので、番号が同じでも公開し直せば新しい版として扱う。
 */
export async function newerVersion(): Promise<string | null> {
  if (!import.meta.env.PROD) return null;
  try {
    const res = await fetch('/version.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const { id, version } = (await res.json()) as { id?: string; version?: string };
    return id && id !== BUILD_ID ? (version ?? '') : null;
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
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      /* オフライン対応なしでも動く */
    });
  });
}
