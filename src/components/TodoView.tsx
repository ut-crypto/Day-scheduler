import { useState } from 'react';
import { DEL, uid } from '../lib/patch.ts';
import type { Patch } from '../lib/patch.ts';
import { patchMeta, track } from '../lib/store.ts';
import { fmtDate, todayKey } from '../lib/time.ts';
import type { Meta, Todo } from '../lib/types.ts';
import { Icon, askText, confirmBox } from './ui.tsx';

export function TodoView({ meta }: { meta: Meta }) {
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const [showDone, setShowDone] = useState(false);
  const today = todayKey();
  const all = Object.values(meta.todos);
  const open = all
    .filter((t) => !t.done)
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.createdAt - b.createdAt);
  const done = all.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));

  const add = () => {
    const v = text.trim();
    if (!v) return;
    const id = uid();
    patchMeta({ todos: { [id]: { id, text: v, done: false, due: due || null, createdAt: Date.now(), doneAt: null } satisfies Todo } });
    track('add_todo', { has_due: due ? 1 : 0 });
    setText('');
    setDue('');
  };

  const toggle = (t: Todo) => {
    patchMeta({ todos: { [t.id]: { done: !t.done, doneAt: t.done ? null : Date.now() } } });
    if (!t.done) track('complete_todo');
  };

  const rename = async (t: Todo) => {
    const v = await askText('ToDoを編集', t.text);
    if (v) patchMeta({ todos: { [t.id]: { text: v } } });
  };

  const clearDone = async () => {
    if (!(await confirmBox('完了したToDoを削除しますか？', `${done.length}件を削除します`, '削除', true))) return;
    const p: Patch = {};
    for (const t of done) p[t.id] = DEL;
    patchMeta({ todos: p });
  };

  const row = (t: Todo) => (
    <li key={t.id} className={`todo${t.done ? ' done' : ''}`}>
      <button className="todo-check" onClick={() => toggle(t)} aria-label={t.done ? '未完了に戻す' : '完了にする'}>
        {t.done ? <Icon name="checkbox" /> : <span className="box" />}
      </button>
      <button className="todo-text" onClick={() => rename(t)}>
        {t.text}
        {t.due && <span className={`todo-due${!t.done && t.due < today ? ' late' : ''}`}>{fmtDate(t.due)}まで</span>}
      </button>
      <button className="icon-btn" onClick={() => patchMeta({ todos: { [t.id]: DEL } })} aria-label="削除">
        <Icon name="close" size={18} />
      </button>
    </li>
  );

  return (
    <div className="todos">
      <form
        className="card todo-form"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="input" placeholder="やること" value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
        <div className="todo-form-row">
          <label className="muted">
            期限（任意）
            <input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <button className="btn btn-primary" type="submit" disabled={!text.trim()}>
            追加
          </button>
        </div>
      </form>
      {open.length === 0 && <p className="muted center-text">やることはありません</p>}
      <ul className="todo-list">{open.map(row)}</ul>
      {done.length > 0 && (
        <>
          <button className="section-toggle" onClick={() => setShowDone((v) => !v)}>
            <Icon name={showDone ? 'up' : 'down'} size={16} /> 完了したもの（{done.length}）
          </button>
          {showDone && (
            <>
              <ul className="todo-list">{done.map(row)}</ul>
              <button className="btn btn-plain btn-block" onClick={clearDone}>
                完了したものを削除
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
