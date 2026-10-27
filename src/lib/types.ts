export type Layer = 'plan' | 'actual';

/** 1日の中の1件。start/end は 0:00 からの分（0〜1440, start < end） */
export interface Entry {
  id: string;
  layer: Layer;
  start: number;
  end: number;
  itemId: string;
  memo: string;
}

export interface DayDoc {
  date: string; // YYYY-MM-DD
  entries: Record<string, Entry>;
  diary?: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  order: number;
}

/** 予定名。色とカテゴリは予定名ごとに持つ */
export interface Item {
  id: string;
  name: string;
  categoryId: string | null;
  color: string;
  lastUsed: number;
  /** 履歴から外したもの（過去の記録のために残す） */
  hidden?: boolean;
}

export interface Goal {
  id: string;
  targetType: 'category' | 'item';
  targetId: string;
  minutes: number; // 1週間あたり
  mode: 'min' | 'max'; // 以上 / 以下
  order: number;
}

export interface TemplateEntry {
  start: number;
  end: number;
  itemId: string;
}

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  due: string | null;
  createdAt: number;
  doneAt: number | null;
}

export interface Meta {
  categories: Record<string, Category>;
  items: Record<string, Item>;
  goals: Record<string, Goal>;
  /** キーは曜日 '0'(日)〜'6'(土) */
  templates: Record<string, Record<string, TemplateEntry>>;
  todos: Record<string, Todo>;
}

export const UNCATEGORIZED = '_none';
