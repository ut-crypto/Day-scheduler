// アプリの更新（ホーム画面に追加したアプリでも新しい版にする）
declare const __BUILD_ID__: string;

export const BUILD_ID = __BUILD_ID__;

/** 版の表示用：2026/10/27 23:58 */
export function buildLabel(): string {
  const d = new Date(BUILD_ID);
  if (Number.isNaN(d.getTime())) return '開発版';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 公開中の版と違えば true（つながらない時は false） */
export async function hasNewVersion(): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  try {
    const res = await fetch('/version.json', { cache: 'no-store' });
    if (!res.ok) return false;
    const { id } = (await res.json()) as { id?: string };
    return !!id && id !== BUILD_ID;
  } catch {
    return false;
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
