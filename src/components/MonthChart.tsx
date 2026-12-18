// Стовпчики за 12 місяців (можна складені з кількох рядів) і необовʼязкова лінія середнього.
import { monthLabel } from "../format";

const W = 343, H = 170, TOP = 8, BASE = 146, LEFT = 30;
const shortMonth = new Intl.DateTimeFormat("uk-UA", { month: "short" });
const tick = (ym: string) => shortMonth.format(new Date(`${ym}-15T12:00:00`)).replace(".", "").slice(0, 3);

/** Кругле максимальне значення осі: 1, 2, 2.5, 5 × 10ⁿ. */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((x) => x >= v)!;
}
const compact = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("uk-UA", { maximumFractionDigits: 1 })}к` : String(v));

export interface ChartMonth {
  month: string;
  parts: number[]; // за рядами, знизу вгору
  line?: number | null;
}

export function MonthChart({ data, colors, selected, onSelect, describe, dimOthers = true }: {
  data: ChartMonth[];
  colors: string[];
  selected: string;
  onSelect: (month: string) => void;
  describe: (d: ChartMonth) => string;
  dimOthers?: boolean;
}) {
  const sum = (d: ChartMonth) => d.parts.reduce((s, x) => s + x, 0);
  const max = niceMax(Math.max(...data.map((d) => Math.max(sum(d), d.line ?? 0))));
  const y = (v: number) => BASE - (v / max) * (BASE - TOP);
  const step = (W - LEFT) / data.length;
  const bw = Math.min(18, step - 6);
  const cx = (i: number) => LEFT + step * i + step / 2;
  const line = data.map((d, i) => (d.line == null ? null : `${cx(i).toFixed(1)} ${y(d.line).toFixed(1)}`));

  return (
    <svg className="month-chart" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Графік по місяцях">
      {[0.5, 1].map((k) => (
        <g key={k}>
          <line x1={LEFT} x2={W} y1={y(max * k)} y2={y(max * k)} className="grid" />
          <text x={LEFT - 5} y={y(max * k)} className="axis" textAnchor="end" dominantBaseline="central">
            {compact(max * k)}
          </text>
        </g>
      ))}
      <line x1={LEFT} x2={W} y1={BASE} y2={BASE} className="grid" />
      {data.map((d, i) => {
        let acc = 0;
        const top = d.parts.reduce((t, v, k) => (v > 0 ? k : t), -1);
        return (
          <g key={d.month} opacity={dimOthers && d.month !== selected ? 0.42 : 1}>
            {d.parts.map((v, k) => {
              if (v <= 0) return null;
              const y0 = y(acc), y1 = y(acc + v);
              const gap = acc > 0 ? 1.5 : 0; // проміжок між частинами стовпчика
              acc += v;
              const h = Math.max(1, y0 - y1 - gap), x = cx(i) - bw / 2, r = k === top ? Math.min(4, h) : 0;
              return (
                <path
                  key={k}
                  fill={colors[k]}
                  d={`M ${x} ${y1 + h} V ${y1 + r} Q ${x} ${y1} ${x + r} ${y1} H ${x + bw - r} Q ${x + bw} ${y1} ${x + bw} ${y1 + r} V ${y1 + h} Z`}
                />
              );
            })}
          </g>
        );
      })}
      {line.some(Boolean) && (
        <path
          className="avg-line"
          d={line.map((p, i) => (p ? `${i === 0 || !line[i - 1] ? "M" : "L"} ${p}` : "")).join(" ")}
        />
      )}
      {data.map((d, i) => (
        <g key={d.month}>
          <text x={cx(i)} y={H - 8} textAnchor="middle" className={`axis ${d.month === selected ? "on" : ""}`}>
            {tick(d.month)}
          </text>
          <rect
            x={LEFT + step * i} y={0} width={step} height={H} fill="transparent" tabIndex={0} role="button"
            aria-pressed={d.month === selected} aria-label={`${monthLabel(d.month)}: ${describe(d)}`}
            onClick={() => onSelect(d.month)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(d.month))}
            style={{ cursor: "pointer" }}
          >
            <title>{`${monthLabel(d.month)}: ${describe(d)}`}</title>
          </rect>
        </g>
      ))}
    </svg>
  );
}
