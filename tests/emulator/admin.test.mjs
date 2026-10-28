// 管理者ページ（エミュレーター。管理者は本番と同じ UID の、テスト用のアカウント）
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IPHONE, PC, clockLabels, closeSheet, launch, login, serve } from '../helpers.mjs';
import { OWNER, PASSWORD, account, read, run } from './emu.mjs';
import { ADMIN_UID } from '../../src/adminConfig.ts';

const ADMIN_EMAIL = `admin-${run}@example.com`;
const USER_EMAIL = `user-${run}@example.com`;
let server, app, U, A, user;

const tabs = (page) => page.$$eval('.tabbar button span', (els) => els.map((e) => e.textContent));
const card = () => A.locator('.admin-user', { hasText: USER_EMAIL });

before(async () => {
  await account(ADMIN_EMAIL, ADMIN_UID);
  server = await serve('emulator');
  app = await launch();
  U = await app.newPage(IPHONE, 'U');
  A = await app.newPage({ ...PC, acceptDownloads: true }, 'A');
  // 一般ユーザー：初期データと 1 件の予定
  await U.goto(server.url);
  await U.waitForSelector('svg.clock');
  await login(U, USER_EMAIL, PASSWORD, true);
  await closeSheet(U);
  await U.waitForSelector('.chips-row .chip', { timeout: 15000 });
  await U.locator('.chips-row .chip', { hasText: '学校' }).click();
  await U.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await U.waitForSelector('.sheet', { state: 'detached' });
});

after(async () => {
  await app?.close();
  await server?.close();
});

test('「管理」タブは管理者だけ、いちばん右', async () => {
  assert.ok(!(await tabs(U)).includes('管理'));
  await A.goto(server.url);
  await A.waitForSelector('svg.clock');
  await login(A, ADMIN_EMAIL, PASSWORD);
  await closeSheet(A);
  await A.waitForFunction(() => [...document.querySelectorAll('.tabbar button span')].some((s) => s.textContent === '管理'), null, { timeout: 10000 });
  const t = await tabs(A);
  assert.equal(t.at(-1), '管理');
});

test('一覧・再読み込み・検索', async () => {
  await A.locator('.tabbar button', { hasText: '管理' }).click();
  await A.waitForSelector('text=最終更新', { timeout: 15000 });
  const names = await A.$$eval('.admin-user-name', (els) => els.map((e) => e.textContent));
  assert.ok(names.includes(USER_EMAIL) && names.includes(ADMIN_EMAIL), names.join(', '));
  await A.locator('.admin-tools button').click();
  await A.waitForFunction(() => document.querySelector('.admin-tools button')?.textContent === '更新しました', null, { timeout: 10000 });
  await A.locator('#admin-search').fill(USER_EMAIL);
  assert.equal(await A.locator('.admin-user').count(), 1);
});

test('他人のデータは見るだけ（編集しようとすると止まり、相手の端末も変わらない）', async () => {
  await card().locator('button', { hasText: 'データを見る' }).click();
  await A.waitForSelector('.banner-admin');
  assert.match(await A.locator('.banner-admin').innerText(), /見るだけ/);
  await A.waitForFunction(() => [...document.querySelectorAll('svg.clock text')].some((t) => t.textContent.includes('学校')), null, { timeout: 10000 });
  await A.locator('.chips-row .chip', { hasText: '勉強' }).click();
  await A.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await A.waitForSelector('.toast', { timeout: 5000 });
  assert.match(await A.locator('.toast').innerText(), /見るだけ/);
  await A.waitForTimeout(1500);
  assert.ok(!(await clockLabels(A)).includes('勉強'), 'nothing written on the admin screen');
  assert.ok(!(await clockLabels(U)).includes('勉強'), "nothing written on the user's device");
  await A.locator('.toast button[aria-label="閉じる"]').click();
  await A.locator('.banner-admin button', { hasText: '自分に戻る' }).click();
  await A.waitForFunction(() => !document.querySelector('.banner-admin'));
});

test('書き出す', async () => {
  await A.locator('.tabbar button', { hasText: '管理' }).click();
  await A.locator('#admin-search').fill(USER_EMAIL);
  const [dl] = await Promise.all([A.waitForEvent('download'), card().locator('button', { hasText: '書き出す' }).click()]);
  const json = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  user = json.profile.uid;
  assert.equal(json.profile.email, USER_EMAIL);
  assert.equal(json.days.flatMap((d) => Object.values(d.entries)).length, 1);
  assert.ok(json.meta);
});

test('データを削除（確認の入力が違うと消えない）', async () => {
  await card().locator('button', { hasText: 'データを削除' }).click();
  await A.locator('.dialog input').fill('wrong@example.com');
  await A.locator('.dialog button', { hasText: 'OK' }).click();
  await A.waitForSelector('text=入力が一致しませんでした');
  await A.locator('.dialog button', { hasText: 'OK' }).click();
  assert.equal((await read(`users/${user}/meta/main`, OWNER)).status, 200);
  await card().locator('button', { hasText: 'データを削除' }).click();
  await A.locator('.dialog input').fill(USER_EMAIL);
  await A.locator('.dialog button', { hasText: 'OK' }).click();
  await A.waitForSelector('text=削除しました', { timeout: 10000 });
  await A.locator('.dialog button', { hasText: 'OK' }).click();
  // 相手のアプリが開いたままなら、設定は初期の状態から始め直す（記録は消えたまま）
  assert.ok(!(await read(`users/${user}/days`, OWNER)).body.documents, 'day records deleted');
  await U.waitForFunction(() => !document.querySelector('svg.clock g[opacity] text'), null, { timeout: 10000 });
});

test('前回「管理」を開いていても、管理者でなければ予定のタブ', async () => {
  await U.evaluate(() => localStorage.setItem('ds.tab', 'admin'));
  await U.reload();
  await U.waitForSelector('svg.clock', { timeout: 15000 });
});

test('画面のエラーが出ていない', () => {
  assert.deepEqual(app.errors, []);
});
