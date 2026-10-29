// 画面テストの共通部分。本番の Firebase やアナリティクスには絶対につながない。
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium, devices } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
export const IPHONE = { ...devices['iPhone 13'], viewport: { width: 390, height: 763 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' };
export const PC = { viewport: { width: 1280, height: 860 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' };

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/** 本番の設定（src/firebaseConfig.ts の projectId・apiKey・measurementId）がビルドに入っていたら止める */
function assertNoProduction(dir) {
  const src = readFileSync(join(ROOT, 'src/firebaseConfig.ts'), 'utf8');
  const ids = [...src.matchAll(/(?:projectId|apiKey|measurementId):\s*'([^']+)'/g)].map((m) => m[1]);
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  for (const file of walk(dir)) {
    const text = readFileSync(file, 'latin1');
    const hit = ids.find((id) => text.includes(id));
    if (hit) throw new Error(`${file} に本番の Firebase 設定（${hit}）が入っています。テスト用のビルド（--mode offline / emulator）を使ってください`);
  }
}

/** ビルド済みのフォルダを配信する。build: 'offline' | 'emulator'。copy: true なら書き換えてよい控えを配信する */
export async function serve(build, { copy = false } = {}) {
  const built = resolve(ROOT, `dist-${build}`);
  if (!existsSync(join(built, 'index.html'))) throw new Error(`${built} がありません。先に npm run build:${build} を実行してください`);
  assertNoProduction(built);
  let dir = built;
  if (copy) {
    dir = mkdtempSync(join(tmpdir(), 'day-scheduler-'));
    cpSync(built, dir, { recursive: true });
  }
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = join(dir, path);
    if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) file = join(dir, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, dir, close: () => new Promise((r) => server.close(r)) };
}

const LOCAL = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

/** ブラウザを開く。手元（127.0.0.1）以外への通信はすべて止める */
export async function launch() {
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (opts = IPHONE, name = 'page') => {
    const ctx = await browser.newContext(opts);
    await ctx.route(
      (url) => !LOCAL.test(url.href),
      (route) => route.abort(),
    );
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(`${name} console: ${m.text()}`);
    });
    return page;
  };
  return { browser, errors, newPage, close: () => browser.close() };
}

/** 円の上の点（r：中心からの距離（viewBox 400 基準）、minute：0:00 からの分） */
export async function clockPoint(page, r, minute) {
  const box = await page.locator('svg.clock').boundingBox();
  const s = box.width / 400;
  const a = (minute / 1440) * Math.PI * 2;
  return { x: box.x + (200 + r * Math.sin(a)) * s, y: box.y + (200 - r * Math.cos(a)) * s };
}

export async function tapClock(page, r, minute) {
  const p = await clockPoint(page, r, minute);
  await page.mouse.click(p.x, p.y);
}

export async function dragClock(page, r, from, to, steps = 12) {
  const p0 = await clockPoint(page, r, from);
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const p = await clockPoint(page, r, from + ((to - from) * i) / steps);
    await page.mouse.move(p.x, p.y);
  }
  await page.mouse.up();
}

/** ブラウザの中での今日・n 日後（YYYY-MM-DD） */
export function dayKey(page, offset = 0) {
  return page.evaluate((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const z = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }, offset);
}

/** 円に出ている予定名 */
export function clockLabels(page) {
  return page.$$eval('svg.clock g[opacity] text tspan:first-child', (els) => els.map((e) => e.textContent));
}

export async function closeSheet(page) {
  await page.locator('.sheet button[aria-label="閉じる"]').click();
  await page.waitForSelector('.sheet', { state: 'detached' });
}

/** 設定画面からメールアドレスでログイン（create: true なら新規登録）。閉じるのは呼んだ側で */
export async function login(page, email, password, create = false) {
  await page.locator('.topbar button[aria-label="設定"]').click();
  await page.locator('.sheet input[type=email]').fill(email);
  await page.locator('.sheet input[type=password]').fill(password);
  await page.locator('.sheet .btn-row button', { hasText: create ? '新規登録' : 'ログイン' }).click();
  if (create) {
    // 新規登録はメールアドレスの確認（もう一度入力）が出る
    await page.waitForSelector('.dialog-title:has-text("もう一度メールアドレス")');
    await page.locator('.dialog input').fill(email);
    await page.locator('.dialog button', { hasText: 'OK' }).click();
  }
  await page.waitForSelector('text=ログイン中', { timeout: 20000 });
}

/** 同期の状態（予定以外のタブの右上に出る「同期中」「この端末のみ」） */
export async function syncMode(page) {
  await page.locator('.tabbar button', { hasText: 'ToDo' }).click();
  const text = await page.locator('.sync-pill').innerText();
  await page.locator('.tabbar button', { hasText: '予定' }).click();
  return text;
}
