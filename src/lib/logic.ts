import type { DayDoc, Entry, Layer, Meta } from './types.ts';
import { UNCATEGORIZED } from './types.ts';
import { DAY_MIN, addDays } from './time.ts';
import { DEL, uid } from './patch.ts';
import type { Patch } from './patch.ts';

export function dayEntries(day: DayDoc | undefined, layer?: Layer): Entry[] {
  if (!day) return [];
  const list = Object.values(day.entries ?? {});
  return (layer ? list.filter((e) => e.layer === layer) : list).sort((a, b) => a.start - b.start);
}

export interface Piece {
  date: string;
  start: number;
  end: number;
}

/**
 * 開始・終了（0〜1439, 終了の 0 は 24:00 扱い）から日ごとの区間に分ける。
 * 終了 <= 開始 のときは翌日にまたぐ予定として 2 つに分ける。
 */
export function splitRange(date: string, start: number, end: number): { pieces: Piece[]; crosses: boolean } {
  const e = end === 0 ? DAY_MIN : end;
  if (e > start) return { pieces: [{ date, start, end: e }], crosses: false };
  const pieces: Piece[] = [{ date, start, end: DAY_MIN }];
  if (end > 0) pieces.push({ date: addDays(date, 1), start: 0, end });
  return { pieces, crosses: true };
}

/** 同じ日・同じ層で [start, end) と重なる予定 */
export function findOverlaps(day: DayDoc | undefined, layer: Layer, start: number, end: number, excludeId?: string): Entry[] {
  return dayEntries(day, layer).filter((o) => o.id !== excludeId && o.start < end && o.end > start);
}

/** 重なった部分を削る変更（entries 以下のパッチ）を作る */
export function trimPatch(overlaps: Entry[], start: number, end: number): Patch {
  const patch: Patch = {};
  for (const o of overlaps) {
    if (o.start >= start && o.end <= end) {
      patch[o.id] = DEL;
    } else if (o.start < start && o.end > end) {
      patch[o.id] = { ...o, end: start };
      const rest = uid();
      patch[rest] = { ...o, id: rest, start: end };
    } else if (o.start < start) {
      patch[o.id] = { ...o, end: start };
    } else {
      patch[o.id] = { ...o, start: end };
    }
  }
  return patch;
}

export interface Bucket {
  plan: number;
  actual: number;
}

export interface CategoryTotal extends Bucket {
  categoryId: string;
  items: Map<string, Bucket>;
}

export interface Totals {
  plan: number;
  actual: number;
  categories: Map<string, CategoryTotal>;
  items: Map<string, Bucket>;
}

export function aggregate(days: Record<string, DayDoc>, dates: string[], meta: Meta): Totals {
  const totals: Totals = { plan: 0, actual: 0, categories: new Map(), items: new Map() };
  for (const date of dates) {
    for (const e of dayEntries(days[date])) {
      const len = e.end - e.start;
      if (len <= 0) continue;
      const item = meta.items[e.itemId];
      const catId = item?.categoryId && meta.categories[item.categoryId] ? item.categoryId : UNCATEGORIZED;
      let cat = totals.categories.get(catId);
      if (!cat) {
        cat = { categoryId: catId, plan: 0, actual: 0, items: new Map() };
        totals.categories.set(catId, cat);
      }
      let inCat = cat.items.get(e.itemId);
      if (!inCat) {
        inCat = { plan: 0, actual: 0 };
        cat.items.set(e.itemId, inCat);
      }
      let all = totals.items.get(e.itemId);
      if (!all) {
        all = { plan: 0, actual: 0 };
        totals.items.set(e.itemId, all);
      }
      cat[e.layer] += len;
      inCat[e.layer] += len;
      all[e.layer] += len;
      totals[e.layer] += len;
    }
  }
  return totals;
}

export function goalValue(t: Totals, targetType: 'category' | 'item', targetId: string): Bucket {
  const b = targetType === 'category' ? t.categories.get(targetId) : t.items.get(targetId);
  return { plan: b?.plan ?? 0, actual: b?.actual ?? 0 };
}
