// 新しい版を公開した時：お知らせと「更新」ボタン、開き直すだけでも新しい版、データは残る、オフラインでも開く
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPHONE, closeSheet, launch, serve } from '../helpers.mjs';

const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
let server, app, page;

const versionFile = () => join(server.dir, 'version.json');
const served = () => JSON.parse(readFileSync(versionFile(), 'utf8'));

/** 公開したことにする：sw.js と version.json のビルド ID を新しくする（version を渡すとその番号にする） */
function publish(version = VERSION) {
  const old = served().id;
  const id = new Date().toISOString().replace('Z', `${Math.random().toString(36).slice(2, 6)}Z`);
  const sw = join(server.dir, 'sw.js');
  writeFileSync(sw, readFileSync(sw, 'utf8').replaceAll(old, id));
  writeFileSync(versionFile(), JSON.stringify({ id, version }));
  return id;
}

/** いま動いている版の目印（Service Worker の保存領域の名前にビルド ID が入る） */
async function cacheNames() {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(800);
  return page.evaluate(async () => (await caches.keys()).join(','));
}

const checkNow = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const banner = () => page.locator('.banner', { hasText: /新しいバージョン.*があります/ });

before(async () => {
  server = await serve('offline', { copy: true });
  app = await launch();
  page = await app.newPage(IPHONE);
  await page.goto(server.url);
  await page.waitForSelector('svg.clock');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForSelector('svg.clock');
});

after(async () => {
  await app?.close();
  await server?.close();
});

test('新しい版のお知らせ → 「更新」で新しい版になり、データは残る', async () => {
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page');
  await page.locator('.chips-row .chip', { hasText: '学校' }).click();
  await page.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await page.waitForSelector('.sheet', { state: 'detached' });
  const before = await cacheNames();

  const id = publish('9.9.9');
  await checkNow();
  await banner().waitFor({ timeout: 5000 });
  assert.match(await banner().innerText(), /新しいバージョン（Ver 9\.9\.9）があります/);
  writeFileSync(versionFile(), JSON.stringify({ id, version: VERSION }));
  // 「更新」は古い保存を消してから読み込み直すので、読み込み直しが始まるのを待つ
  const navigated = page.waitForEvent('framenavigated', { predicate: (f) => f === page.mainFrame() });
  await page.locator('.banner button', { hasText: '更新' }).click();
  await navigated;
  await page.waitForLoadState('load');
  await page.waitForSelector('svg.clock');
  const now = await cacheNames();
  assert.ok(now !== before && now.includes(id), `${before} → ${now}`);
  assert.equal(await page.evaluate(() => location.search), '', 'address cleaned after update');
  assert.equal(await banner().count(), 0);
  const n = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('ds.days.v1') || '{}')).flatMap((d) => Object.values(d.entries)).length);
  assert.equal(n, 1, 'data kept after update');
});

test('設定に「Ver 番号 最新版です」、古い version.json ではお知らせを出さない', async () => {
  const card = page.locator('section:has(.section-title:text("アプリの更新")) .card');
  await page.locator('.topbar button[aria-label="設定"]').click();
  await page.waitForSelector('text=最新版です');
  assert.match(await card.innerText(), new RegExp(`^Ver ${VERSION.replaceAll('.', '\\.')}\\s*最新版です`));
  await closeSheet(page);
  const current = readFileSync(versionFile(), 'utf8');
  writeFileSync(versionFile(), JSON.stringify({ id: 'older', version: '0.0.1' }));
  await checkNow();
  await page.waitForTimeout(1500);
  assert.equal(await banner().count(), 0);
  writeFileSync(versionFile(), current);
});

test('開き直すだけで新しい版になり、オフラインでも開ける', async () => {
  const before = await cacheNames();
  const id = publish();
  await page.goto(server.url);
  await page.waitForSelector('svg.clock');
  await page.waitForFunction(async (id) => (await caches.keys()).some((k) => k.includes(id)), id, { timeout: 15000, polling: 500 });
  const now = await cacheNames();
  assert.ok(now !== before && now.includes(id), `${before} → ${now}`);
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('svg.clock', { timeout: 8000 });
  await page.context().setOffline(false);
});

test('画面のエラーが出ていない', () => {
  assert.deepEqual(app.errors, []);
});
