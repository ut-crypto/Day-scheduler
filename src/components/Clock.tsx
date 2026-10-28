import { useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import type { Entry, Layer, Meta } from '../lib/types.ts';
import { DAY_MIN, clamp, fmtClock, fmtDur, snap } from '../lib/time.ts';

const VB = 400;
const C = VB / 2;
const TAU = Math.PI * 2;
const RINGS: Record<Layer, { r0: number; r1: number }> = {
  plan: { r0: 114, r1: 170 },
  actual: { r0: 58, r1: 110 },
};
const R_LABEL = 189;

function polar(r: number, m: number): [number, number] {
  const a = (m / DAY_MIN) * TAU;
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
}

function sectorPath(r0: number, r1: number, m0: number, m1: number): string {
  const len = m1 - m0;
  if (len >= DAY_MIN) return sectorPath(r0, r1, m0, m0 + 720) + sectorPath(r0, r1, m0 + 720, m0 + DAY_MIN);
  const large = len > 720 ? 1 : 0;
  const [x0, y0] = polar(r1, m0);
  const [x1, y1] = polar(r1, m1);
  const [x2, y2] = polar(r0, m1);
  const [x3, y3] = polar(r0, m0);
  const f = (n: number) => n.toFixed(2);
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
}

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** 塗りの上の文字色：白と黒のうちコントラストが高い方 */
export function inkOn(hex: string): string {
  const l = luminance(hex);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#0b0b0b';
}

function textWidth(s: string, size: number): number {
  let w = 0;
  for (const ch of s) w += ch.charCodeAt(0) > 255 ? size : size * 0.62;
  return w;
}

/** 区間の中に横書きのラベルが収まるか見て、収まる形を返す */
function fitLabel(name: string, dur: string, rMid: number, len: number, thick: number, size: number) {
  const half = Math.min((len / DAY_MIN) * Math.PI, Math.PI / 2);
  const avail = 2 * rMid * Math.sin(half) - 6;
  if (thick < size * 2.3 && len < 90) return null;
  let text = name;
  while (text.length > 0 && textWidth(text, size) > avail) text = text.slice(0, -1);
  if (!text) return null;
  if (text !== name) {
    if (text.length < 2) return null;
    text = text.slice(0, -1) + '…';
  }
  const showDur = textWidth(dur, size * 0.85) <= avail;
  return { text, showDur };
}

type Drag =
  | { kind: 'pending'; layer: Layer; x: number; y: number; m: number; hit: Entry | null }
  | { kind: 'create'; layer: Layer; m0: number; last: number; cum: number }
  | { kind: 'resize'; entry: Entry; which: 'start' | 'end'; value: number };

export interface ClockProps {
  plan: Entry[];
  actual: Entry[];
  meta: Meta;
  now: number | null;
  centerLabel: [string, string];
  activeLayer: Layer;
  selectedId: string | null;
  onSelect: (e: Entry | null) => void;
  onCreate: (layer: Layer, start: number, end: number) => void;
  onResize: (e: Entry, start: number, end: number) => void;
  /** 空き部分のタップ：前後の予定（なければ 0:00 / 24:00）までの隙間 */
  onGapTap: (layer: Layer, start: number, end: number) => void;
}

export function Clock(props: ClockProps) {
  const { plan, actual, meta, now, centerLabel, activeLayer, selectedId } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  const point = (e: RPointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VB - C;
    const y = ((e.clientY - rect.top) / rect.height) * VB - C;
    let a = Math.atan2(x, -y);
    if (a < 0) a += TAU;
    return { r: Math.hypot(x, y), m: (a / TAU) * DAY_MIN };
  };

  const layerAt = (r: number): Layer | null => {
    if (r >= RINGS.plan.r0 - 3 && r <= R_LABEL + 6) return 'plan';
    if (r >= RINGS.actual.r0 - 6 && r < RINGS.plan.r0 - 3) return 'actual';
    return null;
  };

  const entryAt = (layer: Layer, m: number) =>
    (layer === 'plan' ? plan : actual).find((e) => e.start <= m && m < e.end) ?? null;

  const gapAt = (layer: Layer, m: number) => {
    let start = 0;
    let end = DAY_MIN;
    for (const e of layer === 'plan' ? plan : actual) {
      if (e.end <= m) start = Math.max(start, e.end);
      if (e.start > m) end = Math.min(end, e.start);
    }
    return { start, end };
  };

  const range = (d: Drag | null): { layer: Layer; start: number; end: number; id?: string } | null => {
    if (!d || d.kind === 'pending') return null;
    if (d.kind === 'create') {
      const len = clamp(snap(d.cum), -d.m0, DAY_MIN);
      return len >= 0
        ? { layer: d.layer, start: d.m0, end: d.m0 + len }
        : { layer: d.layer, start: d.m0 + len, end: d.m0 };
    }
    const { entry, which, value } = d;
    return which === 'start'
      ? { layer: entry.layer, start: value, end: entry.end, id: entry.id }
      : { layer: entry.layer, start: entry.start, end: value, id: entry.id };
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    const target = e.target as Element;
    const handle = target.closest('[data-handle]');
    const sel = [...plan, ...actual].find((x) => x.id === selectedId);
    const { r, m } = point(e);
    // 円の外側は日付を切り替えるスワイプ用に、外の要素へそのまま渡す
    if (!(handle && sel) && r > R_LABEL + 6) {
      setDrag(null);
      return;
    }
    e.stopPropagation();
    svgRef.current!.setPointerCapture(e.pointerId);
    if (handle && sel) {
      const which = handle.getAttribute('data-handle') as 'start' | 'end';
      setDrag({ kind: 'resize', entry: sel, which, value: which === 'start' ? sel.start : sel.end });
      return;
    }
    const layer = layerAt(r);
    if (!layer) {
      setDrag(null);
      return;
    }
    setDrag({ kind: 'pending', layer, x: e.clientX, y: e.clientY, m, hit: entryAt(layer, m) });
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const { m } = point(e);
    if (drag.kind === 'pending') {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      const m0 = clamp(snap(drag.m), 0, DAY_MIN - 5);
      let diff = m - drag.m;
      if (diff > 720) diff -= DAY_MIN;
      if (diff < -720) diff += DAY_MIN;
      props.onSelect(null);
      setDrag({ kind: 'create', layer: drag.layer, m0, last: m, cum: drag.m - m0 + diff });
      return;
    }
    if (drag.kind === 'create') {
      let diff = m - drag.last;
      if (diff > 720) diff -= DAY_MIN;
      if (diff < -720) diff += DAY_MIN;
      setDrag({ ...drag, last: m, cum: drag.cum + diff });
      return;
    }
    // 端のつまみ：前の値に一番近い表し方を選んで 0:00 をまたいでも暴れないようにする
    const cands = [m - DAY_MIN, m, m + DAY_MIN];
    const raw = cands.reduce((a, b) => (Math.abs(b - drag.value) < Math.abs(a - drag.value) ? b : a));
    const v =
      drag.which === 'start'
        ? clamp(snap(raw), 0, drag.entry.end - 5)
        : clamp(snap(raw), drag.entry.start + 5, DAY_MIN);
    if (v !== drag.value) setDrag({ ...drag, value: v });
  };

  const onUp = () => {
    const d = drag;
    setDrag(null);
    if (!d) return;
    if (d.kind === 'pending') {
      if (d.hit) props.onSelect(d.hit.id === selectedId ? null : d.hit);
      else {
        const gap = gapAt(d.layer, d.m);
        props.onSelect(null);
        if (gap.end - gap.start >= 5) props.onGapTap(d.layer, gap.start, gap.end);
      }
      return;
    }
    const r = range(d);
    if (!r) return;
    if (d.kind === 'create') {
      if (r.end - r.start >= 5) props.onCreate(r.layer, r.start, r.end);
      return;
    }
    if (r.start !== d.entry.start || r.end !== d.entry.end) props.onResize(d.entry, r.start, r.end);
  };

  const preview = range(drag);
  const selected = [...plan, ...actual].find((x) => x.id === selectedId) ?? null;

  const renderLayer = (layer: Layer, list: Entry[]) => {
    const { r0, r1 } = RINGS[layer];
    const rMid = (r0 + r1) / 2;
    const thick = r1 - r0;
    const size = layer === 'plan' ? 12 : 11;
    return list.map((en) => {
      const isPrev = preview?.id === en.id;
      const s = isPrev ? preview!.start : en.start;
      const t = isPrev ? preview!.end : en.end;
      const item = meta.items[en.itemId];
      const color = item?.color ?? '#9aa0a6';
      const dim = selectedId && selectedId !== en.id ? 0.45 : 1;
      const label = fitLabel(item?.name ?? '（削除済み）', fmtDur(t - s), rMid, t - s, thick, size);
      const [lx, ly] = polar(rMid, (s + t) / 2);
      return (
        <g key={en.id} opacity={dim}>
          <path d={sectorPath(r0, r1, s, t)} fill={color} stroke="var(--surface)" strokeWidth={2} />
          {label && (
            <text x={lx} y={ly} textAnchor="middle" fill={inkOn(color)} className="seg-label" fontSize={size}>
              <tspan x={lx} dy={label.showDur ? -size * 0.25 : size * 0.35}>
                {label.text}
              </tspan>
              {label.showDur && (
                <tspan x={lx} dy={size * 1.1} fontSize={size * 0.85} opacity={0.9}>
                  {fmtDur(t - s)}
                </tspan>
              )}
            </text>
          )}
        </g>
      );
    });
  };

  const sel = selected && (preview?.id === selected.id ? { ...selected, ...preview } : selected);
  const center = preview
    ? [`${fmtClock(preview.start)}–${fmtClock(preview.end)}`, fmtDur(preview.end - preview.start)]
    : centerLabel;

  return (
    <svg
      ref={svgRef}
      className="clock"
      viewBox={`0 0 ${VB} ${VB}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
      role="img"
      aria-label="24時間の円。外側が予定、内側が実際"
    >
      {Array.from({ length: 24 }, (_, h) => {
        const [x, y] = polar(R_LABEL, h * 60);
        const [t0x, t0y] = polar(RINGS.plan.r1 + 2, h * 60);
        const [t1x, t1y] = polar(RINGS.plan.r1 + 7, h * 60);
        return (
          <g key={h}>
            <line x1={t0x} y1={t0y} x2={t1x} y2={t1y} className="tick" />
            <text x={x} y={y + 4} textAnchor="middle" className="hour">
              {h}
            </text>
          </g>
        );
      })}
      {(['plan', 'actual'] as Layer[]).map((layer) => {
        const { r0, r1 } = RINGS[layer];
        return (
          <circle
            key={layer}
            cx={C}
            cy={C}
            r={(r0 + r1) / 2}
            strokeWidth={r1 - r0}
            className={`ring-bg${activeLayer === layer ? ' ring-active' : ''}`}
          />
        );
      })}
      {renderLayer('plan', plan)}
      {renderLayer('actual', actual)}
      {preview && !preview.id && (
        <path
          d={sectorPath(RINGS[preview.layer].r0, RINGS[preview.layer].r1, preview.start, preview.end)}
          className="drag-preview"
        />
      )}
      {sel && (
        <>
          <path d={sectorPath(RINGS[sel.layer].r0, RINGS[sel.layer].r1, sel.start, sel.end)} className="sel-outline" />
          {(['start', 'end'] as const).map((which) => {
            const { r0, r1 } = RINGS[sel.layer];
            const [hx, hy] = polar((r0 + r1) / 2, which === 'start' ? sel.start : sel.end);
            return (
              <g key={which} data-handle={which} className="handle">
                <circle cx={hx} cy={hy} r={22} fill="transparent" />
                <circle cx={hx} cy={hy} r={10} className="handle-dot" />
              </g>
            );
          })}
        </>
      )}
      {now !== null && !preview && (
        <g className="hand" pointerEvents="none">
          <line x1={C} y1={C} x2={polar(RINGS.plan.r1 + 4, now)[0]} y2={polar(RINGS.plan.r1 + 4, now)[1]} />
          <circle cx={polar(RINGS.plan.r1 + 4, now)[0]} cy={polar(RINGS.plan.r1 + 4, now)[1]} r={4} />
        </g>
      )}
      <circle cx={C} cy={C} r={RINGS.actual.r0 - 4} className="center" />
      <text x={C} y={C - 2} textAnchor="middle" className="center-main">
        {center[0]}
      </text>
      <text x={C} y={C + 17} textAnchor="middle" className="center-sub">
        {center[1]}
      </text>
    </svg>
  );
}
