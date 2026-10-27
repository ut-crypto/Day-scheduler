import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WEEKDAYS, addDays, daysBetween, fmtDate, parseKey, todayKey, weekStart, weekday } from '../lib/time.ts';
import { Icon } from './ui.tsx';

/** ‹ 2026/10/27(火) › と「今日へ」。日付をタップするとカレンダーで選べる */
export function DateNav({ date, setDate, step = 1, label }: { date: string; setDate: (d: string) => void; step?: number; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const today = todayKey();
  const isCurrent = step === 7 ? weekStart(date) === weekStart(today) : date === today;
  return (
    <div className="date-nav">
      <button className="icon-btn" onClick={() => setDate(addDays(date, -step))} aria-label="前へ">
        <Icon name="left" />
      </button>
      <div className="date-label">
        <span>{label ?? fmtDate(date, true)}</span>
        <input
          ref={input}
          type="date"
          aria-label="日付を選ぶ"
          value={date}
          onClick={() => {
            try {
              input.current?.showPicker?.();
            } catch {
              /* 対応していないブラウザではそのまま */
            }
          }}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
      </div>
      <button className="icon-btn" onClick={() => setDate(addDays(date, step))} aria-label="次へ">
        <Icon name="right" />
      </button>
      <button className={`today-btn${isCurrent ? ' hidden' : ''}`} onClick={() => setDate(today)} tabIndex={isCurrent ? -1 : 0}>
        {step === 7 ? '今週へ' : '今日へ'}
      </button>
    </div>
  );
}

const SPAN = 26; // 前後に並べる週の数

/** 日〜土の日付の列。横にスクロールすると前後の週へ移る */
export function WeekStrip({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  const today = todayKey();
  const ws = weekStart(date);
  const [anchor, setAnchor] = useState(ws);
  const first = addDays(anchor, -7 * SPAN);
  const last = addDays(anchor, 7 * SPAN + 6);
  if (date < first || date > last) setAnchor(ws);
  const list = useMemo(() => Array.from({ length: (SPAN * 2 + 1) * 7 }, (_, i) => addDays(first, i)), [first]);
  const week = daysBetween(first, ws) / 7;

  // 選んでいる日の週を表示する（日付を変えた時は、よそを見ていても戻す）
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const left = week * el.clientWidth;
    const dist = Math.abs(el.scrollLeft - left);
    // 近い週へはなめらかに、遠い週へは一気に移動する
    if (dist > 1) el.scrollTo({ left, behavior: placed.current && dist <= el.clientWidth * 2 ? 'smooth' : 'auto' });
    placed.current = true;
  }, [week, first, date]);

  // スクロールして別の週で止まったら、その週の同じ曜日に切り替える（iPhone のカレンダーと同じ）
  const onScroll = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const shown = addDays(first, Math.round(el.scrollLeft / el.clientWidth) * 7);
      if (shown !== ws) setDate(addDays(shown, weekday(date)));
    }, 150);
  };

  return (
    <div className="week-strip" ref={ref} onScroll={onScroll}>
      {list.map((d) => {
        const day = parseKey(d);
        const wd = day.getDay();
        return (
          <button
            key={d}
            className={`wday${d === date ? ' on' : ''}${d === today ? ' today' : ''}${wd === 0 ? ' sun' : wd === 6 ? ' sat' : ''}`}
            onClick={() => setDate(d)}
          >
            <span className="wday-name">{WEEKDAYS[wd]}</span>
            <span className="wday-num">{day.getDate() === 1 ? `${day.getMonth() + 1}/1` : day.getDate()}</span>
          </button>
        );
      })}
    </div>
  );
}
