// 利用者が自分でアカウントを削除する（エミュレーター）
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { IPHONE, closeSheet, launch, login, serve, syncMode } from '../helpers.mjs';
import { OWNER, PASSWORD, read, run, signIn } from './emu.mjs';

const EMAIL = `delete-${run}@example.com`;
let server, app, page, uid;

const openDelete = async () => {
  await page.locator('.topbar button[aria-label="設定"]').click();
  await page.locator('.delete-account').click();
};

before(async () => {
  server = await serve('emulator');
  app = await launch();
  page = await app.newPage(IPHONE);
  await page.goto(server.url);
  await page.waitForSelector('svg.clock');
  await login(page, EMAIL, PASSWORD, true);
  await closeSheet(page);
  await page.waitForSelector('.chips-row .chip', { timeout: 15000 });
  await page.locator('.chips-row .chip', { hasText: '学校' }).click();
  await page.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await page.waitForSelector('.sheet', { state: 'detached' });
  await page.locator('.tabbar button', { hasText: '日記' }).click();
  await page.locator('.diary-input').fill('消える日記');
  await page.waitForTimeout(1200);
  await page.locator('.tabbar button', { hasText: '予定' }).click();
  uid = (await signIn(EMAIL)).uid;
  await page.waitForTimeout(1000);
  assert.equal((await read(`users/${uid}/meta/main`, OWNER)).status, 200);
});

after(async () => {
  await app?.close();
  await server?.close();
});

test('キャンセル・入力違いでは削除しない', async () => {
  await openDelete();
  await page.locator('.dialog button', { hasText: 'キャンセル' }).click();
  await page.locator('.delete-account').click();
  await page.locator('.dialog button', { hasText: '削除に進む' }).click();
  await page.locator('.dialog input').fill('けす');
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await page.waitForSelector('text=入力が一致しませんでした');
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await closeSheet(page);
  assert.ok(await signIn(EMAIL), 'account still exists');
  assert.equal((await read(`users/${uid}/meta/main`, OWNER)).status, 200);
});

test('ログインから時間がたっていると、パスワードを聞く（違うと削除しない）', async () => {
  // ログインから 10 分たったことにする
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 10 * 60_000;
  });
  await openDelete();
  await page.locator('.dialog button', { hasText: '削除に進む' }).click();
  await page.locator('.dialog input').fill('削除');
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await page.waitForSelector('.dialog-title:has-text("パスワード")');
  assert.equal(await page.locator('.dialog input').getAttribute('type'), 'password');
  await page.locator('.dialog input').fill('wrong-password');
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await page.waitForSelector('.sheet .error-text');
  assert.match(await page.locator('.sheet .error-text').innerText(), /パスワードが違います/);
  assert.ok(await signIn(EMAIL), 'account still exists');
  assert.equal((await read(`users/${uid}/meta/main`, OWNER)).status, 200);
  assert.ok((await page.locator('text=ログイン中').count()) === 1, 'still signed in');
  await closeSheet(page);
  await page.waitForFunction(() => [...document.querySelectorAll('svg.clock text')].some((t) => t.textContent.includes('学校')), null, { timeout: 10000 });
});

test('正しいパスワードで、データとアカウントが消える', async () => {
  await openDelete();
  await page.locator('.dialog button', { hasText: '削除に進む' }).click();
  await page.locator('.dialog input').fill('削除');
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await page.locator('.dialog input[type=password]').fill(PASSWORD);
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await page.waitForSelector('text=アカウントを削除しました', { timeout: 15000 });
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  assert.equal(await signIn(EMAIL), null, 'cannot sign in any more');
  await page.waitForTimeout(2000);
  for (const path of [`users/${uid}`, `users/${uid}/meta/main`]) assert.equal((await read(path, OWNER)).status, 404, path);
  const days = await read(`users/${uid}/days`, OWNER);
  assert.ok(!days.body.documents, 'no day records left');
  assert.equal(await page.locator('.sheet input[type=email]').count(), 1, 'settings shows the login form');
  await closeSheet(page);
  assert.equal(await syncMode(page), 'この端末のみ');
  const local = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ds.days.v1') || '{}')).length);
  assert.equal(local, 0, 'no records left on this device');
});

test('画面のエラーが出ていない', () => {
  assert.deepEqual(app.errors, []);
});
