export const DAY_MIN = 1440;
export const STEP = 5;
export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey(): string {
  return toKey(new Date());
}

export function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseKey(to).getTime() - parseKey(from).getTime()) / 86_400_000);
}

export function weekday(key: string): number {
  return parseKey(key).getDay();
}

/** その日を含む週の日曜日 */
export function weekStart(key: string): string {
  return addDays(key, -weekday(key));
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function fmtDate(key: string, withYear = false): string {
  const d = parseKey(key);
  const md = `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]})`;
  return withYear ? `${d.getFullYear()}/${md}` : md;
}

export function fmtShort(key: string): string {
  const d = parseKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 時刻表示 07:05 */
export function fmtClock(min: number): string {
  const m = ((min % DAY_MIN) + DAY_MIN) % DAY_MIN;
  if (min === DAY_MIN) return '24:00';
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 長さ表示 7h5m（0 の部分は出さない：7h、45m。0 分は 0m） */
export function fmtDur(min: number): string {
  const sign = min < 0 ? '-' : '';
  const a = Math.abs(Math.round(min));
  const h = Math.floor(a / 60);
  const m = a % 60;
  if (!h && !m) return '0m';
  return `${sign}${h ? `${h}h` : ''}${m ? `${m}m` : ''}`;
}

export function fmtDiff(min: number): string {
  if (Math.round(min) === 0) return '±0m';
  return (min > 0 ? '+' : '') + fmtDur(min);
}

export function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function snap(min: number, step = STEP): number {
  return Math.round(min / step) * step;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
