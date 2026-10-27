import { useMemo, useState } from 'react';
import { aggregate, goalValue } from '../lib/logic.ts';
import { addDays, fmtDate, fmtDur, fmtShort, weekDays, weekStart } from '../lib/time.ts';
import type { DayDoc, Meta } from '../lib/types.ts';
import { DateNav } from './DateNav.tsx';
import { sortedCategories, sortedItems } from './EntryForm.tsx';

const WEEKS = 8;
const W = 360;
const H = 230;
const M = { l: 34, r: 10, t: 22, b: 26 };

type Target = 'all' | `c:${string}` | `i:${string}`;

function niceStep(maxH: number) {
  for (const s of [1, 2, 5, 10, 20, 25, 50]) if (maxH / s <= 5) return s;
  return 100;
}

function topRounded(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x} ${y + h}V${y + rr}Q${x} ${y} ${x + rr} ${y}H${x + w - rr}Q${x + w} ${y} ${x + w} ${y + rr}V${y + h}Z`;
}

export function TrendsView({ date, setDate, meta, days }: { date: string; setDate: (d: string) => void; meta: Meta; days: Record<string, DayDoc> }) {
  const cats = sortedCategories(meta);
  const items = sortedItems(meta);
  const [target, setTarget] = useState<Target>(cats[0] ? `c:${cats[0].id}` : 'all');
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const weeks = useMemo(() => {
    const end = weekStart(date);
    return Array.from({ length: WEEKS }, (_, i) => addDays(end, -7 * (WEEKS - 1 - i)));
  }, [date]);

  const data = weeks.map((ws) => {
    const t = aggregate(days, weekDays(ws), meta);
    if (target === 'all') return { ws, plan: t.plan, actual: t.actual };
    const v = goalValue(t, target.startsWith('c:') ? 'category' : 'item', target.slice(2));
    return { ws, ...v };
  });

  const goal =
    target === 'all'
      ? null
      : Object.values(meta.goals).find((g) => g.targetId === target.slice(2) && g.targetType === (target.startsWith('c:') ? 'category' : 'item'));

  const maxMin = Math.max(60, ...data.map((d) => Math.max(d.plan, d.actual)), goal?.minutes ?? 0);
  const step = niceStep(maxMin / 60);
  const top = Math.ceil(maxMin / 60 / step) * step * 60;
  const pw = W - M.l - M.r;
  const ph = H - M.t - M.b;
  const y = (v: number) => M.t + ph - (v / top) * ph;
  const band = pw / WEEKS;
  const bw = Math.min(14, (band - 10) / 2);
  const ticks = Array.from({ length: top / 60 / step + 1 }, (_, i) => i * step * 60);
  const last = data[data.length - 1];
  const targetName =
    target === 'all'
      ? 'すべての合計'
      : target.startsWith('c:')
        ? `${meta.categories[target.slice(2)]?.name ?? ''}（カテゴリ）`
        : meta.items[target.slice(2)]?.name ?? '';

  return (
    <div className="trends">
      <select className="input" value={target} onChange={(e) => setTarget(e.target.value as Target)} aria-label="表示する項目">
        <option value="all">すべての合計</option>
        <optgroup label="カテゴリ">
          {cats.map((c) => (
            <option key={c.id} value={`c:${c.id}`}>
              {c.name}
            </option>
          ))}
        </optgroup>
        <optgroup label="予定名">
          {items.map((i) => (
            <option key={i.id} value={`i:${i.id}`}>
              {i.name}
            </option>
          ))}
        </optgroup>
      </select>
      <DateNav date={date} setDate={setDate} step={7} label={`${fmtShort(weeks[0])}〜${fmtShort(addDays(weeks[WEEKS - 1], 6))}`} />

      <div className="card chart-card">
        <div className="chart-head">
          <div>
            <div className="card-title">{targetName}の週合計（直近{WEEKS}週）</div>
            <div className="legend">
              <span>
                <i className="key key-plan" />
                予定
              </span>
              <span>
                <i className="key key-actual" />
                実際
              </span>
              {goal && (
                <span>
                  <i className="key key-goal" />
                  目標 {fmtDur(goal.minutes)}
                  {goal.mode === 'min' ? '以上' : '以下'}
                </span>
              )}
            </div>
          </div>
          <button className="btn btn-plain btn-sm" onClick={() => setTable((v) => !v)}>
            {table ? 'グラフで見る' : '表で見る'}
          </button>
        </div>

        {table ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>週</th>
                <th>予定</th>
                <th>実際</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.ws}>
                  <td>{fmtDate(d.ws)}〜</td>
                  <td>{fmtDur(d.plan)}</td>
                  <td>{fmtDur(d.actual)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="chart-box" onPointerLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${targetName}の週ごとの予定と実際`}>
              {ticks.map((v) => (
                <g key={v}>
                  <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'grid'} />
                  <text x={M.l - 6} y={y(v) + 4} textAnchor="end" className="tick-label">
                    {v / 60}h
                  </text>
                </g>
              ))}
              {data.map((d, i) => {
                const cx = M.l + band * i + band / 2;
                return (
                  <g key={d.ws}>
                    {hover === i && <rect x={cx - band / 2} y={M.t} width={band} height={ph} className="hover-band" />}
                    <path d={topRounded(cx - bw - 1, y(d.plan), bw, y(0) - y(d.plan), 4)} className="col-plan" />
                    <path d={topRounded(cx + 1, y(d.actual), bw, y(0) - y(d.actual), 4)} className="col-actual" />
                    <text x={cx} y={H - 8} textAnchor="middle" className="tick-label">
                      {fmtShort(d.ws)}
                    </text>
                    <rect
                      x={cx - band / 2}
                      y={M.t}
                      width={band}
                      height={ph + M.b}
                      fill="transparent"
                      tabIndex={0}
                      onPointerEnter={() => setHover(i)}
                      onPointerDown={() => setHover(i)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                    />
                  </g>
                );
              })}
              {goal && (
                <g pointerEvents="none">
                  <line x1={M.l} x2={W - M.r} y1={y(goal.minutes)} y2={y(goal.minutes)} className="goal-line" />
                  <text x={W - M.r} y={y(goal.minutes) - 5} textAnchor="end" className="goal-label">
                    目標 {fmtDur(goal.minutes)}
                  </text>
                </g>
              )}
              {last.actual > 0 && hover === null && (
                <text
                  x={M.l + band * (WEEKS - 1) + band / 2 + 1 + bw / 2}
                  y={y(last.actual) - 6}
                  textAnchor="middle"
                  className="value-label"
                >
                  {fmtDur(last.actual)}
                </text>
              )}
            </svg>
            {hover !== null && (
              <div
                className="tooltip"
                style={{
                  left: `${((M.l + band * hover + band / 2) / W) * 100}%`,
                  transform: `translateX(${hover <= 1 ? -15 : hover >= WEEKS - 2 ? -85 : -50}%)`,
                }}
                role="status"
              >
                <div className="tt-title">
                  {fmtDate(data[hover].ws)}〜{fmtDate(addDays(data[hover].ws, 6))}
                </div>
                <div className="tt-row">
                  <i className="tt-key key-actual" />
                  <b>{fmtDur(data[hover].actual)}</b> 実際
                </div>
                <div className="tt-row">
                  <i className="tt-key key-plan" />
                  <b>{fmtDur(data[hover].plan)}</b> 予定
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
