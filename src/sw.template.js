// アプリ本体だけをキャッシュしてオフラインでも起動できるようにする。
// Firebase など別オリジンへの通信には触らない。
// __BUILD_ID__ はビルドのたびに書き換わるので、公開するたびにこのファイルも新しくなり、
// 端末は次に開いた時に新しい版を取りに行く。
const CACHE = 'day-scheduler-__BUILD_ID__';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/apple-touch-icon.png'];
// ビルド時に、そのビルドの JS・CSS の一覧に置き換わる
const ASSETS = __ASSETS__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll([...SHELL.map((u) => new Request(u, { cache: 'reload' })), ...ASSETS]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname === '/version.json') return;

  // 画面は毎回サーバーに確認して最新版を使い、つながらない時だけキャッシュを使う
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // ハッシュ付きのビルド成果物などはキャッシュ優先
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
