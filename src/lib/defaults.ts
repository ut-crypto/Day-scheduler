import type { Meta } from './types.ts';

export const PALETTE = [
  '#f28b9a', '#e85d75', '#e53950', '#d81b60', '#c2185b', '#ad1457', '#880e4f',
  '#ce93d8', '#ba68c8', '#ab47bc', '#8e24aa', '#7b3fbf', '#5e35b1', '#4527a0',
  '#90caf9', '#64b5f6', '#42a5f5', '#29b6f6', '#1e88e5', '#3949ab', '#5c6bc0',
  '#80cbc4', '#26a69a', '#00897b', '#66bb6a', '#43a047', '#2e7d32', '#9ccc65',
  '#ffd54f', '#ffb300', '#f5a623', '#fb8c00', '#f4511e', '#8d6e63', '#78909c',
];

export function emptyMeta(): Meta {
  return { categories: {}, items: {}, goals: {}, templates: {}, todos: {} };
}

/**
 * 初回起動時の初期データ。ID を固定しているので、
 * 2 台で同時に初期化しても同じデータに重なるだけで重複しない。
 */
export function seedMeta(): Meta {
  const cats: [string, string, string][] = [
    ['seed-c-sleep', '睡眠', '#29b6f6'],
    ['seed-c-life', '生活', '#e85d75'],
    ['seed-c-study', '勉強', '#d81b60'],
    ['seed-c-school', '学校・仕事', '#e53950'],
    ['seed-c-move', '移動', '#f5a623'],
    ['seed-c-sport', '運動', '#5c6bc0'],
    ['seed-c-free', '自由時間', '#7b3fbf'],
  ];
  const items: [string, string, string, string][] = [
    ['seed-i-sleep', '睡眠', 'seed-c-sleep', '#29b6f6'],
    ['seed-i-meal', '食事', 'seed-c-life', '#42a5f5'],
    ['seed-i-bath', 'お風呂', 'seed-c-life', '#f28b9a'],
    ['seed-i-study', '勉強', 'seed-c-study', '#d81b60'],
    ['seed-i-school', '学校', 'seed-c-school', '#e53950'],
    ['seed-i-work', '仕事', 'seed-c-school', '#8d6e63'],
    ['seed-i-move', '移動', 'seed-c-move', '#f5a623'],
    ['seed-i-sport', '運動', 'seed-c-sport', '#5c6bc0'],
    ['seed-i-rest', '休憩', 'seed-c-free', '#7b3fbf'],
    ['seed-i-hobby', '趣味', 'seed-c-free', '#26a69a'],
  ];
  const meta = emptyMeta();
  cats.forEach(([id, name, color], order) => {
    meta.categories[id] = { id, name, color, order };
  });
  items.forEach(([id, name, categoryId, color], i) => {
    meta.items[id] = { id, name, categoryId, color, lastUsed: items.length - i };
  });
  return meta;
}
