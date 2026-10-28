import { useSyncExternalStore } from 'react';
import { ADMIN_UID } from '../adminConfig.ts';
import type { Backend } from './backend.ts';
import { LocalBackend, clearLocalData, readLocalData } from './backend.ts';
import { firebaseConfig } from './config.ts';
import type { Cloud, CloudUser, Profile } from './cloud.ts';
import { emptyMeta, seedMeta } from './defaults.ts';
import { dayEntries, findOverlaps, trimPatch } from './logic.ts';
import type { Piece } from './logic.ts';
import { DEL, uid } from './patch.ts';
import type { Patch } from './patch.ts';
import { addDays, weekStart } from './time.ts';
import type { DayDoc, Entry, Layer, Meta, TemplateEntry } from './types.ts';

export interface AppState {
  ready: boolean;
  meta: Meta;
  days: Record<string, DayDoc>;
  mode: 'local' | 'cloud';
  syncConfigured: boolean;
  user: CloudUser | null;
  /** ログイン直後、この端末のデータをアカウントへ移すか確認中 */
  askUpload: boolean;
  error: string | null;
  /** 管理者のアカウントでログインしている */
  isAdmin: boolean;
  /** 管理者が別のアカウントのデータを表示している時、その相手 */
  viewingAs: Profile | null;
}

let state: AppState = {
  ready: false,
  meta: emptyMeta(),
  days: {},
  mode: 'local',
  syncConfigured: !!firebaseConfig,
  user: null,
  askUpload: false,
  error: null,
  isAdmin: false,
  viewingAs: null,
};

