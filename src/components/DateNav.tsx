import { useRef } from 'react';
import { dayEntries } from '../lib/logic.ts';
import { WEEKDAYS, addDays, fmtDate, parseKey, todayKey, weekDays, weekStart } from '../lib/time.ts';
import type { DayDoc } from '../lib/types.ts';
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

export function WeekStrip({ date, setDate, days }: { date: string; setDate: (d: string) => void; days: Record<string, DayDoc> }) {
  const today = todayKey();
  return (
    <div className="week-strip">
      {weekDays(weekStart(date)).map((d) => {
        const list = dayEntries(days[d]);
        const hasPlan = list.some((e) => e.layer === 'plan');
        const hasActual = list.some((e) => e.layer === 'actual');
        const wd = parseKey(d).getDay();
        return (
          <button
            key={d}
            className={`wday${d === date ? ' on' : ''}${d === today ? ' today' : ''}${wd === 0 ? ' sun' : wd === 6 ? ' sat' : ''}`}
            onClick={() => setDate(d)}
          >
            <span className="wday-name">{WEEKDAYS[wd]}</span>
            <span className="wday-num">{parseKey(d).getDate()}</span>
            <span className="wday-marks">
              <i className={hasPlan ? 'm-plan' : ''} />
              <i className={hasActual ? 'm-actual' : ''} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
