import { useEffect, useState } from 'react';
import { PALETTE } from '../lib/defaults.ts';
import { DEL, uid } from '../lib/patch.ts';
import type { Patch } from '../lib/patch.ts';
import { auth, deleteMyAccount, patchMeta } from '../lib/store.ts';
import type { AppState } from '../lib/store.ts';
import type { Category, Item, Meta } from '../lib/types.ts';
import { APP_VERSION, newerVersion, updateNow } from '../lib/update.ts';
import { sortedCategories } from './EntryForm.tsx';
import { Icon, Segmented, Sheet, askText, choose, confirmBox } from './ui.tsx';

export type Theme = 'auto' | 'light' | 'dark';

export function SettingsView({
  state,
  theme,
  setTheme,
  onClose,
}: {
  state: AppState;
  theme: Theme;
  setTheme: (t: Theme) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="設定" onClose={onClose} full>
      <div className="form settings">
        <section>
          <div className="section-title">アカウント・同期</div>
          <Account state={state} />
        </section>
        <section>
          <div className="section-title">表示</div>
          <Segmented
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'auto', label: '端末に合わせる' },
              { value: 'light', label: 'ライト' },
              { value: 'dark', label: 'ダーク' },
            ]}
          />
        </section>
        <section>
          <div className="section-title">カテゴリ</div>
          <Categories meta={state.meta} />
        </section>
        <section>
          <div className="section-title">予定名（履歴）</div>
          <Items meta={state.meta} />
        </section>
        <section>
          <div className="section-title">アプリの更新</div>
          <AppUpdate />
        </section>
        <section className="muted about">
          円スケジュール ・ {state.mode === 'cloud' ? 'アカウントに保存して同期しています' : 'この端末のブラウザ内に保存しています'}
        </section>
      </div>
    </Sheet>
  );
}

function AppUpdate() {
  const [status, setStatus] = useState<'checking' | 'latest' | 'new'>('checking');
  const [latest, setLatest] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    newerVersion().then((v) => {
      setStatus(v === null ? 'latest' : 'new');
      setLatest(v ?? '');
    });
  }, []);
  return (
    <div className="card">
      <p>
        <b>Ver {APP_VERSION}</b>
        <span className={`badge${status === 'new' ? ' badge-new' : ''}`}>
          {status === 'checking' ? '確認中…' : status === 'new' ? `新しい版${latest && `（Ver ${latest}）`}があります` : '最新版です'}
        </span>
      </p>
      <button
        className="btn btn-primary btn-block"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          updateNow();
        }}
      >
        {busy ? '更新しています…' : '最新版に更新'}
      </button>
      <p className="muted small">
        アプリを読み込み直して最新版にします。予定などのデータは消えません（ログインしていない場合も、この端末の中に残ります）。
      </p>
    </div>
  );
}

