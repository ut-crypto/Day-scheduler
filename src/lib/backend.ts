import type { DayDoc, Meta } from './types.ts';
import { applyPatch } from './patch.ts';
import type { Patch } from './patch.ts';

export interface BackendHandlers {
  /** meta が無い時は null。fromServer=false はオフラインのキャッシュ由来 */
  meta(meta: Meta | null, fromServer: boolean): void;
  days(days: Record<string, DayDoc>): void;
  error(message: string): void;
}

export interface Backend {
  readonly kind: 'local' | 'cloud';
  start(h: BackendHandlers): void;
  setRange(from: string, to: string): void;
  patchMeta(p: Patch): void;
  patchDay(date: string, p: Patch): void;
  stop(): void;
}

const META_KEY = 'ds.meta.v1';
const DAYS_KEY = 'ds.days.v1';

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readLocalData(): { meta: Meta | null; days: Record<string, DayDoc> } {
  return { meta: readJSON<Meta>(META_KEY), days: readJSON<Record<string, DayDoc>>(DAYS_KEY) ?? {} };
}

/** この端末に保存したログイン前のデータを消す（アカウントを削除した時） */
export function clearLocalData() {
  try {
    localStorage.removeItem(META_KEY);
    localStorage.removeItem(DAYS_KEY);
  } catch {
    /* 消せなくても、アカウントの削除は済んでいる */
  }
}

/** ログインしていない時の保存先（この端末のブラウザ内） */
export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  private meta: Meta | null = null;
  private days: Record<string, DayDoc> = {};
  private h: BackendHandlers | null = null;

  start(h: BackendHandlers) {
    this.h = h;
    const data = readLocalData();
    this.meta = data.meta;
    this.days = data.days;
    h.meta(this.meta, true);
    h.days(this.days);
  }

  setRange() {}

  patchMeta(p: Patch) {
    this.meta = applyPatch(this.meta ?? ({} as Meta), p);
    if (!writeJSON(META_KEY, this.meta)) this.h?.error('この端末に保存できませんでした（容量不足の可能性があります）');
    this.h?.meta(this.meta, true);
  }

  patchDay(date: string, p: Patch) {
    const next = applyPatch(this.days[date] ?? { date, entries: {} }, p);
    this.days = { ...this.days, [date]: { ...next, date } };
    if (!writeJSON(DAYS_KEY, this.days)) this.h?.error('この端末に保存できませんでした（容量不足の可能性があります）');
    this.h?.days(this.days);
  }

  stop() {
    this.h = null;
  }
}
