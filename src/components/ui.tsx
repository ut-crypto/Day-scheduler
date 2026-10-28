import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

// ---------- アイコン ----------

const paths: Record<string, ReactNode> = {
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
  left: <path d="M15 18l-6-6 6-6" />,
  right: <path d="M9 18l6-6-6-6" />,
  down: <path d="M6 9l6 6 6-6" />,
  up: <path d="M18 15l-6-6-6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M18 6L6 18M6 6l12 12" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  pie: (
    <>
      <path d="M21 12A9 9 0 1 1 12 3v9z" />
      <path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
    </>
  ),
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  book: <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7" />,
  check: <path d="M20 6L9 17l-5-5" />,
  checkbox: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M8 12l3 3 5-6" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  template: <path d="M5 3h10l4 4v14H5zM15 3v4h4M8 12h8M8 16h8" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  alert: <path d="M12 3l10 18H2zM12 10v5M12 18v.5" />,
  shield: (
    <>
      <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
};

export function Icon({ name, size = 22 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

// ---------- 下から出るシート ----------

export function Sheet({
  title,
  onClose,
  children,
  actions,
  full,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  full?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet${full ? ' sheet-full' : ''}`} role="dialog" aria-modal="true">
        <div className="sheet-head">
          <button className="icon-btn" onClick={onClose} aria-label="閉じる">
            <Icon name="close" />
          </button>
          <div className="sheet-title">{title}</div>
          <div className="sheet-actions">{actions}</div>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

// ---------- 確認ダイアログ（Promise で答えを返す） ----------

export interface ChoiceButton<T> {
  label: string;
  value: T;
  kind?: 'primary' | 'danger' | 'plain';
}

interface Pending {
  title: string;
  message?: ReactNode;
  buttons: ChoiceButton<unknown>[];
  resolve: (v: unknown) => void;
}

let push: ((p: Pending) => void) | null = null;

export function choose<T>(title: string, message: ReactNode, buttons: ChoiceButton<T>[]): Promise<T | null> {
  return new Promise((resolve) => {
    if (!push) return resolve(null);
    push({ title, message, buttons: buttons as ChoiceButton<unknown>[], resolve: resolve as (v: unknown) => void });
  });
}

export async function confirmBox(title: string, message: ReactNode, okLabel: string, danger = false): Promise<boolean> {
  const v = await choose(title, message, [
    { label: okLabel, value: true, kind: danger ? 'danger' : 'primary' },
    { label: 'キャンセル', value: false, kind: 'plain' },
  ]);
  return v === true;
}

export async function askText(title: string, initial = '', type: 'text' | 'password' = 'text'): Promise<string | null> {
  let text = initial;
  const v = await choose(
    title,
    <input
      className="input"
      type={type}
      autoComplete={type === 'password' ? 'current-password' : 'off'}
      autoFocus
      defaultValue={initial}
      onChange={(e) => {
        text = e.target.value;
      }}
    />,
    [
      { label: 'OK', value: true, kind: 'primary' },
      { label: 'キャンセル', value: false, kind: 'plain' },
    ],
  );
  return v ? text.trim() : null;
}

export function DialogHost() {
  const [queue, setQueue] = useState<Pending[]>([]);
  useEffect(() => {
    push = (p) => setQueue((q) => [...q, p]);
    return () => {
      push = null;
    };
  }, []);
  const cur = queue[0];
  if (!cur) return null;
  const answer = (v: unknown) => {
    cur.resolve(v);
    setQueue((q) => q.slice(1));
  };
  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="alertdialog" aria-modal="true">
        <div className="dialog-title">{cur.title}</div>
        {cur.message && <div className="dialog-msg">{cur.message}</div>}
        <div className="dialog-buttons">
          {cur.buttons.map((b, i) => (
            <button key={i} className={`btn btn-block btn-${b.kind ?? 'primary'}`} onClick={() => answer(b.value)}>
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- 小物 ----------

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  small,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div className={`segmented${small ? ' segmented-sm' : ''}`} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ColorDot({ color, size = 12 }: { color: string; size?: number }) {
  return <span className="dot" style={{ background: color, width: size, height: size }} />;
}
