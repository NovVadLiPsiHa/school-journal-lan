// Лёгкие SVG-графики без внешних библиотек. Цвета берутся из переменных темы.
const W = 560, H = 240, PAD = { l: 36, r: 12, t: 14, b: 44 };

function Frame({ children, ticks, min, max, y }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="grid" />
          <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" className="tick">{Number.isInteger(t) ? t : t.toFixed(1)}</text>
        </g>
      ))}
      {children}
    </svg>
  );
}

const scaleY = (min, max) => (v) => PAD.t + (1 - (v - min) / (max - min || 1)) * (H - PAD.t - PAD.b);
const ticksOf = (min, max) => {
  const step = (max - min) > 10 ? Math.ceil((max - min) / 5) : 1;
  const out = [];
  for (let t = min; t <= max; t += step) out.push(t);
  return out;
};

export function BarChart({ data, min = 0, max, unit = "" }) {
  const rows = data.filter((d) => d.value != null);
  if (!rows.length) return <p className="muted">Пока нет данных для графика.</p>;
  const top = max ?? Math.max(5, Math.ceil(Math.max(...rows.map((d) => d.value))));
  const y = scaleY(min, top);
  const slot = (W - PAD.l - PAD.r) / rows.length;
  const bw = Math.min(46, slot * 0.62);
  return (
    <Frame ticks={ticksOf(min, top)} min={min} max={top} y={y}>
      {rows.map((d, i) => {
        const x = PAD.l + slot * i + (slot - bw) / 2;
        const h = Math.max(0, y(min) - y(d.value));
        const label = d.label.length > 11 ? `${d.label.slice(0, 10)}…` : d.label;
        return (
          <g key={d.label + i}>
            <rect x={x} y={y(d.value)} width={bw} height={h} rx="4" className={d.tone != null ? `bar c${d.tone}` : "bar"}><title>{`${d.label}: ${Number.isInteger(d.value) ? d.value : d.value.toFixed(2)}${unit}`}</title></rect>
            <text x={x + bw / 2} y={y(d.value) - 4} textAnchor="middle" className="val">{Number.isInteger(d.value) ? d.value : d.value.toFixed(1)}</text>
            <text x={x + bw / 2} y={H - PAD.b + 16} textAnchor="middle" className="tick">{label}</text>
          </g>
        );
      })}
    </Frame>
  );
}

export function LineChart({ points, min = 2, max = 5 }) {
  const rows = points.filter((p) => p.y != null);
  if (rows.length < 2) return <p className="muted">Для графика нужно не меньше двух значений.</p>;
  const y = scaleY(min, max);
  const step = (W - PAD.l - PAD.r) / (rows.length - 1);
  const xs = rows.map((_, i) => PAD.l + step * i);
  const path = rows.map((p, i) => `${i ? "L" : "M"}${xs[i]},${y(p.y)}`).join(" ");
  const every = Math.ceil(rows.length / 8);
  return (
    <Frame ticks={ticksOf(min, max)} min={min} max={max} y={y}>
      <path d={path} className="line" />
      {rows.map((p, i) => (
        <g key={i}>
          <circle cx={xs[i]} cy={y(p.y)} r="4" className="dot"><title>{`${p.x}: ${p.y.toFixed(2)}`}</title></circle>
          {i % every === 0 && <text x={xs[i]} y={H - PAD.b + 16} textAnchor="middle" className="tick">{p.x}</text>}
        </g>
      ))}
    </Frame>
  );
}
