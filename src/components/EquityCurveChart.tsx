import { useState } from 'react';
import { formatShortDateWib } from '../utils/formatters.ts';

interface EquityCurveChartProps {
  data: Array<{ time: number; equity: number }>;
}

export function EquityCurveChart({ data }: EquityCurveChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length < 2) {
    return (
      <div className="flex h-60 items-center justify-center rounded-lg border border-slate-800 bg-[#0E131D] text-sm text-slate-400">
        Belum cukup riwayat transaksi pada rentang waktu ini untuk membentuk kurva ekuitas.
      </div>
    );
  }

  const width = 820;
  const height = 240;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = data.map((d) => d.equity);
  const minVal = Math.min(...values, 98);
  const maxVal = Math.max(...values, 102);
  const span = Math.max(1, maxVal - minVal);

  const points = data.map((d, i) => {
    const x = padLeft + (i / (data.length - 1)) * plotW;
    const y = padTop + plotH - ((d.equity - minVal) / span) * plotH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
    padTop + plotH
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const lastEquity = data[data.length - 1].equity;
  const isPositive = lastEquity >= 100;
  const strokeColor = isPositive ? '#10B981' : '#EF4444';
  const fillStop = isPositive ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)';

  const yTicks = 4;
  const gridLines = Array.from({ length: yTicks + 1 }, (_, i) => {
    const ratio = i / yTicks;
    const val = minVal + ratio * span;
    const y = padTop + plotH - ratio * plotH;
    return { val, y };
  });

  const activePoint = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0E131D] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-slate-400">
          Kurva Pertumbuhan Modal (Basis Indeks 100 · Termasuk Estimasi Biaya Transaksi BEI)
        </div>
        <div className="font-mono tabular-nums text-slate-200">
          {formatShortDateWib(activePoint.time)} · Ekuitas{' '}
          <span className={activePoint.equity >= 100 ? 'text-emerald-400' : 'text-rose-400'}>
            {activePoint.equity.toFixed(2)} ({activePoint.equity >= 100 ? '+' : ''}
            {(activePoint.equity - 100).toFixed(2)}%)
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full select-none overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillStop} />
            <stop offset="100%" stopColor="rgba(11, 15, 23, 0)" />
          </linearGradient>
        </defs>

        {gridLines.map((g, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              y1={g.y}
              x2={width - padRight}
              y2={g.y}
              stroke="#1E293B"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <text
              x={padLeft - 8}
              y={g.y + 4}
              textAnchor="end"
              fill="#64748B"
              fontSize="10"
              className="font-mono tabular-nums"
            >
              {g.val.toFixed(1)}
            </text>
          </g>
        ))}

        <path d={areaPath} fill="url(#equityGrad)" />
        <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.2" />

        {points.map((p, idx) => (
          <g key={idx}>
            <circle
              cx={p.x}
              cy={p.y}
              r={hoverIdx === idx ? 5 : 2.5}
              fill={hoverIdx === idx ? '#F8FAFC' : strokeColor}
              stroke={strokeColor}
              strokeWidth="1.5"
            />
            <rect
              x={p.x - plotW / (points.length * 2)}
              y={padTop}
              width={Math.max(12, plotW / points.length)}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
