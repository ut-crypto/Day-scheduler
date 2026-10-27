/**
 * 変更は「入れ子のオブジェクト」で表す。値に DEL を置くとそのキーを消す。
 * 端末同士で別々の項目を同時に編集しても上書きし合わないよう、
 * 常に変わった部分だけを送る。
 */
export const DEL = Symbol('delete');

export type Patch = { [key: string]: unknown };

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** patch を target に適用した新しいオブジェクトを返す（target は変更しない） */
export function applyPatch<T>(target: T, patch: Patch): T {
  const out: Record<string, unknown> = isPlain(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === DEL) {
      delete out[k];
    } else if (isPlain(v)) {
      out[k] = applyPatch(out[k], v as Patch);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/** DEL を別の値（Firestore の deleteField() など）に置き換える */
export function mapDeletes(patch: Patch, replacement: () => unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === DEL) out[k] = replacement();
    else if (isPlain(v)) out[k] = mapDeletes(v as Patch, replacement);
    else out[k] = v;
  }
  return out;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
