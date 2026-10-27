import { useMemo, useState } from 'react';
import { PALETTE } from '../lib/defaults.ts';
import { splitRange } from '../lib/logic.ts';
import { getState, deleteEntry, overlapsFor, patchMeta, resolveItem, track, writeEntries } from '../lib/store.ts';
import { DAY_MIN, fmtClock, fmtDate, fmtDur, nowMinutes, snap } from '../lib/time.ts';
import type { Layer, Meta } from '../lib/types.ts';
import { uid } from '../lib/patch.ts';
import { inkOn } from './Clock.tsx';
import { TimeDrum } from './Drum.tsx';
import { ColorDot, Segmented, Sheet, askText, choose, confirmBox } from './ui.tsx';

export interface Draft {
  date: string;
  layer: Layer;
  start: number;
  /** 0〜1435。開始より前（または 0）なら翌日／24:00 まで */
  end: number;
  itemId?: string;
  memo?: string;
  editingId?: string;
  /** どこから開いたか（記録用） */
  source?: 'drag' | 'chip' | 'button' | 'gap';
}

const LENGTHS = [5, 10, 15, 30, 45, 60];

export function sortedItems(meta: Meta) {
  return Object.values(meta.items)
    .filter((i) => !i.hidden)
    .sort((a, b) => b.lastUsed - a.lastUsed);
}

export function sortedCategories(meta: Meta) {
  return Object.values(meta.categories).sort((a, b) => a.order - b.order);
}

