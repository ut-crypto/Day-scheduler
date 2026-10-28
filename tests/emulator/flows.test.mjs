// 新しいルールのもとで、アプリのいろいろな書き込みが拒否されないこと（エミュレーター）
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { IPHONE, closeSheet, dayKey, launch, login, serve } from '../helpers.mjs';
import { OWNER, PASSWORD, read, run } from './emu.mjs';

const EMAIL = `flows-${run}@example.com`;
let server, app, page, uid, today;

const denied = () => page.locator('.toast', { hasText: '拒否' }).count();
const meta = async () => (await read(`users/${uid}/meta/main`, OWNER)).data;

before(async () => {
  server = await serve('emulator');
  app = await launch();
  page = await app.newPage(IPHONE);
  await page.goto(server.url);
  await page.waitForSelector('svg.clock');
  await login(page, EMAIL, PASSWORD, true);
  await closeSheet(page);
  await page.waitForSelector('.chips-row .chip', { timeout: 15000 });
  today = await dayKey(page);
  uid = await page.evaluate(async () => {
    const db = await new Promise((r) => {
      const req = indexedDB.open('firebaseLocalStorageDb');
      req.onsuccess = () => r(req.result);
    });
    const all = await new Promise((r) => {
      const q = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll();
      q.onsuccess = () => r(q.result);
    });
    return all.find((x) => x.fbase_key.startsWith('firebase:authUser'))?.value.uid;
  });
  assert.ok(uid, 'uid found');
});

after(async () => {
  await app?.close();
  await server?.close();
});

test('初期データ・プロフィールが保存される', async () => {
  await page.waitForTimeout(1500);
  assert.ok(Object.keys((await meta())?.items ?? {}).length > 0, 'seeded items');
  assert.equal((await read(`users/${uid}`, OWNER)).data?.email, EMAIL);
});

test('予定・日記（書く・消す）・テンプレート（置き換え）・カテゴリの削除・目標・ToDo', async () => {
  await page.locator('.chips-row .chip', { hasText: '学校' }).click();
  await page.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await page.waitForSelector('.sheet', { state: 'detached' });

  await page.locator('.tool-btn', { hasText: 'テンプレート' }).click();
  await page.locator('.sheet button', { hasText: 'テンプレートとして保存' }).click();
  await page.waitForTimeout(500);
  await page.locator('.sheet button', { hasText: 'テンプレートとして保存' }).click();
  await page.locator('.dialog button', { hasText: '上書き' }).click();
  await closeSheet(page);

  await page.locator('.tabbar button', { hasText: '日記' }).click();
  await page.locator('.diary-input').fill('日記です');
  await page.waitForTimeout(1200);
  await page.locator('.diary-input').fill('');
  await page.waitForTimeout(1200);

  // カテゴリを消すとそのカテゴリの目標も消えるので、目標より先に
  await page.locator('.topbar button[aria-label="設定"]').click();
  await page.locator('.manage-row button[aria-label="削除"]').first().click();
  await page.locator('.dialog button', { hasText: '削除' }).click();
  await closeSheet(page);
  await page.locator('.tabbar button', { hasText: '目標' }).click();
  await page.locator('button', { hasText: '目標を追加' }).click();
  await page.locator('.sheet input[type=number]').fill('5');
  await page.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await page.waitForSelector('.goal-card');

  await page.locator('.tabbar button', { hasText: 'ToDo' }).click();
  await page.locator('.todo-form input.input').first().fill('やること');
  await page.locator('.todo-form button[type=submit]').click();
  await page.locator('.todo-check').first().click();

  await page.waitForTimeout(1500);

  assert.equal(await denied(), 0, 'no permission-denied toast');
  const m = await meta();
  assert.equal(Object.keys(m.templates).length, 1, 'one weekday template');
  assert.equal(Object.keys(Object.values(m.templates)[0]).length, 1, 'template replaced, not doubled');
  assert.equal(Object.keys(m.goals).length, 1);
  assert.equal(Object.values(m.todos)[0].done, true);
  const d = (await read(`users/${uid}/days/${today}`, OWNER)).data;
  assert.equal(Object.keys(d.entries).length, 1);
  assert.equal(d.diary, '');
});

test('画面のエラーが出ていない', () => {
  assert.deepEqual(app.errors, []);
});
