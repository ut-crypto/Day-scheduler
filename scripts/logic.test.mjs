// 予定の計算ロジックのテスト（node --test scripts/logic.test.mjs）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitRange, findOverlaps, trimPatch, aggregate } from '../src/lib/logic.ts';
import { applyPatch, DEL } from '../src/lib/patch.ts';
import { weekStart, addDays, fmtDur, fmtClock } from '../src/lib/time.ts';
import { isNewerVersion } from '../src/lib/version.ts';

const day = (entries) => ({ date: '2026-10-27', entries: Object.fromEntries(entries.map((e) => [e.id, e])) });
const e = (id, start, end, layer = 'plan', itemId = 'a') => ({ id, layer, start, end, itemId, memo: '' });

test('splitRange: 通常・24時終わり・日付またぎ', () => {
  assert.deepEqual(splitRange('2026-10-27', 60, 120), { pieces: [{ date: '2026-10-27', start: 60, end: 120 }], crosses: false });
  assert.deepEqual(splitRange('2026-10-27', 1380, 0), { pieces: [{ date: '2026-10-27', start: 1380, end: 1440 }], crosses: false });
  assert.deepEqual(splitRange('2026-10-27', 1380, 420), {
    pieces: [
      { date: '2026-10-27', start: 1380, end: 1440 },
      { date: '2026-10-28', start: 0, end: 420 },
    ],
    crosses: true,
  });
  // 月末・年末をまたぐ
  assert.equal(splitRange('2026-12-31', 1380, 60).pieces[1].date, '2027-01-01');
});

test('findOverlaps: 同じ層だけ・接しているだけは重ならない', () => {
  const d = day([e('x', 60, 120), e('y', 120, 180), e('z', 90, 150, 'actual')]);
  assert.deepEqual(findOverlaps(d, 'plan', 100, 130).map((o) => o.id), ['x', 'y']);
  assert.deepEqual(findOverlaps(d, 'plan', 120, 120 + 5).map((o) => o.id), ['y']);
  assert.deepEqual(findOverlaps(d, 'plan', 0, 60), []);
  assert.deepEqual(findOverlaps(d, 'plan', 100, 130, 'x').map((o) => o.id), ['y']);
});

test('trimPatch: 削除・前後を削る・真ん中で分割', () => {
  const inner = e('in', 70, 80);
  const left = e('l', 0, 70);
  const right = e('r', 90, 200);
  const wrap = e('w', 0, 300);
  const p1 = trimPatch([inner, left, right], 60, 100);
  assert.equal(p1.in, DEL);
  assert.equal(p1.l.end, 60);
  assert.equal(p1.r.start, 100);
  const p2 = trimPatch([wrap], 60, 100);
  const parts = Object.values(p2);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts.map((x) => [x.start, x.end]).sort((a, b) => a[0] - b[0]), [[0, 60], [100, 300]]);
  // パッチを当てた結果、重なりが消えている
  const after = applyPatch(day([wrap]), { entries: p2 });
  assert.deepEqual(findOverlaps(after, 'plan', 60, 100), []);
});

test('applyPatch: 入れ子のマージと削除', () => {
  const base = { a: { x: 1, y: 2 }, b: 3 };
  assert.deepEqual(applyPatch(base, { a: { y: DEL, z: 4 }, c: 5 }), { a: { x: 1, z: 4 }, b: 3, c: 5 });
  assert.deepEqual(base, { a: { x: 1, y: 2 }, b: 3 });
});

test('週は日曜はじまり', () => {
  assert.equal(weekStart('2026-10-27'), '2026-10-25'); // 火 → 日
  assert.equal(weekStart('2026-10-25'), '2026-10-25'); // 日
  assert.equal(weekStart('2026-10-31'), '2026-10-25'); // 土
  assert.equal(weekStart('2026-11-01'), '2026-11-01'); // 次の日曜
  assert.equal(addDays('2026-10-25', 6), '2026-10-31');
});

test('aggregate: カテゴリ＋内訳、予定と実績を分けて合計', () => {
  const meta = {
    categories: { c1: { id: 'c1', name: '勉強', color: '#000', order: 0 } },
    items: {
      a: { id: 'a', name: '数学', categoryId: 'c1', color: '#000', lastUsed: 0 },
      b: { id: 'b', name: '英語', categoryId: 'c1', color: '#000', lastUsed: 0 },
      c: { id: 'c', name: '散歩', categoryId: null, color: '#000', lastUsed: 0 },
    },
    goals: {}, templates: {}, todos: {},
  };
  const days = {
    '2026-10-25': { date: '2026-10-25', entries: { 1: e('1', 0, 60, 'plan', 'a'), 2: e('2', 0, 45, 'actual', 'a') } },
    '2026-10-26': { date: '2026-10-26', entries: { 3: e('3', 60, 90, 'plan', 'b'), 4: e('4', 100, 130, 'actual', 'c') } },
    '2026-11-01': { date: '2026-11-01', entries: { 5: e('5', 0, 600, 'plan', 'a') } },
  };
  const week = Array.from({ length: 7 }, (_, i) => addDays('2026-10-25', i));
  const t = aggregate(days, week, meta);
  assert.equal(t.plan, 90);
  assert.equal(t.actual, 75);
  const c1 = t.categories.get('c1');
  assert.deepEqual([c1.plan, c1.actual], [90, 45]);
  assert.deepEqual(c1.items.get('a'), { plan: 60, actual: 45 });
  assert.deepEqual(c1.items.get('b'), { plan: 30, actual: 0 });
  assert.deepEqual([t.categories.get('_none').plan, t.categories.get('_none').actual], [0, 30]);
});

test('表示形式', () => {
  assert.equal(fmtDur(420), '7h');
  assert.equal(fmtDur(65), '1h5m');
  assert.equal(fmtDur(45), '45m');
  assert.equal(fmtDur(0), '0m');
  assert.equal(fmtDur(-90), '-1h30m');
  assert.equal(fmtDur(10080), '168h');
  assert.equal(fmtClock(1440), '24:00');
  assert.equal(fmtClock(5), '00:05');
});

test('バージョンの比較：番号が大きい時だけ新しい', () => {
  assert.equal(isNewerVersion('1.5.3', '1.5.2'), true);
  assert.equal(isNewerVersion('1.6.0', '1.5.9'), true);
  assert.equal(isNewerVersion('2.0.0', '1.10.0'), true);
  assert.equal(isNewerVersion('1.10.0', '1.9.0'), true);
  assert.equal(isNewerVersion('1.5.1', '1.5.2'), false); // 古いファイルが返ってきた時
  assert.equal(isNewerVersion('1.5.2', '1.5.2'), false);
});
