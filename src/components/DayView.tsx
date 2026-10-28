import { useEffect, useMemo, useRef, useState } from 'react';
import { dayEntries, splitRange } from '../lib/logic.ts';
import { deleteEntry, overlapsFor, track, writeEntries } from '../lib/store.ts';
import { addDays, DAY_MIN, WEEKDAYS, fmtClock, fmtDur, fmtShort, nowMinutes, todayKey, weekday } from '../lib/time.ts';
import type { DayDoc, Entry, Layer, Meta } from '../lib/types.ts';
import { Clock, inkOn } from './Clock.tsx';
import { WeekStrip } from './DateNav.tsx';
import { CopySheet, TemplateSheet } from './DayTools.tsx';
import { EntryForm, sortedItems } from './EntryForm.tsx';
import type { Draft } from './EntryForm.tsx';
import { Icon, Segmented, confirmBox } from './ui.tsx';

export function DayView({
  date,
  setDate,
  meta,
  days,
  now,
}: {
  date: string;
  setDate: (d: string) => void;
  meta: Meta;
  days: Record<string, DayDoc>;
  now: Date;
}) {
  const [layer, setLayer] = useState<Layer>('plan');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [tool, setTool] = useState<'template' | 'copy' | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const day = days[date];
  useEffect(() => setSelected(null), [date]);
  const plan = useMemo(() => dayEntries(day, 'plan'), [day]);
  const actual = useMemo(() => dayEntries(day, 'actual'), [day]);
  const items = useMemo(() => sortedItems(meta), [meta]);
  const isToday = date === todayKey();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const sel = selected && [...plan, ...actual].find((e) => e.id === selected.id);

  const lastEnd = (l: Layer) => {
    const list = l === 'plan' ? plan : actual;
    return list.length ? Math.max(...list.map((e) => e.end)) : 0;
  };

  const quickAdd = (itemId?: string) => {
    let start = lastEnd(layer);
    if (layer === 'actual' && isToday && start === 0) start = Math.max(0, Math.floor(nowMinutes() / 5) * 5 - 60);
    if (start >= DAY_MIN) start = DAY_MIN - 60;
    const end = Math.min(start + 60, DAY_MIN) % DAY_MIN;
    setDraft({ date, layer, start, end, itemId, source: itemId ? 'chip' : 'button' });
  };

  const edit = (e: Entry) =>
    setDraft({ date, layer: e.layer, start: e.start, end: e.end % DAY_MIN, itemId: e.itemId, memo: e.memo, editingId: e.id });

  const saveRange = async (e: Entry | null, l: Layer, start: number, end: number, itemId: string, memo: string) => {
    const { pieces } = splitRange(date, start, end % DAY_MIN);
    const overlaps = overlapsFor(l, pieces, e?.id ?? undefined);
    if (overlaps.length) {
      const names = overlaps.map((o) => `${meta.items[o.itemId]?.name ?? '？'} ${fmtClock(o.start)}〜${fmtClock(o.end)}`);
      const ok = await confirmBox('時間が重なっています', `${names.join('、')} と重なっています。重なった部分を上書きしますか？`, '上書きする');
      if (!ok) return false;
    }
    writeEntries({ layer: l, pieces, itemId, memo, editing: e && e.layer === l ? { date, id: e.id } : null });
    return true;
  };

  const copyToActual = async (e: Entry) => {
    if (await saveRange(null, 'actual', e.start, e.end, e.itemId, e.memo)) {
      track('copy_to_actual', { scope: 'one' });
      setSelected(null);
    }
  };

  const remove = async (e: Entry) => {
    if (await confirmBox('この予定を削除しますか？', null, '削除', true)) {
      deleteEntry(date, e.id);
      track('delete_entry', { layer: e.layer });
      setSelected(null);
    }
  };

  const selItem = sel ? meta.items[sel.itemId] : null;

  return (
    <div className="day-view">
      <WeekStrip date={date} setDate={setDate} />

      <div className="day-toolbar">
        <Segmented
          small
          value={layer}
          onChange={setLayer}
          options={[
            { value: 'plan', label: <>予定<span className="seg-note">（外側）</span></> },
            { value: 'actual', label: <>実際<span className="seg-note">（内側）</span></> },
          ]}
        />
        <div className="toolbar-btns">
          <button className="tool-btn wide-only" onClick={() => quickAdd()}>
            <Icon name="plus" size={20} />
            <span>追加</span>
          </button>
          <button className="tool-btn" onClick={() => setTool('template')}>
            <Icon name="template" size={20} />
            <span>テンプレート</span>
          </button>
          <button className="tool-btn" onClick={() => setTool('copy')}>
            <Icon name="copy" size={20} />
            <span>コピー</span>
          </button>
        </div>
      </div>

      <div
        className="clock-wrap"
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) setDate(addDays(date, dx < 0 ? 1 : -1));
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
      >
        <Clock
          plan={plan}
          actual={actual}
          meta={meta}
          now={isToday ? nowMin : null}
          centerLabel={isToday ? [fmtClock(nowMin), '今日'] : [fmtShort(date), `${WEEKDAYS[weekday(date)]}曜日`]}
          activeLayer={layer}
          selectedId={sel?.id ?? null}
          onSelect={setSelected}
          onGapTap={(l, s, e) => {
            setLayer(l);
            setDraft({ date, layer: l, start: s, end: e % DAY_MIN, source: 'gap' });
          }}
          onCreate={(l, s, e) => {
            setLayer(l);
            setDraft({ date, layer: l, start: s, end: e % DAY_MIN, source: 'drag' });
          }}
          onResize={async (e, s, t) => {
            if (await saveRange(e, e.layer, s, t, e.itemId, e.memo)) track('resize_entry', { layer: e.layer });
          }}
        />
        <p className="hint">空きをタップかなぞって追加 ・ 予定はタップで選択して調整</p>
      </div>

      {sel && (
        <div className="sel-bar">
          <div className="sel-info">
            <span className="dot" style={{ background: selItem?.color ?? '#999', width: 14, height: 14 }} />
            <div>
              <div className="sel-name">
                {selItem?.name ?? '（削除済み）'}
                <span className="badge">{sel.layer === 'plan' ? '予定' : '実際'}</span>
              </div>
              <div className="sel-time">
                {fmtClock(sel.start)}〜{fmtClock(sel.end)}（{fmtDur(sel.end - sel.start)}）
              </div>
            </div>
          </div>
          {sel.memo.trim() && <div className="sel-memo">{sel.memo}</div>}
          <div className="sel-actions">
            <button className="btn btn-plain btn-sm" onClick={() => edit(sel)}>
              <Icon name="edit" size={18} /> 編集
            </button>
            {sel.layer === 'plan' && (
              <button className="btn btn-plain btn-sm" onClick={() => copyToActual(sel)}>
                <Icon name="arrowDown" size={18} /> 予定どおりできた
              </button>
            )}
            <button className="btn btn-plain btn-sm danger-text" onClick={() => remove(sel)} aria-label="削除">
              <Icon name="trash" size={18} />
            </button>
            <button className="icon-btn" onClick={() => setSelected(null)} aria-label="選択を解除">
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
      )}

      <div className="chips-head">
        <span>履歴から追加（{layer === 'plan' ? '外側：予定' : '内側：実際'}）</span>
      </div>
      <div className="chips-row">
        {items.map((i) => (
          <button key={i.id} className="chip" style={{ background: i.color }} onClick={() => quickAdd(i.id)}>
            <span style={{ color: inkOn(i.color) }}>{i.name}</span>
          </button>
        ))}
        {items.length === 0 && <span className="muted">予定を追加すると、ここに履歴が並びます</span>}
      </div>

      {!sel && (
        <button className="fab" onClick={() => quickAdd()} aria-label="予定を追加">
          <Icon name="plus" size={28} />
        </button>
      )}

      {draft && <EntryForm draft={draft} meta={meta} onClose={() => { setDraft(null); setSelected(null); }} />}
      {tool === 'template' && <TemplateSheet date={date} meta={meta} days={days} onClose={() => setTool(null)} />}
      {tool === 'copy' && <CopySheet date={date} days={days} onClose={() => setTool(null)} />}
    </div>
  );
}
