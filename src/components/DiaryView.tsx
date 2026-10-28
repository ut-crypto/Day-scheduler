import { useEffect, useRef, useState } from 'react';
import { getState, patchDay, track, useStore } from '../lib/store.ts';
import { fmtDate } from '../lib/time.ts';
import type { DayDoc } from '../lib/types.ts';
import { DateNav } from './DateNav.tsx';

const written = new Set<string>();

export function DiaryView({ date, setDate, days }: { date: string; setDate: (d: string) => void; days: Record<string, DayDoc> }) {
  const [text, setText] = useState(days[date]?.diary ?? '');
  const [saved, setSaved] = useState(true);
  const viewing = useStore().viewingAs !== null;
  const pending = useRef<{ date: string; text: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = () => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (p && (getState().days[p.date]?.diary ?? '') !== p.text) {
      patchDay(p.date, { diary: p.text });
      // 打つたびではなく、その日の日記を書いた時に 1 回だけ記録する
      if (!written.has(p.date)) {
        written.add(p.date);
        track('write_diary');
      }
    }
    setSaved(true);
  };

  // 日付が変わったら書きかけを保存してから読み込み直す
  useEffect(() => {
    flush();
    setText(getState().days[date]?.diary ?? '');
  }, [date]);

  // 他の端末で書かれた内容は、入力中でなければ反映する
  const remote = days[date]?.diary ?? '';
  useEffect(() => {
    if (!pending.current) setText(remote);
  }, [remote]);

  useEffect(() => () => flush(), []);

  const onChange = (v: string) => {
    setText(v);
    setSaved(false);
    pending.current = { date, text: v };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 700);
  };

  const recent = Object.values(days)
    .filter((d) => d.diary?.trim() && d.date !== date)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 30);

  return (
    <div className="diary">
      <DateNav date={date} setDate={setDate} />
      <div className="card">
        <textarea
          className="input diary-input"
          placeholder="今日はどんな一日でしたか？"
          value={text}
          readOnly={viewing}
          onChange={(e) => onChange(e.target.value)}
          onBlur={flush}
        />
        <div className="save-state muted">{saved ? '保存済み' : '入力中…'}</div>
      </div>
      {recent.length > 0 && (
        <>
          <div className="section-title">最近の日記</div>
          <div className="diary-list">
            {recent.map((d) => (
              <button key={d.date} className="card diary-item" onClick={() => setDate(d.date)}>
                <div className="diary-date">{fmtDate(d.date, true)}</div>
                <div className="diary-text">{d.diary}</div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