function Account({ state }: { state: AppState }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!state.syncConfigured) {
    return (
      <div className="card">
        <p>同期はまだ設定されていません。いまはデータがこの端末のブラウザ内にだけ保存されています。</p>
        <p className="muted">Firebaseの設定を入れると、Googleアカウントなどでログインして iPhone と PC で同期できます（README の「同期の設定」を参照）。</p>
      </div>
    );
  }

  const run = async (f: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await f();
      if (ok) setMsg({ text: ok });
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  // 新規登録：メールアドレスをもう一度入れてもらって打ち間違いを防ぐ
  // （パスワードを忘れた時の再設定メールは、ここで登録したアドレスにしか届かないため）
  const register = async () => {
    const addr = email.trim();
    if (!addr || !password) {
      setMsg({ text: 'メールアドレスとパスワードを入力してください', error: true });
      return;
    }
    const confirm = await askText('確認のため、もう一度メールアドレスを入力してください', '');
    if (confirm === null) return;
    if (confirm.trim() !== addr) {
      await choose(
        'メールアドレスが一致しませんでした',
        'パスワードを忘れた時の再設定メールは、ここで登録したアドレスに届きます。ふだん見るアドレスを、間違いなく入力してください。',
        [{ label: 'OK', value: true }],
      );
      return;
    }
    await run(() => auth.email(addr, password, true));
  };

  const removeAccount = async () => {
    const ok = await confirmBox(
      'アカウントを削除しますか？',
      'このアカウントの予定・日記・ToDo・目標・設定をすべて削除し、このアカウントではログインできなくなります。この端末に残っているデータも消えます。元には戻せません。',
      '削除に進む',
      true,
    );
    if (!ok) return;
    const typed = await askText('確認のため「削除」と入力してください');
    if (typed === null) return;
    if (typed !== '削除') {
      await choose('入力が一致しませんでした', '削除はしていません', [{ label: 'OK', value: true }]);
      return;
    }
    let done = false;
    await run(async () => {
      done = await deleteMyAccount(() => askText('本人確認のため、パスワードを入力してください', '', 'password'));
    });
    if (done) await choose('アカウントを削除しました', 'ご利用ありがとうございました。', [{ label: 'OK', value: true }]);
  };

  if (state.user) {
    return (
      <div className="card">
        <p>
          ログイン中：<b>{state.user.email ?? state.user.name ?? 'アカウント'}</b>
        </p>
        <p className="muted">このアカウントでログインした端末どうしで、自動的に同期されます。オフラインの間の変更も、つながった時に送られます。</p>
        <button
          className="btn btn-plain btn-block"
          onClick={async () => {
            if (await confirmBox('ログアウトしますか？', 'アカウントのデータは消えません。もう一度ログインすれば元どおり表示されます。', 'ログアウト')) {
              await auth.signOut();
            }
          }}
        >
          ログアウト
        </button>
        {!state.viewingAs && (
          <button className="link-btn danger-text delete-account" disabled={busy} onClick={removeAccount}>
            {busy ? '削除しています…' : 'アカウントを削除'}
          </button>
        )}
        {msg && <p className={msg.error ? 'error-text' : 'muted'}>{msg.text}</p>}
      </div>
    );
  }

  return (
    <div className="card">
      <p className="muted">ログインすると、iPhone と PC で同じデータを使えます。</p>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={() => run(auth.google)}>
        Googleでログイン
      </button>
      <div className="divider">またはメールアドレスで</div>
      <input className="input" type="email" autoComplete="email" placeholder="メールアドレス" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input
        className="input"
        type="password"
        autoComplete="current-password"
        placeholder="パスワード（6文字以上）"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <div className="btn-row">
        <button className="btn btn-primary" disabled={busy} onClick={() => run(() => auth.email(email.trim(), password, false))}>
          ログイン
        </button>
        <button className="btn btn-plain" disabled={busy} onClick={register}>
          新規登録
        </button>
      </div>
      <button
        className="link-btn"
        disabled={busy}
        onClick={() => run(() => auth.reset(email.trim()), '入力したメールアドレスに、パスワード再設定のメールを送りました（届かない時は迷惑メールもご確認ください）')}
      >
        パスワードを忘れた（再設定メールを送る）
      </button>
      {msg && <p className={msg.error ? 'error-text' : 'muted'}>{msg.text}</p>}
      <p className="muted small">
        パスワードを忘れても、上の「パスワードを忘れた」から登録したメールアドレスに再設定メールを送れます。
        覚えるパスワードがいらない「Googleでログイン」もおすすめです。
      </p>
      <p className="muted small">
        iPhoneのホーム画面から開いたアプリでGoogleログインがうまくいかない時は、メールアドレスでログインしてください（同じメールアドレスならPCとも同期されます）。
      </p>
    </div>
  );
}

function ColorPick({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <div className="palette palette-sm">
      {PALETTE.map((c) => (
        <button key={c} className={`swatch${c === value ? ' on' : ''}`} style={{ background: c }} onClick={() => onPick(c)} aria-label={`色 ${c}`} />
      ))}
    </div>
  );
}

