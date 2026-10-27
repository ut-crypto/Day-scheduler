import { useState } from 'react';
import { aggregate, goalValue } from '../lib/logic.ts';
import { DEL, uid } from '../lib/patch.ts';
import { patchMeta, track } from '../lib/store.ts';
import { fmtDur, weekDays, weekStart } from '../lib/time.ts';
import type { DayDoc, Goal, Meta } from '../lib/types.ts';
import { DateNav } from './DateNav.tsx';
import { sortedCategories, sortedItems } from './EntryForm.tsx';
import { weekLabel } from './TotalsView.tsx';
import { ColorDot, Icon, Segmented, Sheet, confirmBox } from './ui.tsx';

export function targetInfo(meta: Meta, g: Pick<Goal, 'targetType' | 'targetId'>) {
  if (g.targetType === 'category') {
    const c = meta.categories[g.targetId];
    return { name: c?.name ?? '（削除済み）', color: c?.color ?? '#999', kind: 'カテゴリ' };
  }
  const i = meta.items[g.targetId];
  return { name: i?.name ?? '（削除済み）', color: i?.color ?? '#999', kind: '予定名' };
}

export function GoalsView({ date, setDate, meta, days }: { date: string; setDate: (d: string) => void; meta: Meta; days: Record<string, DayDoc> }) {
  const [editing, setEditing] = useState<Goal | 'new' | null>(null);
  const t = aggregate(days, weekDays(weekStart(date)), meta);
  const goals = Object.values(meta.goals).sort((a, b) => a.order - b.order);

  return (
    <div className="goals">
      <DateNav date={date} setDate={setDate} step={7} label={weekLabel(date)} />
      {goals.length === 0 && <p className="muted center-text">「勉強を週20時間以上」のように、1週間の目標を決められます。</p>}
      {goals.map((g) => {
        const info = targetInfo(meta, g);
        const v = goalValue(t, g.targetType, g.targetId);
        const scale = Math.max(g.minutes, v.actual, v.plan, 1);
        const done = g.mode === 'min' ? v.actual >= g.minutes : v.actual <= g.minutes;
        const over = g.mode === 'max' && v.actual > g.minutes;
        const status =
          g.mode === 'min'
            ? done
              ? { cls: 'good', icon: 'check', text: '達成' }
              : { cls: '', icon: '', text: `あと ${fmtDur(g.minutes - v.actual)}` }
            : over
              ? { cls: 'critical', icon: 'alert', text: `${fmtDur(v.actual - g.minutes)} オーバー` }
              : { cls: '', icon: '', text: `残り ${fmtDur(g.minutes - v.actual)}` };
        return (
          <button key={g.id} className="card goal-card" onClick={() => setEditing(g)}>
            <div className="goal-head">
              <ColorDot color={info.color} />
              <span className="goal-name">{info.name}</span>
              <span className="badge">{info.kind}</span>
              <span className="goal-target">
                週 {fmtDur(g.minutes)}
                {g.mode === 'min' ? '以上' : '以下'}
              </span>
            </div>
            <div className="meter" aria-hidden="true">
              <div
                className={`meter-fill ${status.cls === 'good' && done ? 'good' : over ? 'critical' : ''}`}
                style={{ width: `${(v.actual / scale) * 100}%` }}
              />
              {scale > g.minutes && <div className="meter-goal" style={{ left: `${(g.minutes / scale) * 100}%` }} />}
              {v.plan > 0 && <div className="meter-plan" style={{ left: `calc(${(v.plan / scale) * 100}% - 1px)` }} />}
            </div>
            <div className="goal-foot">
              <span>
                実際 <b>{fmtDur(v.actual)}</b> / 予定 {fmtDur(v.plan)}
              </span>
              <span className={`status ${status.cls}`}>
                {status.icon && <Icon name={status.icon} size={15} />}
                {status.text}
              </span>
            </div>
          </button>
        );
      })}
      <div className="meter-legend muted">
        <span>
          <i className="legend-tick" />
          予定の位置
        </span>
        <span>
          <i className="legend-goal" />
          目標の位置
        </span>
      </div>
      <button className="btn btn-primary btn-block" onClick={() => setEditing('new')}>
        <Icon name="plus" size={18} /> 目標を追加
      </button>
      {editing && <GoalForm goal={editing === 'new' ? null : editing} meta={meta} order={goals.length} onClose={() => setEditing(null)} />}
    </div>
  );
}

function GoalForm({ goal, meta, order, onClose }: { goal: Goal | null; meta: Meta; order: number; onClose: () => void }) {
  const cats = sortedCategories(meta);
  const items = sortedItems(meta);
  const first = cats[0] ? `category:${cats[0].id}` : items[0] ? `item:${items[0].id}` : '';
  const [target, setTarget] = useState(goal ? `${goal.targetType}:${goal.targetId}` : first);
  const [hours, setHours] = useState(goal ? Math.floor(goal.minutes / 60) : 10);
  const [mins, setMins] = useState(goal ? goal.minutes % 60 : 0);
  const [mode, setMode] = useState<Goal['mode']>(goal?.mode ?? 'min');

  const save = () => {
    const [targetType, targetId] = target.split(':') as [Goal['targetType'], string];
    const minutes = Math.max(0, hours) * 60 + mins;
    if (!targetId || minutes <= 0) return;
    const id = goal?.id ?? uid();
    patchMeta({ goals: { [id]: { id, targetType, targetId, minutes, mode, order: goal?.order ?? order } satisfies Goal } });
    track('save_goal', { target_type: targetType, mode });
    onClose();
  };

  const remove = async () => {
    if (goal && (await confirmBox('この目標を削除しますか？', null, '削除', true))) {
      patchMeta({ goals: { [goal.id]: DEL } });
      onClose();
    }
  };

  return (
    <Sheet
      title={goal ? '目標を編集' : '目標を追加'}
      onClose={onClose}
      actions={
        <button className="btn btn-primary btn-sm" onClick={save}>
          保存
        </button>
      }
    >
      <div className="form">
        <label className="field-label">対象</label>
        <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
          <optgroup label="カテゴリ">
            {cats.map((c) => (
              <option key={c.id} value={`category:${c.id}`}>
                {c.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="予定名">
            {items.map((i) => (
              <option key={i.id} value={`item:${i.id}`}>
                {i.name}
              </option>
            ))}
          </optgroup>
        </select>
        <label className="field-label">1週間（日〜土）の目標時間</label>
        <div className="goal-time">
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            max={168}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value) || 0)}
          />
          <span>時間</span>
          <select className="input" value={mins} onChange={(e) => setMins(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <span>分</span>
        </div>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'min', label: '以上（増やしたい）' },
            { value: 'max', label: '以下（減らしたい）' },
          ]}
        />
        <p className="muted">進み具合は実際の時間で判定し、予定は目安として並べて表示します。</p>
        {goal && (
          <button className="btn btn-danger btn-block" onClick={remove}>
            この目標を削除
          </button>
        )}
      </div>
    </Sheet>
  );
}
