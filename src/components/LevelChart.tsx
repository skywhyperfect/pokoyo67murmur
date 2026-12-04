"use client";

import { levelAt, type PostReading } from "@/lib/risk";

/** Мини-график уровня воды на посту на горизонт прогноза, с линией опасного уровня. */
export function LevelChart({ p, horizonH, label }: { p: PostReading; horizonH: number; label: string }) {
  const W = 168;
  const H = 44;
  const pts: [number, number][] = [];
  for (let h = 0; h <= horizonH; h += 6) pts.push([h, levelAt(p, h)]);
  const values = pts.map(([, v]) => v);
  const lo = Math.min(...values, p.dangerCm) - 20;
  const hi = Math.max(...values, p.dangerCm) + 20;
  const x = (h: number) => (h / horizonH) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const line = pts.map(([h, v], i) => `${i ? "L" : "M"}${x(h).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = `${line}L${W},${H}L0,${H}Z`;
  const over = values.some((v) => v >= p.dangerCm);
  const dy = y(p.dangerCm);
  return (
    <svg className={`level-chart${over ? " level-over" : ""}`} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}>
      <path d={area} className="lc-area" />
      <line x1="0" x2={W} y1={dy} y2={dy} className="lc-danger" />
      <path d={line} className="lc-line" />
      <circle cx={x(0)} cy={y(values[0])} r="2.5" className="lc-now" />
    </svg>
  );
}
