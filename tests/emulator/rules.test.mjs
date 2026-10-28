// Firestore のセキュリティルール（firestore.rules）
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { OWNER, account, read, remove, run, write } from './emu.mjs';
import { ADMIN_UID } from '../../src/adminConfig.ts';

let a, b, admin;
const day = '2026-10-28';
const entry = { id: 'e1', layer: 'plan', start: 60, end: 120, itemId: 'i1', memo: '' };

before(async () => {
  a = await account(`rules-a-${run}@example.com`);
  b = await account(`rules-b-${run}@example.com`);
  admin = await account(`rules-admin-${run}@example.com`, ADMIN_UID);
});

test('自分のプロフィール・設定・日の記録を書ける', async () => {
  const profile = { uid: a.uid, email: 'x@example.com', name: null, provider: 'email', createdAt: 'Wed, 28 Oct 2026 00:00:00 GMT', lastSeen: Date.now(), version: '1.7.0' };
  assert.equal(await write(`users/${a.uid}`, profile, a.token), 200);
  assert.equal(await write(`users/${a.uid}`, { lastSeen: Date.now(), version: '1.7.1' }, a.token, { merge: true }), 200);
  assert.equal(await write(`users/${a.uid}/meta/main`, { categories: { c1: { id: 'c1', name: '勉強', color: '#000', order: 0 } }, items: {}, goals: {}, templates: {}, todos: {} }, a.token), 200);
  assert.equal(await write(`users/${a.uid}/meta/main`, { todos: { t1: { id: 't1', text: 'x', done: false, due: null, createdAt: 1, doneAt: null } } }, a.token, { merge: true }), 200);
  assert.equal(await write(`users/${a.uid}/days/${day}`, { date: day, entries: { e1: entry }, diary: '日記' }, a.token), 200);
  assert.equal(await write(`users/${a.uid}/days/${day}`, { date: day, diary: '' }, a.token, { merge: true }), 200);
  assert.equal((await read(`users/${a.uid}/days/${day}`, a.token)).status, 200);
});

test('決まった形でない書き込みは拒否される', async () => {
  assert.equal(await write(`users/${a.uid}`, { uid: b.uid }, a.token, { merge: true }), 403, 'profile with another uid');
  assert.equal(await write(`users/${a.uid}`, { role: 'admin' }, a.token, { merge: true }), 403, 'unknown profile field');
  assert.equal(await write(`users/${a.uid}/meta/other`, { items: {} }, a.token), 403, 'meta doc other than main');
  assert.equal(await write(`users/${a.uid}/meta/main`, { evil: 1 }, a.token, { merge: true }), 403, 'unknown meta field');
  assert.equal(await write(`users/${a.uid}/meta/main`, { categories: 'x' }, a.token, { merge: true }), 403, 'categories not a map');
  assert.equal(await write(`users/${a.uid}/days/hello`, { date: 'hello', entries: {} }, a.token), 403, 'day id not a date');
  assert.equal(await write(`users/${a.uid}/days/${day}`, { date: '2026-10-29' }, a.token, { merge: true }), 403, 'date does not match');
  assert.equal(await write(`users/${a.uid}/days/2026-10-30`, { date: '2026-10-30', entries: {}, extra: true }, a.token), 403, 'unknown day field');
  assert.equal(await write(`users/${a.uid}/days/${day}`, { diary: 'あ'.repeat(100001) }, a.token, { merge: true }), 403, 'diary too long');
  assert.equal(await write(`users/${a.uid}/days/${day}`, { entries: 'x' }, a.token, { merge: true }), 403, 'entries not a map');
  assert.equal(await write(`users/${a.uid}/other/x`, { a: 1 }, a.token), 403, 'unknown collection');
  assert.equal(await write(`elsewhere/x`, { a: 1 }, a.token), 403, 'outside users');
});

test('前の版が書いた項目が残っていても、ほかの項目は書き換えられる', async () => {
  assert.equal(await write(`users/${a.uid}/meta/main`, { legacy: { old: true } }, OWNER, { merge: true }), 200);
  assert.equal(await write(`users/${a.uid}/meta/main`, { goals: { g1: { id: 'g1', targetType: 'item', targetId: 'i1', minutes: 60, mode: 'min', order: 0 } } }, a.token, { merge: true }), 200);
});

test('他人・ログインしていない人は読み書きできない', async () => {
  assert.equal((await read(`users/${a.uid}/meta/main`, b.token)).status, 403);
  assert.equal(await write(`users/${a.uid}/days/${day}`, { date: day, diary: 'x' }, b.token, { merge: true }), 403);
  assert.equal(await remove(`users/${a.uid}/days/${day}`, b.token), 403);
  assert.equal((await read(`users/${a.uid}/meta/main`)).status, 403);
  assert.equal((await read('users', b.token)).status, 403, 'regular account cannot list accounts');
  assert.equal((await read('users')).status, 403);
});

test('管理者は見る・削除はできるが、書き換えはできない', async () => {
  assert.equal((await read('users', admin.token)).status, 200);
  assert.equal((await read(`users/${a.uid}/meta/main`, admin.token)).status, 200);
  assert.equal((await read(`users/${a.uid}/days/${day}`, admin.token)).status, 200);
  assert.equal(await write(`users/${a.uid}/days/${day}`, { date: day, diary: '管理者' }, admin.token, { merge: true }), 403);
  assert.equal(await write(`users/${a.uid}/meta/main`, { todos: {} }, admin.token, { merge: true }), 403);
  assert.equal(await write(`users/${a.uid}`, { version: '0' }, admin.token, { merge: true }), 403);
  assert.equal(await remove(`users/${a.uid}/days/${day}`, admin.token), 200);
});

test('自分のデータは自分で削除できる', async () => {
  assert.equal(await remove(`users/${a.uid}/meta/main`, a.token), 200);
  assert.equal(await remove(`users/${a.uid}`, a.token), 200);
});