const listeners = new Set<() => void>();
function set(p: Partial<AppState>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

export function getState() {
  return state;
}

export function useStore(): AppState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

let backend: Backend | null = null;
let cloud: Cloud | null = null;
let range: { from: string; to: string } | null = null;
let focus = '';

function normalizeMeta(m: Meta | null): Meta {
  const e = emptyMeta();
  if (!m) return e;
  return {
    categories: m.categories ?? e.categories,
    items: m.items ?? e.items,
    goals: m.goals ?? e.goals,
    templates: m.templates ?? e.templates,
    todos: m.todos ?? e.todos,
  };
}

function localHasData(): boolean {
  const local = readLocalData();
  return Object.keys(local.days).length > 0 || (!!local.meta && JSON.stringify(local.meta) !== JSON.stringify(seedMeta()));
}

/** viewing：管理者が他人のデータを見ている（初期データを入れたり、移す確認を出したりしない） */
function use(next: Backend, viewing = false) {
  backend?.stop();
  backend = next;
  range = null;
  set({ ready: false, days: {}, mode: next.kind, askUpload: false });
  next.start({
    meta(m, fromServer) {
      if (m) {
        set({ meta: normalizeMeta(m), ready: true });
        return;
      }
      if (viewing) {
        set({ meta: emptyMeta(), ready: true });
        return;
      }
      if (next.kind === 'local') {
        next.patchMeta(seedMeta() as unknown as Patch);
        return;
      }
      // クラウドにまだデータが無い：サーバーで確認できてから初期化する
      if (!fromServer) return;
      if (localHasData()) set({ askUpload: true, ready: true, meta: emptyMeta() });
      else next.patchMeta(seedMeta() as unknown as Patch);
    },
    days(d) {
      set({ days: d });
    },
    error(message) {
      set({ error: message });
    },
  });
  if (focus) setFocus(focus);
}

export async function initStore() {
  if (!firebaseConfig) {
    use(new LocalBackend());
    return;
  }
  try {
    const mod = await import('./cloud.ts');
    cloud = mod.createCloud(firebaseConfig);
    cloud.redirectError.then((msg) => msg && set({ error: msg }));
    let first = true;
    cloud.onUser((u) => {
      const changed = first || u?.uid !== state.user?.uid;
      first = false;
      set({ user: u, isAdmin: u?.uid === ADMIN_UID });
      if (!changed) return;
      set({ viewingAs: null });
      use(u ? cloud!.backend(u.uid) : new LocalBackend());
    });
  } catch (e) {
    set({ error: `同期の準備に失敗しました：${String(e)}` });
    use(new LocalBackend());
  }
}

/** 表示中の日付に合わせて、読み込む期間（前後数か月）を決める */
export function setFocus(date: string) {
  focus = date;
  if (!backend) return;
  const ws = weekStart(date);
  const needFrom = addDays(ws, -7 * 9);
  const needTo = addDays(ws, 7 * 2 - 1);
  if (range && range.from <= needFrom && range.to >= needTo) return;
  range = { from: addDays(ws, -7 * 16), to: addDays(ws, 7 * 8 - 1) };
  backend.setRange(range.from, range.to);
}

/** 操作の記録（Google アナリティクス）。同期の設定が無い時は何もしない */
export function track(name: string, params?: Record<string, string | number>) {
  // 管理者が他人のデータを触っている間は、その人の使い方として記録しない
  if (state.viewingAs) return;
  cloud?.track(name, params);
}

// ---------- 管理者 ----------

/** 管理者が、指定したアカウントのデータを表示する（見るだけ。null で自分に戻る） */
export function viewAs(p: Profile | null) {
  if (!cloud || !state.user || !state.isAdmin) return;
  const other = p && p.uid !== state.user.uid ? p : null;
  set({ viewingAs: other });
  use(cloud.backend(other ? other.uid : state.user.uid), !!other);
}

export const admin = {
  watch: (cb: (list: Profile[], fromServer: boolean) => void, onError: (e: unknown) => void) => cloud!.watchProfiles(cb, onError),
  refresh: () => cloud!.refreshProfiles(),
  exportUser: (uid: string) => cloud!.exportUser(uid),
  deleteUserData: async (uid: string) => {
    if (state.viewingAs?.uid === uid) viewAs(null);
    return cloud!.deleteUserData(uid);
  },
};

export function clearError() {
  set({ error: null });
}

/** 管理者が他人のデータを表示している間は見るだけ（Firestore のルールでも書き換えは拒否される） */
function readOnly() {
  if (!state.viewingAs) return false;
  set({ error: '管理者として表示中は見るだけです（編集はできません）' });
  return true;
}

export function patchMeta(p: Patch) {
  if (readOnly()) return;
  backend?.patchMeta(p);
}

export function patchDay(date: string, p: Patch) {
  if (readOnly()) return;
  backend?.patchDay(date, p);
}

// ---------- ログイン ----------

export const auth = {
  google: () => cloud!.signInGoogle(),
  email: (email: string, password: string, create: boolean) => cloud!.signInEmail(email, password, create),
  reset: (email: string) => cloud!.resetPassword(email),
  signOut: () => cloud!.signOut(),
};

/**
 * 自分のアカウントを削除する：本人確認 → クラウドのデータ（予定・日記・設定・一覧用の情報）→ アカウント → この端末のデータ。
 * askPassword はメールでログインしている時にパスワードを聞く（キャンセルなら null）。削除したら true
 */
export async function deleteMyAccount(askPassword: () => Promise<string | null>): Promise<boolean> {
  if (!cloud || !state.user || state.viewingAs) return false;
  if (!navigator.onLine) throw new Error('ネットにつながっている時に削除してください');
  const how = await cloud.reauthNeeded();
  if (how === 'email') {
    const password = await askPassword();
    if (password === null) return false;
    await cloud.reauth(password);
  } else if (how === 'google') {
    await cloud.reauth();
  }
  const uid = state.user.uid;
  track('delete_account');
  // 削除の途中で「設定が無い」と見て初期データを入れ直さないよう、先に同期を止める
  backend?.stop();
  backend = null;
  set({ ready: false });
  try {
    await cloud.deleteUserData(uid);
    clearLocalData();
    await cloud.deleteAccount();
  } catch (e) {
    if (state.user?.uid === uid) use(cloud.backend(uid));
    throw e;
  }
  return true;
}

export async function answerUpload(move: boolean) {
  if (!cloud || !state.user || !backend || state.viewingAs) return;
  set({ askUpload: false });
  if (!move) {
    backend.patchMeta(seedMeta() as unknown as Patch);
    return;
  }
  const local = readLocalData();
  try {
    await cloud.upload(state.user.uid, normalizeMeta(local.meta), local.days);
  } catch (e) {
    set({ error: `データを移せませんでした：${String(e)}` });
  }
}

// ---------- 予定の操作 ----------

/** 予定名から予定名データを探し、無ければ作る。色・カテゴリは予定名ごとに保存 */
export function resolveItem(name: string, categoryId: string | null, color: string): string {
  const trimmed = name.trim() || '名称なし';
  const found = Object.values(state.meta.items).find((i) => i.name === trimmed);
  const id = found?.id ?? uid();
  patchMeta({ items: { [id]: { id, name: trimmed, categoryId, color, lastUsed: Date.now(), hidden: false } } });
  return id;
}

export function touchItem(itemId: string) {
  if (state.meta.items[itemId]) patchMeta({ items: { [itemId]: { lastUsed: Date.now() } } });
}

/** 新しい区間と重なる既存の予定（日付ごと） */
export function overlapsFor(layer: Layer, pieces: Piece[], excludeId?: string): Entry[] {
  return pieces.flatMap((p) => findOverlaps(state.days[p.date], layer, p.start, p.end, excludeId));
}

export interface WriteOptions {
  layer: Layer;
  pieces: Piece[];
  itemId: string;
  memo: string;
  /** 編集中の予定（元の日付と ID） */
  editing?: { date: string; id: string } | null;
}

/** 予定を保存する。重なった部分は削る（確認は画面側で済ませておく） */
export function writeEntries({ layer, pieces, itemId, memo, editing }: WriteOptions) {
  const byDate = new Map<string, Patch>();
  const get = (d: string) => {
    let p = byDate.get(d);
    if (!p) {
      p = {};
      byDate.set(d, p);
    }
    return p;
  };
  if (editing) get(editing.date)[editing.id] = DEL;
  pieces.forEach((piece, i) => {
    const overlaps = findOverlaps(state.days[piece.date], layer, piece.start, piece.end, editing?.id);
    const entries = get(piece.date);
    Object.assign(entries, trimPatch(overlaps, piece.start, piece.end));
    const id = editing && i === 0 && editing.date === piece.date ? editing.id : uid();
    entries[id] = { id, layer, start: piece.start, end: piece.end, itemId, memo } satisfies Entry;
  });
  for (const [date, entries] of byDate) patchDay(date, { entries });
}

export function deleteEntry(date: string, id: string) {
  patchDay(date, { entries: { [id]: DEL } });
}

/** その日のある層をまるごと置き換える */
export function replaceLayer(date: string, layer: Layer, list: Omit<Entry, 'id' | 'layer'>[]) {
  const entries: Patch = {};
  for (const e of dayEntries(state.days[date], layer)) entries[e.id] = DEL;
  for (const e of list) {
    const id = uid();
    entries[id] = { id, layer, start: e.start, end: e.end, itemId: e.itemId, memo: e.memo };
  }
  patchDay(date, { entries });
}

export function saveTemplate(weekdayIndex: number, list: TemplateEntry[]) {
  const key = String(weekdayIndex);
  // 曜日ごと丸ごと置き換え：古い項目は消し、新しい項目を入れる
  const t: Patch = {};
  for (const id of Object.keys(state.meta.templates[key] ?? {})) t[id] = DEL;
  for (const e of list) t[uid()] = { start: e.start, end: e.end, itemId: e.itemId };
  patchMeta({ templates: { [key]: t } });
}

export function clearTemplate(weekdayIndex: number) {
  patchMeta({ templates: { [String(weekdayIndex)]: DEL } });
}

export function templateFor(weekdayIndex: number): TemplateEntry[] {
  return Object.values(state.meta.templates[String(weekdayIndex)] ?? {}).sort((a, b) => a.start - b.start);
}