function Categories({ meta }: { meta: Meta }) {
  const cats = sortedCategories(meta);
  const [colorFor, setColorFor] = useState<string | null>(null);

  const add = async () => {
    const name = await askText('新しいカテゴリの名前');
    if (!name) return;
    const id = uid();
    patchMeta({ categories: { [id]: { id, name, color: PALETTE[(cats.length * 4) % PALETTE.length], order: cats.length } } });
  };

  const move = (i: number, d: -1 | 1) => {
    const a = cats[i];
    const b = cats[i + d];
    if (!a || !b) return;
    patchMeta({ categories: { [a.id]: { order: b.order }, [b.id]: { order: a.order } } });
  };

  const remove = async (c: Category) => {
    const used = Object.values(meta.items).filter((i) => i.categoryId === c.id);
    const goals = Object.values(meta.goals).filter((g) => g.targetType === 'category' && g.targetId === c.id);
    const ok = await confirmBox(
      `「${c.name}」を削除しますか？`,
      `このカテゴリの予定名（${used.length}件）は「未分類」になります。${goals.length ? `このカテゴリの目標（${goals.length}件）も削除されます。` : ''}記録そのものは消えません。`,
      '削除',
      true,
    );
    if (!ok) return;
    const items: Patch = {};
    for (const i of used) items[i.id] = { categoryId: null };
    const g: Patch = {};
    for (const x of goals) g[x.id] = DEL;
    patchMeta({ categories: { [c.id]: DEL }, items, goals: g });
  };

  return (
    <div className="card manage-list">
      {cats.map((c, i) => (
        <div key={c.id}>
          <div className="manage-row">
            <button className="swatch" style={{ background: c.color }} onClick={() => setColorFor(colorFor === c.id ? null : c.id)} aria-label="色を変える" />
            <input
              className="input"
              defaultValue={c.name}
              key={c.name}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== c.name) patchMeta({ categories: { [c.id]: { name: v } } });
              }}
            />
            <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="上へ">
              <Icon name="up" size={18} />
            </button>
            <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === cats.length - 1} aria-label="下へ">
              <Icon name="down" size={18} />
            </button>
            <button className="icon-btn danger-text" onClick={() => remove(c)} aria-label="削除">
              <Icon name="trash" size={18} />
            </button>
          </div>
          {colorFor === c.id && (
            <ColorPick
              value={c.color}
              onPick={(color) => {
                patchMeta({ categories: { [c.id]: { color } } });
                setColorFor(null);
              }}
            />
          )}
        </div>
      ))}
      <button className="btn btn-plain btn-block" onClick={add}>
        <Icon name="plus" size={18} /> カテゴリを追加
      </button>
    </div>
  );
}

function Items({ meta }: { meta: Meta }) {
  const cats = sortedCategories(meta);
  const [colorFor, setColorFor] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const all = Object.values(meta.items).sort((a, b) => b.lastUsed - a.lastUsed);
  const visible = all.filter((i) => !i.hidden);
  const hidden = all.filter((i) => i.hidden);

  const rename = async (i: Item, v: string) => {
    const name = v.trim();
    if (!name || name === i.name) return;
    if (all.some((x) => x.id !== i.id && x.name === name)) {
      await choose('同じ名前の予定名があります', '別の名前にしてください', [{ label: 'OK', value: true }]);
      return;
    }
    patchMeta({ items: { [i.id]: { name } } });
  };

  const row = (i: Item) => (
    <div key={i.id}>
      <div className="manage-row">
        <button className="swatch" style={{ background: i.color }} onClick={() => setColorFor(colorFor === i.id ? null : i.id)} aria-label="色を変える" />
        <input className="input" defaultValue={i.name} key={i.name} onBlur={(e) => rename(i, e.target.value)} />
        <select
          className="input cat-select"
          value={i.categoryId ?? ''}
          onChange={(e) => patchMeta({ items: { [i.id]: { categoryId: e.target.value || null } } })}
          aria-label="カテゴリ"
        >
          <option value="">未分類</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          className="btn btn-plain btn-sm"
          onClick={() => patchMeta({ items: { [i.id]: { hidden: !i.hidden } } })}
          title={i.hidden ? '履歴に戻す' : '履歴から外す（過去の記録は残ります）'}
        >
          {i.hidden ? '戻す' : '外す'}
        </button>
      </div>
      {colorFor === i.id && (
        <ColorPick
          value={i.color}
          onPick={(color) => {
            patchMeta({ items: { [i.id]: { color } } });
            setColorFor(null);
          }}
        />
      )}
    </div>
  );

  return (
    <div className="card manage-list">
      <p className="muted small">色・カテゴリは予定名ごとに保存され、過去の記録にも反映されます。「外す」と下の履歴チップに出なくなります（記録は残ります）。</p>
      {visible.map(row)}
      {hidden.length > 0 && (
        <>
          <button className="section-toggle" onClick={() => setShowHidden((v) => !v)}>
            <Icon name={showHidden ? 'up' : 'down'} size={16} /> 履歴から外したもの（{hidden.length}）
          </button>
          {showHidden && hidden.map(row)}
        </>
      )}
    </div>
  );
}
