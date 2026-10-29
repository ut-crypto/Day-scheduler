// 2 台の端末の同期（エミュレーター）
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { IPHONE, PC, clockLabels, closeSheet, dragClock, launch, login, serve, syncMode, tapClock } from '../helpers.mjs';
import { PASSWORD, run } from './emu.mjs';

const EMAIL = `sync-${run}@example.com`;
let server, app, A, B;

before(async () => {
  server = await serve('emulator');
  app = await launch();
  A = await app.newPage(IPHONE, 'A');
  B = await app.newPage(PC, 'B');
});

after(async () => {
  await app?.close();
  await server?.close();
});

test('ログイン前のデータをアカウントに移せる', async () => {
  await A.goto(server.url);
  await A.waitForSelector('svg.clock');
  await A.locator('.chips-row .chip', { hasText: '学校' }).click();
  await A.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await A.waitForSelector('.sheet', { state: 'detached' });
  await A.locator('.topbar button[aria-label="設定"]').click();
  await A.locator('.sheet input[type=email]').fill(EMAIL);
  await A.locator('.sheet input[type=password]').fill(PASSWORD);
  await A.locator('.sheet .btn-row button', { hasText: '新規登録' }).click();
  await A.waitForSelector('.dialog-title:has-text("もう一度メールアドレス")');
  await A.locator('.dialog input').fill(EMAIL);
  await A.locator('.dialog button', { hasText: 'OK' }).click();
  await A.waitForSelector('.dialog-title:has-text("アカウントに移しますか")', { timeout: 20000 });
  await A.locator('.dialog button', { hasText: '移す' }).click();
  await closeSheet(A);
  await A.waitForFunction(() => [...document.querySelectorAll('svg.clock text')].some((t) => t.textContent.includes('学校')), null, { timeout: 10000 });
  assert.equal(await syncMode(A), '同期中');
});

test('別の端末で同じアカウントにログインすると同じデータ', async () => {
  await B.goto(server.url);
  await B.waitForSelector('svg.clock');
  await login(B, EMAIL, PASSWORD);
  await B.waitForTimeout(2000);
  assert.equal(await B.locator('.dialog').count(), 0, 'no upload prompt');
  await closeSheet(B);
  assert.ok((await clockLabels(B)).includes('学校'));
  const chips = (p) => p.$$eval('.chips-row .chip', (els) => els.map((e) => e.textContent).sort());
  assert.deepEqual(await chips(B), await chips(A), 'same history chips on both devices');
});

test('片方で追加・削除するともう片方にすぐ反映、同時の ToDo は両方残る', async () => {
  await dragClock(B, 142, 600, 720);
  await B.locator('.sheet .history .chip', { hasText: '勉強' }).click();
  await B.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await B.waitForSelector('.sheet', { state: 'detached' });
  await A.waitForFunction(() => [...document.querySelectorAll('svg.clock text')].some((t) => t.textContent.includes('勉強')), null, { timeout: 10000 });

  await A.locator('.tabbar button', { hasText: 'ToDo' }).click();
  await B.locator('.tabbar button', { hasText: 'ToDo' }).click();
  await A.locator('.todo-form input.input').first().fill('Aのやること');
  await B.locator('.todo-form input.input').first().fill('Bのやること');
  await Promise.all([A.locator('.todo-form button[type=submit]').click(), B.locator('.todo-form button[type=submit]').click()]);
  await A.waitForFunction(() => document.querySelectorAll('.todo-text').length === 2, null, { timeout: 10000 });
  await B.waitForFunction(() => document.querySelectorAll('.todo-text').length === 2, null, { timeout: 10000 });

  await A.locator('.tabbar button', { hasText: '予定' }).click();
  await B.locator('.tabbar button', { hasText: '予定' }).click();
  await tapClock(A, 142, 30);
  await A.locator('.sel-bar button[aria-label="削除"]').click();
  await A.locator('.dialog button', { hasText: '削除' }).click();
  await B.waitForFunction(() => ![...document.querySelectorAll('svg.clock text')].some((t) => t.textContent.includes('学校')), null, { timeout: 10000 });
});

test('再読み込みしてもログインとデータが残る', async () => {
  await A.reload();
  await A.waitForSelector('svg.clock');
  await A.waitForFunction(() => [...document.querySelectorAll('svg.clock text')].some((t) => t.textContent.includes('勉強')), null, { timeout: 10000 });
  assert.equal(await syncMode(A), '同期中');
});

test('画面のエラーが出ていない', () => {
  assert.deepEqual(app.errors, []);
});
