import { useEffect, useRef, useState } from 'react';
import { answerUpload, clearError, setFocus, track, useStore, viewAs } from './lib/store.ts';
import { todayKey } from './lib/time.ts';
import { AdminView } from './components/AdminView.tsx';
import { DateNav } from './components/DateNav.tsx';
import { DayView } from './components/DayView.tsx';
import { DiaryView } from './components/DiaryView.tsx';
import { GoalsView } from './components/GoalsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import type { Theme } from './components/SettingsView.tsx';
import { TodoView } from './components/TodoView.tsx';
import { TotalsView } from './components/TotalsView.tsx';
import { TrendsView } from './components/TrendsView.tsx';
import { DialogHost, Icon } from './components/ui.tsx';
import { newerVersion, updateNow } from './lib/update.ts';

type Tab = 'day' | 'totals' | 'trends' | 'goals' | 'diary' | 'todo' | 'admin';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'day', label: '予定', icon: 'clock' },
  { id: 'totals', label: '合計', icon: 'pie' },
  { id: 'trends', label: '推移', icon: 'chart' },
  { id: 'goals', label: '目標', icon: 'target' },
  { id: 'diary', label: '日記', icon: 'book' },
  { id: 'todo', label: 'ToDo', icon: 'check' },
];

/** 管理者のアカウントの時だけ、いちばん右に出すタブ */
const ADMIN_TAB = { id: 'admin' as Tab, label: '管理', icon: 'shield' };

function readPref<T extends string>(key: string, fallback: T, allowed: readonly string[]): T {
  try {
    const v = localStorage.getItem(key);
    return v && allowed.includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 保存できなくても動作は続ける */
  }
}

function useWide() {
  const q = '(min-width: 960px)';
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

export function App() {
  const state = useStore();
  const [date, setDate] = useState(todayKey());
  const [tab, setTab] = useState<Tab>(() => readPref('ds.tab', 'day', [...TABS, ADMIN_TAB].map((t) => t.id)));
  const [theme, setTheme] = useState<Theme>(() => readPref('ds.theme', 'auto', ['auto', 'light', 'dark']));
  const [settings, setSettings] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [bannerOff, setBannerOff] = useState(() => readPref<'on' | 'off'>('ds.banner', 'on', ['on', 'off']) === 'off');
  const [newVersion, setNewVersion] = useState<string | null>(null);
  const wide = useWide();

  useEffect(() => setFocus(date), [date]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 20_000);
    const check = () => newerVersion().then(setNewVersion);
    check();
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(new Date());
      check();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = theme;
    writePref('ds.theme', theme);
  }, [theme]);

  // タブの切り替えを「ページ」として記録（最初の表示はアナリティクスが自動で記録する）
  const firstTab = useRef(true);
  useEffect(() => {
    writePref('ds.tab', tab);
    if (firstTab.current) {
      firstTab.current = false;
      return;
    }
    const label = [...TABS, ADMIN_TAB].find((t) => t.id === tab)?.label ?? tab;
    track('page_view', { page_title: label, page_location: `${location.origin}/#${tab}` });
  }, [tab]);

  const { meta, days } = state;
  const props = { date, setDate, meta, days };
  const tabs = state.isAdmin ? [...TABS, ADMIN_TAB] : TABS;
  // 管理者でない時は、前回「管理」を開いていても予定のタブにする
  const current: Tab = tab === 'admin' && !state.isAdmin ? 'day' : tab;
  const showBanner = state.syncConfigured && !state.user && !bannerOff && state.ready;

  let body;
  if (current === 'admin') body = <AdminView state={state} onOpenUser={() => setTab('day')} />;
  else if (!state.ready) body = <div className="loading">読み込み中…</div>;
  else if (current === 'day')
    body = wide ? (
      <div className="two-col">
        <DayView {...props} now={now} />
        <aside className="side-panel">
          <TotalsView {...props} embedded />
        </aside>
      </div>
    ) : (
      <DayView {...props} now={now} />
    );
  else if (current === 'totals') body = <TotalsView {...props} />;
  else if (current === 'trends') body = <TrendsView {...props} />;
  else if (current === 'goals') body = <GoalsView {...props} />;
  else if (current === 'diary') body = <DiaryView date={date} setDate={setDate} days={days} />;
  else body = <TodoView meta={meta} />;

  return (
    <div className={`app${wide ? ' wide' : ''}`}>
      <header className="topbar">
        <button className="icon-btn" onClick={() => setSettings(true)} aria-label="設定">
          <Icon name="gear" />
        </button>
        {current === 'day' ? (
          <div className="topbar-date">
            <DateNav date={date} setDate={setDate} />
          </div>
        ) : (
          <>
            <div className="topbar-title">{tabs.find((t) => t.id === current)?.label}</div>
            <div className={`sync-pill ${state.mode}`}>{state.mode === 'cloud' ? '同期中' : 'この端末のみ'}</div>
          </>
        )}
      </header>

      {state.viewingAs && (
        <div className="banner banner-admin">
          <span>
            管理者として <b>{state.viewingAs.email ?? state.viewingAs.name ?? state.viewingAs.uid}</b> のデータを表示中（編集も反映されます）
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => viewAs(null)}>
            自分に戻る
          </button>
        </div>
      )}

      {newVersion !== null && (
        <div className="banner">
          <span>新しいバージョン{newVersion && `（Ver ${newVersion}）`}があります</span>
          <button className="btn btn-primary btn-sm" onClick={updateNow}>
            更新
          </button>
        </div>
      )}

      {showBanner && (
        <div className="banner">
          <span>ログインすると iPhone と PC で同期できます</span>
          <button className="btn btn-primary btn-sm" onClick={() => setSettings(true)}>
            ログイン
          </button>
          <button
            className="icon-btn"
            aria-label="閉じる"
            onClick={() => {
              setBannerOff(true);
              writePref('ds.banner', 'off');
            }}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      <main className="content">{body}</main>

      <nav className="tabbar" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <button key={t.id} className={current === t.id ? 'on' : ''} onClick={() => setTab(t.id)} aria-current={current === t.id}>
            <Icon name={t.icon} size={23} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      {settings && <SettingsView state={state} theme={theme} setTheme={setTheme} onClose={() => setSettings(false)} />}

      {state.askUpload && (
        <div className="dialog-backdrop">
          <div className="dialog">
            <div className="dialog-title">この端末のデータをアカウントに移しますか？</div>
            <div className="dialog-msg">ログイン前にこの端末で入力した予定や設定を、アカウントに移して同期します。</div>
            <div className="dialog-buttons">
              <button className="btn btn-block btn-primary" onClick={() => answerUpload(true)}>
                移す
              </button>
              <button className="btn btn-block btn-plain" onClick={() => answerUpload(false)}>
                移さない（新しく始める）
              </button>
            </div>
          </div>
        </div>
      )}

      {state.error && (
        <div className="toast" role="alert">
          <span>{state.error}</span>
          <button className="icon-btn" onClick={clearError} aria-label="閉じる">
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      <DialogHost />
    </div>
  );
}
