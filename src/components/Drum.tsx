import { useLayoutEffect, useRef } from 'react';

const ITEM = 40;

/** iPhone の時刻ピッカーのような、縦にスクロールして選ぶ列 */
export function Drum<T extends number>({
  values,
  value,
  onChange,
  format,
  label,
}: {
  values: T[];
  value: T;
  onChange: (v: T) => void;
  format: (v: T) => string;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const scrolling = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || scrolling.current) return;
    const idx = Math.max(0, values.indexOf(value));
    if (Math.abs(el.scrollTop - idx * ITEM) > 1) el.scrollTop = idx * ITEM;
  }, [value, values]);

  const onScroll = () => {
    scrolling.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      scrolling.current = false;
      const el = ref.current;
      if (!el) return;
      const idx = Math.min(values.length - 1, Math.max(0, Math.round(el.scrollTop / ITEM)));
      if (values[idx] !== value) onChange(values[idx]);
    }, 110);
  };

  return (
    <div className="drum" aria-label={label}>
      <div className="drum-band" />
      <div className="drum-scroll" ref={ref} onScroll={onScroll} tabIndex={0}
        onKeyDown={(e) => {
          const idx = values.indexOf(value);
          if (e.key === 'ArrowDown' && idx < values.length - 1) { e.preventDefault(); onChange(values[idx + 1]); }
          if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); onChange(values[idx - 1]); }
        }}
      >
        <div style={{ height: ITEM }} />
        {values.map((v) => (
          <div
            key={v}
            className={`drum-item${v === value ? ' on' : ''}`}
            style={{ height: ITEM }}
            onClick={() => ref.current?.scrollTo({ top: values.indexOf(v) * ITEM, behavior: 'smooth' })}
          >
            {format(v)}
          </div>
        ))}
        <div style={{ height: ITEM }} />
      </div>
    </div>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const two = (n: number) => String(n).padStart(2, '0');

/** 時・分の 2 列。値は 0:00 からの分（0〜1435） */
export function TimeDrum({ value, onChange, label }: { value: number; onChange: (m: number) => void; label: string }) {
  const h = Math.floor(value / 60) % 24;
  const m = value % 60;
  return (
    <div className="time-drum">
      <Drum label={`${label}（時）`} values={HOURS} value={h} format={two} onChange={(nh) => onChange(nh * 60 + m)} />
      <span className="time-colon">:</span>
      <Drum label={`${label}（分）`} values={MINUTES} value={m} format={two} onChange={(nm) => onChange(h * 60 + nm)} />
    </div>
  );
}
