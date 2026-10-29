// 新規登録のメールアドレス確認（打ち間違い防止）
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { IPHONE, launch, serve } from '../helpers.mjs';
import { PASSWORD, run, signIn } from './emu.mjs';

const EMAIL = `signup-${run}@example.com`;
let server, app, page;

async function clickRegister() {
  await page.locator('.sheet .btn-row button', { hasText: '新規登録' }).click();
  await page.waitForSelector('.dialog-title:has-text("もう一度メールアドレス")');
}

before(async () => {
  server = await serve('emulator');
  app = await launch();
  page = await app.newPage(IPHONE);
  await page.goto(server.url);
  await page.waitForSelector('svg.clock');
  await page.locator('.topbar button[aria-label="設定"]').click();
  await page.locator('.sheet input[type=email]').fill(EMAIL);
  await page.locator('.sheet input[type=password]').fill(PASSWORD);
});

after(async () => {
  await app?.close();
  await server?.close();
});

test('確認のメールアドレスが違うと、アカウントは作られない', async () => {
  await clickRegister();
  await page.locator('.dialog input').fill(`typo-${EMAIL}`);
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await page.waitForSelector('text=一致しませんでした');
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  assert.equal(await signIn(EMAIL), null, 'no account on mismatch');
});

test('確認が一致すれば登録できる', async () => {
  await clickRegister();
  await page.locator('.dialog input').fill(EMAIL);
  await page.locator('.dialog button', { hasText: 'OK' }).click();
  await page.waitForSelector('text=ログイン中', { timeout: 20000 });
  assert.ok(await signIn(EMAIL), 'account created');
});

test('画面のエラーが出ていない', () => {
  assert.deepEqual(app.errors, []);
});
