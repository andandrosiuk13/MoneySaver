// Пончик на чистому SVG: частки, % на сегментах, сума в центрі.
import { formatUah } from "../format";

export interface Slice {
  key: string | number;
  value: number;
  color: string;
}

const R = 100; // зовнішній радіус
const W = 34; // товщина кільця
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
    const mid = (a0 + a1) / 2;
    const rl = R - W / 2;
    return { ...s, share, a0, a1, lx: Math.sin(mid) * rl, ly: -Math.cos(mid) * rl };
  });

  return (
    <svg className="donut" viewBox="-110 -110 220 220" role="img" aria-label={`${label}: ${formatUah(total)}`}>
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
      {parts
        .filter((p) => p.share >= 0.045)
        .map((p) => (
          <text key={`t${p.key}`} x={p.lx} y={p.ly} className="donut-pct" textAnchor="middle" dominantBaseline="central">
            {Math.round(p.share * 100)}%
          </text>
        ))}
      <text y={-12} className="donut-label" textAnchor="middle">
        {label}
      </text>
      <text y={14} className="donut-total" textAnchor="middle">
        {formatUah(total)}
      </text>
    </svg>
  );
}
