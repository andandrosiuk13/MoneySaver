// Пончик на чистому SVG: частки, підписи категорій навколо, сума в центрі.
import { formatUah } from "../format";

export interface Slice {
  key: string | number;
  value: number;
  color: string;
  label?: string;
}

const R = 80; // зовнішній радіус
const W = 26; // товщина кільця
const MIN_LABEL = 0.035; // менші частки без підпису
const LINE = 27; // мінімальна відстань між підписами по вертикалі

/** Підписи праворуч і ліворуч від кільця, розсунуті, щоб не налазили один на одного. */
function placeLabels(parts: { key: string | number; mid: number; share: number; label?: string }[]) {
  const out: { key: string | number; x: number; y: number; ax: number; ay: number; right: boolean; label: string; share: number }[] = [];
  for (const right of [true, false]) {
    const side = parts
      .filter((p) => p.label && p.share >= MIN_LABEL && Math.sin(p.mid) >= 0 === right)
      .map((p) => ({ ...p, y: -Math.cos(p.mid) * (R + 18) }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < side.length; i++) side[i].y = Math.max(side[i].y, side[i - 1].y + LINE);
    const over = side.length ? side[side.length - 1].y - 116 : 0; // не виходити за низ
    if (over > 0) for (let i = side.length - 1; i >= 0; i--) side[i].y = Math.min(side[i].y - over, i < side.length - 1 ? side[i + 1].y - LINE : Infinity);
    for (const p of side) {
      out.push({
        key: p.key, label: p.label!, share: p.share, right, y: p.y,
        x: right ? R + 20 : -R - 20,
        ax: Math.sin(p.mid) * (R + 3), ay: -Math.cos(p.mid) * (R + 3),
      });
    }
  }
  return out;
}
const GAP = 0.012; // проміжок між сегментами, радіани

function arc(a0: number, a1: number) {
  const r1 = R, r0 = R - W;
  const p = (r: number, a: number) => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${p(r1, a0)} A ${r1} ${r1} 0 ${large} 1 ${p(r1, a1)} L ${p(r0, a1)} A ${r0} ${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
}

export function Donut({ slices, total, label, onSelect, selected }: {
  slices: Slice[];
  total: number;
  label: string;
  selected?: string | number | null;
  onSelect?: (key: string | number) => void;
}) {
  const sum = slices.reduce((s, x) => s + x.value, 0);
  let a = 0;
  const parts = slices.map((s) => {
    const share = sum ? s.value / sum : 0;
    const a0 = a, a1 = a + share * Math.PI * 2;
    a = a1;
    return { ...s, share, a0, a1, mid: (a0 + a1) / 2 };
  });
  const labels = placeLabels(parts);

  return (
    <svg className="donut" viewBox="-172 -132 344 264" role="img" aria-label={`${label}: ${formatUah(total)}`}>
      {sum === 0 && <circle r={R - W / 2} fill="none" stroke="var(--fill)" strokeWidth={W} />}
      {parts.map((p) =>
        p.share >= 0.999 ? (
          <circle key={p.key} r={R - W / 2} fill="none" stroke={p.color} strokeWidth={W} />
        ) : (
          <path
            key={p.key}
            d={arc(p.a0 + (p.a1 - p.a0 > GAP * 2 ? GAP : 0), p.a1 - (p.a1 - p.a0 > GAP * 2 ? GAP : 0))}
            fill={p.color}
            opacity={selected != null && selected !== p.key ? 0.3 : 1}
            onClick={() => onSelect?.(p.key)}
            style={{ cursor: onSelect ? "pointer" : undefined, transition: "opacity .2s" }}
          />
        ),
      )}
      {labels.map((l) => (
        <g key={`l${l.key}`} className="donut-callout" opacity={selected != null && selected !== l.key ? 0.35 : 1} onClick={() => onSelect?.(l.key)}>
          <polyline points={`${l.ax},${l.ay} ${l.x + (l.right ? -6 : 6)},${l.y} ${l.x + (l.right ? -2 : 2)},${l.y}`} />
          <text x={l.x} y={l.y - 1} textAnchor={l.right ? "start" : "end"} className="donut-name">
            {l.label}
          </text>
          <text x={l.x} y={l.y + 12} textAnchor={l.right ? "start" : "end"} className="donut-share">
            {Math.round(l.share * 100)}%
          </text>
        </g>
      ))}
      <text y={-11} className="donut-label" textAnchor="middle">
        {label}
      </text>
      <text y={12} className="donut-total" textAnchor="middle">
        {formatUah(total)}
      </text>
    </svg>
  );
}
