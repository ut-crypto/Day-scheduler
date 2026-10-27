import { useState } from 'react';
import { aggregate } from '../lib/logic.ts';
import type { Bucket } from '../lib/logic.ts';
import { DAY_MIN, addDays, fmtDate, fmtDiff, fmtDur, weekDays, weekStart } from '../lib/time.ts';
import type { DayDoc, Meta } from '../lib/types.ts';
import { UNCATEGORIZED } from '../lib/types.ts';
import { DateNav } from './DateNav.tsx';
import { sortedCategories } from './EntryForm.tsx';
import { ColorDot, Icon, Segmented } from './ui.tsx';

export function weekLabel(date: string) {
  const ws = weekStart(date);
  return `${fmtDate(ws)}〜${fmtDate(addDays(ws, 6))}`;
}

export function TotalsView({
  date,
  setDate,
  meta,
  days,
  embedded,
}: {
  date: string;
  setDate: (d: string) => void;
  meta: Meta;
  days: Record<string, DayDoc>;
  embedded?: boolean;
}) {
  const [mode, setMode] = useState<'week' | 'day'>('week');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const week = mode === 'week';
  const dates = week ? weekDays(weekStart(date)) : [date];
  const prevDates = week ? weekDays(addDays(weekStart(date), -7)) : [addDays(date, -1)];
  const t = aggregate(days, dates, meta);
  const prev = aggregate(days, prevDates, meta);
  const span = dates.length * DAY_MIN;

  const cats = [
    ...sortedCategories(meta).map((c) => ({ id: c.id, name: c.name, color: c.color })),
    { id: UNCATEGORIZED, name: '未分類', color: '#9aa0a6' },
  ].filter((c) => t.categories.has(c.id));
  const max = Math.max(1, ...cats.map((c) => Math.max(t.categories.get(c.id)!.plan, t.categories.get(c.id)!.actual)));

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const sub = (b: Bucket, p: Bucket | undefined) =>
    week
      ? `1日平均 ${fmtDur(b.actual / 7)} · 前週比 ${fmtDiff(b.actual - (p?.actual ?? 0))}`
      : `前日比 ${fmtDiff(b.actual - (p?.actual ?? 0))}`;

  return (
    <div className={`totals${embedded ? ' embedded' : ''}`}>
      {embedded ? (
        <div className="panel-title">今週の合計（日〜土）</div>
      ) : (
        <>
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'week', label: '週（日〜土）' },
              { value: 'day', label: '日' },
            ]}
          />
          <DateNav date={date} setDate={setDate} step={week ? 7 : 1} label={week ? weekLabel(date) : undefined} />
        </>
      )}

      <div className="tiles">
        <div className="tile">
          <div className="tile-label">
            <i className="key key-actual" />
            実際
          </div>
          <div className="tile-value">{fmtDur(t.actual)}</div>
          <div className="tile-delta">{week ? '前週' : '前日'}比 {fmtDiff(t.actual - prev.actual)}</div>
        </div>
        <div className="tile">
          <div className="tile-label">
            <i className="key key-plan" />
            予定
          </div>
          <div className="tile-value">{fmtDur(t.plan)}</div>
          <div className="tile-delta">{week ? '前週' : '前日'}比 {fmtDiff(t.plan - prev.plan)}</div>
        </div>
        <div className="tile">
          <div className="tile-label">実際の未記入</div>
          <div className="tile-value">{fmtDur(Math.max(0, span - t.actual))}</div>
          <div className="tile-delta">全{fmtDur(span)}中</div>
        </div>
      </div>

      {cats.length === 0 ? (
        <p className="muted center-text">この{week ? '週' : '日'}はまだ記録がありません</p>
      ) : (
        <>
          <div className="bar-legend">
            <span>
              <i className="legend-bar legend-plan" />
              上：予定
            </span>
            <span>
              <i className="legend-bar" />
              下：実際
            </span>
            <span className="muted">（太字は実際）</span>
          </div>
          <div className="total-list">
            {cats.map((c) => {
              const b = t.categories.get(c.id)!;
              const isOpen = open.has(c.id);
              const items = [...b.items.entries()]
                .map(([id, v]) => ({ id, v, item: meta.items[id] }))
                .sort((x, y) => y.v.actual + y.v.plan - (x.v.actual + x.v.plan));
              return (
                <div key={c.id} className="total-block">
                  <button className="total-row" onClick={() => toggle(c.id)} aria-expanded={isOpen}>
                    <div className="tr-head">
                      <ColorDot color={c.color} />
                      <span className="tr-name">{c.name}</span>
                      <span className="tr-vals">
                        <b>{fmtDur(b.actual)}</b>
                        <small>予定 {fmtDur(b.plan)}</small>
                      </span>
                      <Icon name={isOpen ? 'up' : 'down'} size={16} />
                    </div>
                    <Bars plan={b.plan} actual={b.actual} max={max} color={c.color} />
                    <div className="tr-sub">{sub(b, prev.categories.get(c.id))}</div>
                  </button>
                  {isOpen && (
                    <div className="item-rows">
                      {items.map(({ id, v, item }) => (
                        <div key={id} className="item-row">
                          <div className="tr-head">
                            <ColorDot color={item?.color ?? '#999'} size={10} />
                            <span className="tr-name">{item?.name ?? '（削除済み）'}</span>
                            <span className="tr-vals">
                              <b>{fmtDur(v.actual)}</b>
                              <small>予定 {fmtDur(v.plan)}</small>
                            </span>
                          </div>
                          <Bars plan={v.plan} actual={v.actual} max={max} color={item?.color ?? '#999'} thin />
                          <div className="tr-sub">{sub(v, prev.items.get(id))}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Bars({ plan, actual, max, color, thin }: { plan: number; actual: number; max: number; color: string; thin?: boolean }) {
  return (
    <div className={`tr-bars${thin ? ' thin' : ''}`} aria-hidden="true">
      <div className="bar-track">
        <div className="bar bar-plan" style={{ width: `${(plan / max) * 100}%`, background: color }} />
      </div>
      <div className="bar-track">
        <div className="bar" style={{ width: `${(actual / max) * 100}%`, background: color }} />
      </div>
    </div>
  );
}
