import { useState } from 'react';
import { dayEntries } from '../lib/logic.ts';
import { clearTemplate, replaceLayer, saveTemplate, templateFor, track } from '../lib/store.ts';
import { WEEKDAYS, addDays, fmtClock, fmtDate, fmtDur, weekDays, weekStart, weekday } from '../lib/time.ts';
import type { DayDoc, Meta } from '../lib/types.ts';
import { ColorDot, Sheet, confirmBox } from './ui.tsx';

export function TemplateSheet({ date, meta, days, onClose }: { date: string; meta: Meta; days: Record<string, DayDoc>; onClose: () => void }) {
  const [wd, setWd] = useState(weekday(date));
  const tpl = templateFor(wd);
  const plan = dayEntries(days[date], 'plan');
  const name = `${WEEKDAYS[wd]}曜`;

  const saveFromDay = async () => {
    if (!plan.length) return;
    if (tpl.length && !(await confirmBox(`${name}のテンプレートを上書きしますか？`, `${fmtDate(date)}の予定で置き換えます`, '上書き'))) return;
    saveTemplate(wd, plan.map((e) => ({ start: e.start, end: e.end, itemId: e.itemId })));
    track('save_template', { weekday: wd });
  };

  const applyDay = async () => {
    if (plan.length && !(await confirmBox('この日の予定を置き換えますか？', `${fmtDate(date)}の予定を${name}のテンプレートで置き換えます`, '置き換える'))) return;
    replaceLayer(date, 'plan', tpl.map((t) => ({ ...t, memo: '' })));
    track('apply_template', { scope: 'day' });
    onClose();
  };

  const applyWeek = async () => {
    const dates = weekDays(weekStart(date)).filter((d) => templateFor(weekday(d)).length);
    if (!dates.length) return;
    const ok = await confirmBox(
      'この週にまとめて適用しますか？',
      `${fmtDate(dates[0])}〜${fmtDate(dates[dates.length - 1])}のうち、テンプレートがある曜日の予定を置き換えます（実際の記録はそのまま）`,
      '適用する',
    );
    if (!ok) return;
    for (const d of dates) replaceLayer(d, 'plan', templateFor(weekday(d)).map((t) => ({ ...t, memo: '' })));
    track('apply_template', { scope: 'week', days: dates.length });
    onClose();
  };

  const remove = async () => {
    if (await confirmBox(`${name}のテンプレートを削除しますか？`, null, '削除', true)) clearTemplate(wd);
  };

  return (
    <Sheet title="曜日別テンプレート" onClose={onClose}>
      <div className="form">
        <div className="wd-picker">
          {WEEKDAYS.map((w, i) => (
            <button key={w} className={`wd-btn${i === wd ? ' on' : ''}`} onClick={() => setWd(i)}>
              {w}
              <small>{templateFor(i).length || '－'}</small>
            </button>
          ))}
        </div>
        <div className="card">
          <div className="card-title">{name}のテンプレート</div>
          {tpl.length === 0 && <p className="muted">まだありません。予定を入れた日を開いて「この日の予定を保存」してください。</p>}
          <ul className="plain-list">
            {tpl.map((t, i) => (
              <li key={i}>
                <ColorDot color={meta.items[t.itemId]?.color ?? '#999'} />
                <span className="grow">{meta.items[t.itemId]?.name ?? '（削除済み）'}</span>
                <span className="num">
                  {fmtClock(t.start)}〜{fmtClock(t.end)}（{fmtDur(t.end - t.start)}）
                </span>
              </li>
            ))}
          </ul>
        </div>
        <button className="btn btn-plain btn-block" onClick={saveFromDay} disabled={!plan.length}>
          この日（{fmtDate(date)}）の予定を{name}のテンプレートとして保存
        </button>
        <button className="btn btn-primary btn-block" onClick={applyDay} disabled={!tpl.length}>
          {name}のテンプレートをこの日に適用
        </button>
        <button className="btn btn-primary btn-block" onClick={applyWeek}>
          この週（日〜土）に曜日ごとのテンプレートをまとめて適用
        </button>
        {tpl.length > 0 && (
          <button className="btn btn-danger btn-block" onClick={remove}>
            {name}のテンプレートを削除
          </button>
        )}
      </div>
    </Sheet>
  );
}

export function CopySheet({ date, days, onClose }: { date: string; days: Record<string, DayDoc>; onClose: () => void }) {
  const [target, setTarget] = useState(addDays(date, 1));
  const plan = dayEntries(days[date], 'plan');
  const actual = dayEntries(days[date], 'actual');
  const strip = (list: typeof plan) => list.map((e) => ({ start: e.start, end: e.end, itemId: e.itemId, memo: e.memo }));

  const toActual = async () => {
    if (actual.length && !(await confirmBox('実際の記録を置き換えますか？', 'この日の実際（内側）を、予定と同じ内容で置き換えます', '置き換える'))) return;
    replaceLayer(date, 'actual', strip(plan));
    track('copy_to_actual', { scope: 'day' });
    onClose();
  };

  const toDate = async () => {
    if (!target || target === date) return;
    const existing = dayEntries(days[target], 'plan');
    if (existing.length && !(await confirmBox(`${fmtDate(target)}の予定を置き換えますか？`, 'コピー先の予定は上書きされます', '置き換える'))) return;
    replaceLayer(target, 'plan', strip(plan));
    track('copy_day');
    onClose();
  };

  return (
    <Sheet title="コピー" onClose={onClose}>
      <div className="form">
        <div className="card">
          <div className="card-title">予定どおりだった日</div>
          <p className="muted">この日の予定（外側）を、そのまま実際（内側）にコピーします。</p>
          <button className="btn btn-primary btn-block" onClick={toActual} disabled={!plan.length}>
            予定をすべて実際にコピー
          </button>
        </div>
        <div className="card">
          <div className="card-title">別の日にコピー</div>
          <p className="muted">この日（{fmtDate(date)}）の予定を、選んだ日にコピーします。</p>
          <input
            className="input"
            type="date"
            value={target}
            min={addDays(date, -56)}
            max={addDays(date, 49)}
            onChange={(e) => setTarget(e.target.value)}
          />
          <button className="btn btn-primary btn-block" onClick={toDate} disabled={!plan.length || !target || target === date}>
            {target && target !== date ? `${fmtDate(target)}にコピー` : 'コピー先を選んでください'}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
