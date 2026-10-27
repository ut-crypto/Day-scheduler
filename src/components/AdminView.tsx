import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Profile } from '../lib/cloud.ts';
import { admin, viewAs } from '../lib/store.ts';
import type { AppState } from '../lib/store.ts';
import { Icon, askText, choose } from './ui.tsx';

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

function fmtTime(ms: number | null | undefined) {
  if (!ms) return '—';
  const d = new Date(ms);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${pad(d.getMinutes())}`;
}

function fmtDay(s: string | null) {
  if (!s) return '—';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '—' : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function errorText(e: unknown) {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') {
    return 'Firestore のルールがまだ管理者用になっていません。README の「管理者ページ」にあるルールを Firebase に貼り付けて公開してください。';
  }
  return `読み込めませんでした（${code || String(e)}）`;
}

const LOADED_KEY = 'ds.admin.loaded';

function loadedBefore() {
  try {
    return localStorage.getItem(LOADED_KEY) === '1';
  } catch {
    return false;
  }
}

function markLoaded() {
  try {
    localStorage.setItem(LOADED_KEY, '1');
  } catch {
    /* 保存できなくても、毎回サーバーを待つだけ */
  }
}

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminView({ state, onOpenUser }: { state: AppState; onOpenUser: () => void }) {
  const [list, setList] = useState<Profile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [checked, setChecked] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const [slow, setSlow] = useState(false);
  const me = state.user?.uid;

  const sort = (all: Profile[]) => [...all].sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0));

  // 端末の控えをすぐ出し、サーバーの最新が来たら置き換える（その後の変化もそのまま反映）
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 15_000);
    const stop = admin.watch(
      (all, fromServer) => {
        // この端末で一度もサーバーから読んでいない時の控えは、自分の分しか入っていないので使わない
        if (!fromServer && !loadedBefore()) return;
        setList(sort(all));
        if (fromServer) {
          markLoaded();
          setChecked(Date.now());
          setSlow(false);
          window.clearTimeout(timer);
        }
      },
      (e) => setError(errorText(e)),
    );
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, []);

  const load = useCallback(async () => {
    setError(null);
    setRefreshed(false);
    setRefreshing(true);
    const started = Date.now();
    let ok = false;
    try {
      setList(sort(await admin.refresh()));
      markLoaded();
      setChecked(Date.now());
      setSlow(false);
      ok = true;
    } catch (e) {
      setError(errorText(e));
    }
    // すぐ終わっても「読み込み中…」が見えるように少しだけ待ち、終わったら「更新しました」を出す
    await new Promise((r) => setTimeout(r, Math.max(0, 400 - (Date.now() - started))));
    setRefreshing(false);
    if (ok) {
      setRefreshed(true);
      setTimeout(() => setRefreshed(false), 1500);
    }
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!list) return [];
    if (!q) return list;
    return list.filter((p) => [p.email, p.name, p.uid].some((v) => v?.toLowerCase().includes(q)));
  }, [list, query]);

  const now = Date.now();
  const active7 = list?.filter((p) => now - (p.lastSeen ?? 0) < 7 * DAY).length ?? 0;
  const activeToday = list?.filter((p) => new Date(p.lastSeen ?? 0).toDateString() === new Date().toDateString()).length ?? 0;

  const label = (p: Profile) => p.email ?? p.name ?? p.uid;

  const copy = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopied(uid);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* コピーできない環境では UID を長押しで選んでもらう */
    }
  };

  const exportOne = async (p: Profile) => {
    setBusy(p.uid);
    try {
      const data = await admin.exportUser(p.uid);
      const d = new Date();
      download(`day-scheduler_${(p.email ?? p.uid).replace(/[^\w.-]+/g, '_')}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`, data);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (p: Profile) => {
    const key = p.email ?? p.uid;
    const typed = await askText(`「${label(p)}」のデータを全部削除します。確認のため ${p.email ? 'メールアドレス' : 'UID'} を入力してください`);
    if (typed === null) return;
    if (typed !== key) {
      await choose('入力が一致しませんでした', '削除はしていません', [{ label: 'OK', value: true }]);
      return;
    }
    setBusy(p.uid);
    try {
      const n = await admin.deleteUserData(p.uid);
      await choose('削除しました', `${n}日分の記録と設定を削除しました。アカウント自体（ログイン）は残っています。`, [{ label: 'OK', value: true }]);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="admin">
      {state.viewingAs && (
        <div className="card viewing-card">
          <div>
            いま <b>{label(state.viewingAs)}</b> のデータを表示しています。予定・合計・推移などのタブで見たり編集したりできます。
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => viewAs(null)}>
            自分のデータに戻る
          </button>
        </div>
      )}

      <div className="tiles">
        <div className="tile">
          <div className="tile-label">アカウント</div>
          <div className="tile-value">{list?.length ?? '—'}</div>
          <div className="tile-delta">一覧に出ている数</div>
        </div>
        <div className="tile">
          <div className="tile-label">7日以内に使った</div>
          <div className="tile-value">{list ? active7 : '—'}</div>
          <div className="tile-delta">最終利用で判定</div>
        </div>
        <div className="tile">
          <div className="tile-label">今日使った</div>
          <div className="tile-value">{list ? activeToday : '—'}</div>
          <div className="tile-delta">最終利用で判定</div>
        </div>
      </div>

      <div className="admin-tools">
        <input
          id="admin-search"
          className="input"
          placeholder="メールアドレス・名前・UIDで検索"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="btn btn-plain" onClick={load} disabled={refreshing}>
          {refreshing ? '読み込み中…' : refreshed ? '更新しました' : '再読み込み'}
        </button>
      </div>
      <div className="muted small admin-status" role="status">
        {checked ? `最終更新 ${fmtTime(checked)}` : 'サーバーに確認しています…'}
        {list && !checked && '（前に読み込んだ一覧を表示中）'}
      </div>
      {slow && !checked && (
        <p className="muted small">
          サーバーからの返事に時間がかかっています。電波の状態を確認するか、アプリを開き直してから「再読み込み」を押してください。
        </p>
      )}

      {error && <p className="error-text">{error}</p>}
      {!list && !error && <p className="muted center-text">読み込み中…</p>}
      {list && shown.length === 0 && <p className="muted center-text">見つかりません</p>}

      <div className="admin-list">
        {shown.map((p) => {
          const self = p.uid === me;
          const viewing = state.viewingAs?.uid === p.uid || (self && !state.viewingAs);
          return (
            <div key={p.uid} className={`card admin-user${viewing ? ' is-viewing' : ''}`}>
              <div className="admin-user-head">
                <span className="admin-user-name">{label(p)}</span>
                {self && <span className="badge">あなた</span>}
                {viewing && <span className="badge badge-new">表示中</span>}
              </div>
              {p.name && p.email && <div className="muted small">{p.name}</div>}
              <div className="admin-uid">
                <code>{p.uid}</code>
                <button className="mini-btn" onClick={() => copy(p.uid)}>
                  {copied === p.uid ? 'コピーしました' : 'UIDをコピー'}
                </button>
              </div>
              <div className="admin-meta">
                <span>登録 {fmtDay(p.createdAt)}</span>
                <span>最終利用 {fmtTime(p.lastSeen)}</span>
                <span>{p.provider === 'google' ? 'Google' : 'メール'}</span>
                <span>Ver {p.version || '—'}</span>
              </div>
              <div className="admin-actions">
                <button
                  className="btn btn-primary btn-sm"
                  disabled={viewing}
                  onClick={() => {
                    viewAs(self ? null : p);
                    onOpenUser();
                  }}
                >
                  <Icon name="clock" size={16} /> データを見る・編集
                </button>
                <button className="btn btn-plain btn-sm" disabled={busy === p.uid} onClick={() => exportOne(p)}>
                  <Icon name="arrowDown" size={16} /> 書き出す
                </button>
                {!self && (
                  <button className="btn btn-danger btn-sm" disabled={busy === p.uid} onClick={() => remove(p)}>
                    <Icon name="trash" size={16} /> データを削除
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="muted small">
        一覧に出るのは、Ver 1.5.0 以降のアプリでログインしたアカウントです。アカウント自体の削除やログインの停止は、Firebase の Authentication →「ユーザー」から行います。
      </p>
    </div>
  );
}
