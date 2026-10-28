// 設定のずれを防ぐテスト（node --test scripts/config.test.mjs）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADMIN_UID } from '../src/adminConfig.ts';

test('管理者の UID：src/adminConfig.ts と firestore.rules が同じ', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const m = rules.match(/function isAdmin\(\)\s*\{[^}]*request\.auth\.uid == '([^']+)'/);
  assert.ok(m, 'firestore.rules に isAdmin() が見つかりません');
  assert.equal(m[1], ADMIN_UID);
});