export function EntryForm({ draft, meta, onClose }: { draft: Draft; meta: Meta; onClose: () => void }) {
  const initialItem = draft.itemId ? meta.items[draft.itemId] : undefined;
  const [layer, setLayer] = useState<Layer>(draft.layer);
  const [name, setName] = useState(initialItem?.name ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(initialItem?.categoryId ?? null);
  const [color, setColor] = useState(initialItem?.color ?? PALETTE[(Object.keys(meta.items).length * 5) % PALETTE.length]);
  const [start, setStart] = useState(draft.start);
  const [end, setEnd] = useState(draft.end % DAY_MIN);
  const [memo, setMemo] = useState(draft.memo ?? '');
  const items = useMemo(() => sortedItems(meta), [meta]);
  const cats = useMemo(() => sortedCategories(meta), [meta]);

  const pickName = (n: string) => {
    setName(n);
    const found = Object.values(meta.items).find((i) => i.name === n.trim());
    if (found) {
      setCategoryId(found.categoryId);
      setColor(found.color);
    }
  };

  const crosses = end !== 0 && end <= start;
  const len = (end === 0 ? DAY_MIN : end) - start + (crosses ? DAY_MIN : 0);

  const onCategory = async (v: string) => {
    if (v !== '__new') {
      setCategoryId(v || null);
      return;
    }
    const n = await askText('新しいカテゴリの名前');
    if (!n) return;
    const id = uid();
    patchMeta({ categories: { [id]: { id, name: n, color, order: cats.length } } });
    setCategoryId(id);
  };

  const save = async () => {
    if (start === end && start !== 0) {
      await choose('開始と終了が同じ時刻です', '時間を確認してください', [{ label: 'OK', value: true }]);
      return;
    }
    const { pieces, crosses: x } = splitRange(draft.date, start, end);
    if (x) {
      const ok = await choose('開始時間が終了時間よりも後に設定されています', null, [
        { label: '日付をまたぐ予定のため、翌日までの予定として登録', value: true },
        { label: 'キャンセル', value: false, kind: 'plain' },
      ]);
      if (!ok) return;
    }
    const overlaps = overlapsFor(layer, pieces, draft.editingId);
    if (overlaps.length) {
      const m = getState().meta;
      const ok = await confirmBox(
        '時間が重なっています',
        <>
          <ul className="overlap-list">
            {overlaps.map((o) => (
              <li key={o.id}>
                <ColorDot color={m.items[o.itemId]?.color ?? '#999'} /> {m.items[o.itemId]?.name ?? '（削除済み）'}{' '}
                {fmtClock(o.start)}〜{fmtClock(o.end)}
              </li>
            ))}
          </ul>
          重なった部分を上書きして保存しますか？
        </>,
        '上書きして保存',
      );
      if (!ok) return;
    }
    const itemId = resolveItem(name, categoryId, color);
    track(draft.editingId ? 'edit_entry' : layer === 'plan' ? 'add_plan' : 'add_actual', {
      method: draft.editingId ? 'form' : draft.source ?? 'button',
      minutes: len,
      crosses_midnight: x ? 1 : 0,
    });
    writeEntries({
      layer,
      pieces,
      itemId,
      memo,
      editing: draft.editingId ? { date: draft.date, id: draft.editingId } : null,
    });
    onClose();
  };

  const remove = async () => {
    if (!draft.editingId) return;
    if (await confirmBox('この予定を削除しますか？', null, '削除', true)) {
      deleteEntry(draft.date, draft.editingId);
      track('delete_entry', { layer: draft.layer });
      onClose();
    }
  };

  return (
    <Sheet
      title={
        <>
          <div>{draft.editingId ? '予定を編集' : '新しい予定'}</div>
          <div className="sheet-sub">{fmtDate(draft.date, true)}</div>
        </>
      }
      onClose={onClose}
      actions={
        <button className="btn btn-primary btn-sm" onClick={save}>
          保存
        </button>
      }
    >
      <div className="form">
        <Segmented
          value={layer}
          onChange={setLayer}
          options={[
            { value: 'plan', label: '予定（外側）' },
            { value: 'actual', label: '実際（内側）' },
          ]}
        />

        <label className="field-label">予定名</label>
        <div className="name-row">
          <ColorDot color={color} size={18} />
          <input
            className="input"
            placeholder="タップして入力"
            value={name}
            onChange={(e) => pickName(e.target.value)}
            enterKeyHint="done"
          />
        </div>
        {items.length > 0 && (
          <div className="history">
            {items.map((i) => (
              <button
                key={i.id}
                className={`chip chip-sm${i.name === name.trim() ? ' chip-on' : ''}`}
                style={{ background: i.color }}
                onClick={() => pickName(i.name)}
              >
                <span style={{ color: inkOn(i.color) }}>{i.name}</span>
              </button>
            ))}
          </div>
        )}

        <label className="field-label">カテゴリ</label>
        <select className="input" value={categoryId ?? ''} onChange={(e) => onCategory(e.target.value)}>
          <option value="">未分類</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="__new">＋ 新しいカテゴリ…</option>
        </select>

        <div className="time-grid">
          <div>
            <div className="field-label-row">
              <span className="field-label">開始時間</span>
              <button className="mini-btn" onClick={() => setStart(snap(nowMinutes()) % DAY_MIN)}>
                現在時刻
              </button>
            </div>
            <TimeDrum label="開始" value={start} onChange={setStart} />
          </div>
          <div>
            <div className="field-label-row">
              <span className="field-label">終了時間</span>
              <button className="mini-btn" onClick={() => setEnd(snap(nowMinutes()) % DAY_MIN)}>
                現在時刻
              </button>
            </div>
            <TimeDrum label="終了" value={end} onChange={setEnd} />
          </div>
        </div>
        <div className="time-summary">
          {fmtClock(start)} → {crosses ? `翌日 ${fmtClock(end)}` : end === 0 ? '24:00' : fmtClock(end)}
          <strong>（{start === end && start !== 0 ? '0:00' : fmtDur(len)}）</strong>
        </div>

        <label className="field-label">予定の長さ</label>
        <div className="len-row">
          {LENGTHS.map((l) => (
            <button key={l} className="len-btn" onClick={() => setEnd((start + l) % DAY_MIN)}>
              {l}分
            </button>
          ))}
        </div>

        <label className="field-label">メモ</label>
        <textarea className="input" rows={2} placeholder="タップして入力" value={memo} onChange={(e) => setMemo(e.target.value)} />

        <label className="field-label">色（予定名ごとに保存）</label>
        <div className="palette">
          {PALETTE.map((c) => (
            <button
              key={c}
              className={`swatch${c === color ? ' on' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label={`色 ${c}`}
            />
          ))}
        </div>

        {draft.editingId && (
          <button className="btn btn-danger btn-block" onClick={remove}>
            この予定を削除
          </button>
        )}
      </div>
    </Sheet>
  );
}
