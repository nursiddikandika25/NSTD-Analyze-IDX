import { useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type {
  Candle,
  ChartSignalMarker,
  IndicatorPoint,
  Timeframe,
  TradePlan,
} from '../../server/types.ts';
import { formatPriceCompact, formatVolumeCompact, formatWibTime } from '../utils/formatters.ts';

interface CandlestickChartProps {
  ticker: string;
  isIndex: boolean;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  candles: Candle[];
  indicators: IndicatorPoint[];
  markers: ChartSignalMarker[];
  tradePlan: TradePlan;
}

const TIMEFRAMES: { id: Timeframe; label: string }[] = [
  { id: '15m', label: '15m' },
  { id: '1h', label: '1j' },
  { id: '1d', label: '1H' },
  { id: '1wk', label: '1M' },
];

export function CandlestickChart({
  ticker,
  isIndex,
  timeframe,
  onTimeframeChange,
  candles,
  indicators,
  markers,
  tradePlan,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [visibleCount, setVisibleCount] = useState<number>(80);
  const [rightOffset, setRightOffset] = useState<number>(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);

  const [showEma, setShowEma] = useState<boolean>(true);
  const [showBollinger, setShowBollinger] = useState<boolean>(true);
  const [showVwap, setShowVwap] = useState<boolean>(false);
  const [showLevels, setShowLevels] = useState<boolean>(true);
  const [oscillator, setOscillator] = useState<'RSI' | 'MACD'>('RSI');

  const dragRef = useRef<{ active: boolean; startX: number; startOffset: number }>({
    active: false,
    startX: 0,
    startOffset: 0,
  });

  // Reset pan when ticker or timeframe changes
  useEffect(() => {
    setRightOffset(0);
    setHoverIndex(null);
  }, [ticker, timeframe]);

  const clampedWindow = useMemo(() => {
    const total = candles.length;
    if (total === 0) return { start: 0, end: 0 };
    const count = Math.min(total, Math.max(25, visibleCount));
    const maxOffset = Math.max(0, total - count);
    const offset = Math.min(maxOffset, Math.max(0, rightOffset));
    const end = total - offset;
    const start = Math.max(0, end - count);
    return { start, end };
  }, [candles.length, visibleCount, rightOffset]);

  const activeIdx = useMemo(() => {
    if (candles.length === 0) return -1;
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < candles.length) {
      return hoverIndex;
    }
    return candles.length - 1;
  }, [candles.length, hoverIndex]);

  const activeCandle = activeIdx >= 0 ? candles[activeIdx] : null;
  const activeInd = activeIdx >= 0 ? indicators[activeIdx] : null;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width));
      const height = 430;
      const dpr = window.devicePixelRatio || 1;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Clear background
      ctx.fillStyle = '#0B0F17';
      ctx.fillRect(0, 0, width, height);

      const slice = candles.slice(clampedWindow.start, clampedWindow.end);
      const indSlice = indicators.slice(clampedWindow.start, clampedWindow.end);
      if (slice.length === 0) return;

      const padLeft = 10;
      const padRight = 76;
      const padTop = 16;
      const priceHeight = 258;
      const oscTop = 292;
      const oscHeight = 104;
      const bottomAxisY = 406;
      const plotW = width - padLeft - padRight;

      // Compute price range
      let minP = Infinity;
      let maxP = -Infinity;
      let maxVol = 1;

      for (let i = 0; i < slice.length; i++) {
        const c = slice[i];
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
        if (c.volume > maxVol) maxVol = c.volume;

        const ind = indSlice[i];
        if (showBollinger && ind?.bbUpper && ind.bbLower) {
          if (ind.bbUpper > maxP) maxP = ind.bbUpper;
          if (ind.bbLower < minP) minP = ind.bbLower;
        }
      }

      if (showLevels && rightOffset === 0) {
        const levelCandidates = [tradePlan.tp1, tradePlan.stopLoss];
        for (const lvl of levelCandidates) {
          if (lvl > 0 && Math.abs(lvl - slice[slice.length - 1].close) / slice[slice.length - 1].close < 0.25) {
            if (lvl > maxP) maxP = lvl;
            if (lvl < minP) minP = lvl;
          }
        }
      }

      const pPad = Math.max((maxP - minP) * 0.08, minP * 0.005);
      minP -= pPad;
      maxP += pPad;
      const pSpan = Math.max(1e-6, maxP - minP);

      const priceToY = (p: number) => padTop + priceHeight - ((p - minP) / pSpan) * priceHeight;
      const stepX = plotW / slice.length;
      const candleW = Math.max(2, Math.min(14, stepX * 0.66));

      // Horizontal price grid
      ctx.strokeStyle = '#151D2B';
      ctx.lineWidth = 1;
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'left';

      const gridRows = 5;
      for (let g = 0; g <= gridRows; g++) {
        const ratio = g / gridRows;
        const pVal = minP + ratio * pSpan;
        const y = Math.round(padTop + priceHeight - ratio * priceHeight) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(width - padRight, y);
        ctx.stroke();
        ctx.fillText(formatPriceCompact(pVal, isIndex), width - padRight + 8, y + 3.5);
      }

      // Vertical time grid & labels
      const timeSteps = Math.min(6, Math.max(2, Math.floor(plotW / 120)));
      ctx.textAlign = 'center';
      for (let t = 0; t <= timeSteps; t++) {
        const idx = Math.min(
          slice.length - 1,
          Math.floor((t / timeSteps) * (slice.length - 1))
        );
        const x = Math.round(padLeft + (idx + 0.5) * stepX) + 0.5;
        ctx.strokeStyle = '#131A26';
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, oscTop + oscHeight);
        ctx.stroke();

        const dt = new Date(slice[idx].time * 1000);
        const label =
          timeframe === '1d' || timeframe === '1wk'
            ? new Intl.DateTimeFormat('id-ID', {
                timeZone: 'Asia/Jakarta',
                day: '2-digit',
                month: 'short',
              }).format(dt)
            : new Intl.DateTimeFormat('id-ID', {
                timeZone: 'Asia/Jakarta',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }).format(dt);
        ctx.fillStyle = '#64748B';
        ctx.fillText(label, x, bottomAxisY + 14);
      }

      // Volume histogram inside bottom 22% of price pane
      const volMaxH = priceHeight * 0.22;
      for (let i = 0; i < slice.length; i++) {
        const c = slice[i];
        const x = padLeft + (i + 0.5) * stepX;
        const vh = (c.volume / maxVol) * volMaxH;
        const isUp = c.close >= c.open;
        ctx.fillStyle = isUp ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)';
        ctx.fillRect(x - candleW / 2, padTop + priceHeight - vh, candleW, vh);
      }

      // Bollinger Bands overlay
      if (showBollinger) {
        const drawLine = (
          getter: (pt: IndicatorPoint) => number | null,
          color: string,
          dash: number[] = []
        ) => {
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.setLineDash(dash);
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < indSlice.length; i++) {
            const val = getter(indSlice[i]);
            if (val === null) continue;
            const x = padLeft + (i + 0.5) * stepX;
            const y = priceToY(val);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();
        };

        drawLine((p) => p.bbUpper, 'rgba(148, 163, 184, 0.4)', [3, 3]);
        drawLine((p) => p.bbLower, 'rgba(148, 163, 184, 0.4)', [3, 3]);
      }

      // EMA 21 & EMA 50 overlays
      if (showEma) {
        const drawEma = (getter: (pt: IndicatorPoint) => number | null, color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < indSlice.length; i++) {
            const val = getter(indSlice[i]);
            if (val === null) continue;
            const x = padLeft + (i + 0.5) * stepX;
            const y = priceToY(val);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        };
        drawEma((p) => p.ema21, '#38BDF8');
        drawEma((p) => p.ema50, '#F59E0B');
      }

      // VWAP overlay
      if (showVwap) {
        ctx.save();
        ctx.strokeStyle = '#EC4899';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < indSlice.length; i++) {
          const val = indSlice[i].vwap;
          if (val === null) continue;
          const x = padLeft + (i + 0.5) * stepX;
          const y = priceToY(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      // Trade Plan TP1 / TP2 / SL lines
      if (showLevels) {
        const drawLevelLine = (price: number, color: string, label: string) => {
          if (!Number.isFinite(price) || price < minP || price > maxP) return;
          const y = Math.round(priceToY(price)) + 0.5;
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(padLeft, y);
          ctx.lineTo(width - padRight, y);
          ctx.stroke();
          ctx.restore();

          // Right price pill
          ctx.fillStyle = color;
          ctx.fillRect(width - padRight + 2, y - 9, padRight - 4, 18);
          ctx.fillStyle = '#0B0F17';
          ctx.font = 'bold 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`${label} ${formatPriceCompact(price, isIndex)}`, width - padRight + 5, y + 3);
        };

        drawLevelLine(tradePlan.tp2, '#059669', 'TP2');
        drawLevelLine(tradePlan.tp1, '#10B981', 'TP1');
        drawLevelLine(tradePlan.stopLoss, '#EF4444', 'SL');
      }

      // Candlesticks
      for (let i = 0; i < slice.length; i++) {
        const c = slice[i];
        const x = padLeft + (i + 0.5) * stepX;
        const isUp = c.close >= c.open;
        const color = isUp ? '#10B981' : '#EF4444';

        const yHigh = priceToY(c.high);
        const yLow = priceToY(c.low);
        const yOpen = priceToY(c.open);
        const yClose = priceToY(c.close);

        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.stroke();

        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);
      }

      // Historical Backtest Buy/Sell Markers
      const markerMap = new Map<number, ChartSignalMarker>();
      for (const m of markers) markerMap.set(m.time, m);

      for (let i = 0; i < slice.length; i++) {
        const m = markerMap.get(slice[i].time);
        if (!m) continue;
        const x = padLeft + (i + 0.5) * stepX;
        if (m.type === 'BUY') {
          const y = Math.min(padTop + priceHeight - 8, priceToY(slice[i].low) + 14);
          ctx.fillStyle = '#10B981';
          ctx.beginPath();
          ctx.moveTo(x, y - 8);
          ctx.lineTo(x - 5, y);
          ctx.lineTo(x + 5, y);
          ctx.closePath();
          ctx.fill();
        } else {
          const y = Math.max(padTop + 8, priceToY(slice[i].high) - 14);
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.moveTo(x, y + 8);
          ctx.lineTo(x - 5, y);
          ctx.lineTo(x + 5, y);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Current live price line
      const lastC = slice[slice.length - 1];
      const lastY = Math.round(priceToY(lastC.close)) + 0.5;
      ctx.fillStyle = lastC.close >= lastC.open ? '#10B981' : '#EF4444';
      ctx.fillRect(width - padRight + 2, lastY - 9, padRight - 4, 18);
      ctx.fillStyle = '#0B0F17';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(formatPriceCompact(lastC.close, isIndex), width - padRight + 6, lastY + 3.5);

      // Divider above oscillator pane
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, oscTop - 10);
      ctx.lineTo(width - padRight, oscTop - 10);
      ctx.stroke();

      // Lower Oscillator Pane: RSI 14 or MACD
      if (oscillator === 'RSI') {
        const rsiToY = (r: number) => oscTop + oscHeight - (r / 100) * oscHeight;
        // 30 / 70 guide lines
        [30, 50, 70].forEach((lvl) => {
          const y = Math.round(rsiToY(lvl)) + 0.5;
          ctx.strokeStyle = lvl === 50 ? '#151D2B' : '#1E293B';
          ctx.beginPath();
          ctx.moveTo(padLeft, y);
          ctx.lineTo(width - padRight, y);
          ctx.stroke();
          ctx.fillStyle = '#64748B';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(String(lvl), width - padRight + 8, y + 3);
        });

        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < indSlice.length; i++) {
          const val = indSlice[i].rsi14;
          if (val === null) continue;
          const x = padLeft + (i + 0.5) * stepX;
          const y = rsiToY(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      } else {
        // MACD
        let maxAbs = 0.001;
        for (const p of indSlice) {
          if (p.macd !== null) maxAbs = Math.max(maxAbs, Math.abs(p.macd));
          if (p.macdSignal !== null) maxAbs = Math.max(maxAbs, Math.abs(p.macdSignal));
          if (p.macdHist !== null) maxAbs = Math.max(maxAbs, Math.abs(p.macdHist));
        }
        const zeroY = oscTop + oscHeight / 2;
        ctx.strokeStyle = '#1E293B';
        ctx.beginPath();
        ctx.moveTo(padLeft, zeroY);
        ctx.lineTo(width - padRight, zeroY);
        ctx.stroke();

        for (let i = 0; i < indSlice.length; i++) {
          const h = indSlice[i].macdHist;
          if (h === null) continue;
          const x = padLeft + (i + 0.5) * stepX;
          const barH = (h / maxAbs) * (oscHeight * 0.45);
          ctx.fillStyle = h >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
          if (barH >= 0) ctx.fillRect(x - candleW / 2, zeroY - barH, candleW, barH);
          else ctx.fillRect(x - candleW / 2, zeroY, candleW, Math.abs(barH));
        }

        const drawMacdLine = (getter: (p: IndicatorPoint) => number | null, color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < indSlice.length; i++) {
            const v = getter(indSlice[i]);
            if (v === null) continue;
            const x = padLeft + (i + 0.5) * stepX;
            const y = zeroY - (v / maxAbs) * (oscHeight * 0.45);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        };
        drawMacdLine((p) => p.macd, '#38BDF8');
        drawMacdLine((p) => p.macdSignal, '#F59E0B');
      }

      // Crosshair on hover
      if (hoverIndex !== null && hoverIndex >= clampedWindow.start && hoverIndex < clampedWindow.end) {
        const localIdx = hoverIndex - clampedWindow.start;
        const cx = Math.round(padLeft + (localIdx + 0.5) * stepX) + 0.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, padTop);
        ctx.lineTo(cx, oscTop + oscHeight);
        ctx.stroke();

        if (hoverY !== null && hoverY >= padTop && hoverY <= padTop + priceHeight) {
          const cy = Math.round(hoverY) + 0.5;
          ctx.beginPath();
          ctx.moveTo(padLeft, cy);
          ctx.lineTo(width - padRight, cy);
          ctx.stroke();

          const hoveredPrice = minP + ((padTop + priceHeight - hoverY) / priceHeight) * pSpan;
          ctx.fillStyle = '#334155';
          ctx.fillRect(width - padRight + 2, cy - 9, padRight - 4, 18);
          ctx.fillStyle = '#F8FAFC';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(formatPriceCompact(hoveredPrice, isIndex), width - padRight + 6, cy + 3.5);
        }
        ctx.restore();
      }
    };

    draw();
    const ro = new ResizeObserver(() => draw());
    ro.observe(container);
    return () => ro.disconnect();
  }, [
    candles,
    indicators,
    markers,
    tradePlan,
    clampedWindow,
    hoverIndex,
    hoverY,
    showEma,
    showBollinger,
    showVwap,
    showLevels,
    oscillator,
    isIndex,
    timeframe,
    rightOffset,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (dragRef.current.active) {
      const plotW = rect.width - 86;
      const sliceLen = Math.max(1, clampedWindow.end - clampedWindow.start);
      const stepX = plotW / sliceLen;
      const deltaBars = Math.round((e.clientX - dragRef.current.startX) / Math.max(4, stepX));
      const maxOffset = Math.max(0, candles.length - Math.min(candles.length, visibleCount));
      setRightOffset(Math.min(maxOffset, Math.max(0, dragRef.current.startOffset + deltaBars)));
      return;
    }

    const padLeft = 10;
    const padRight = 76;
    const plotW = rect.width - padLeft - padRight;
    if (x < padLeft || x > rect.width - padRight) {
      setHoverIndex(null);
      setHoverY(null);
      return;
    }

    const sliceLen = clampedWindow.end - clampedWindow.start;
    if (sliceLen <= 0) return;
    const localIdx = Math.min(
      sliceLen - 1,
      Math.max(0, Math.floor(((x - padLeft) / plotW) * sliceLen))
    );
    setHoverIndex(clampedWindow.start + localIdx);
    setHoverY(y);
  };

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0B0F17]">
      {/* Chart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md bg-[#111827] p-0.5 border border-slate-800">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => onTimeframeChange(tf.id)}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  timeframe === tf.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <div className="hidden h-4 w-px bg-slate-800 sm:block" />

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setShowEma((v) => !v)}
              className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs transition-colors border ${
                showEma
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                  : 'border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              EMA 21/50
            </button>
            <button
              type="button"
              onClick={() => setShowBollinger((v) => !v)}
              className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs transition-colors border ${
                showBollinger
                  ? 'border-slate-600 bg-slate-800 text-slate-200'
                  : 'border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Bollinger
            </button>
            <button
              type="button"
              onClick={() => setShowVwap((v) => !v)}
              className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs transition-colors border ${
                showVwap
                  ? 'border-pink-500/40 bg-pink-500/10 text-pink-300'
                  : 'border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              VWAP
            </button>
            <button
              type="button"
              onClick={() => setShowLevels((v) => !v)}
              className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs transition-colors border ${
                showLevels
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              TP / SL
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-md bg-[#111827] p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => setOscillator('RSI')}
              className={`whitespace-nowrap shrink-0 rounded px-2 py-1 text-xs font-medium transition-colors ${
                oscillator === 'RSI'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              RSI 14
            </button>
            <button
              type="button"
              onClick={() => setOscillator('MACD')}
              className={`whitespace-nowrap shrink-0 rounded px-2 py-1 text-xs font-medium transition-colors ${
                oscillator === 'MACD'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              MACD
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Perbesar chart"
              onClick={() => setVisibleCount((v) => Math.max(25, v - 20))}
              className="rounded border border-slate-800 p-1.5 text-slate-400 hover:border-slate-700 hover:text-slate-100"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Perkecil chart"
              onClick={() => setVisibleCount((v) => Math.min(candles.length || 180, v + 20))}
              className="rounded border border-slate-800 p-1.5 text-slate-400 hover:border-slate-700 hover:text-slate-100"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset zoom chart"
              onClick={() => {
                setVisibleCount(80);
                setRightOffset(0);
              }}
              className="rounded border border-slate-800 p-1.5 text-slate-400 hover:border-slate-700 hover:text-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Live OHLCV Crosshair Telemetry Strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800/70 bg-[#0E131D] px-4 py-2 font-mono text-xs tabular-nums text-slate-300">
        {activeCandle ? (
          <>
            <span className="text-slate-400">
              {formatWibTime(activeCandle.time, timeframe === '1d' || timeframe === '1wk')}
            </span>
            <span>
              O <strong className="font-medium text-slate-100">{formatPriceCompact(activeCandle.open, isIndex)}</strong>
            </span>
            <span>
              H <strong className="font-medium text-emerald-400">{formatPriceCompact(activeCandle.high, isIndex)}</strong>
            </span>
            <span>
              L <strong className="font-medium text-rose-400">{formatPriceCompact(activeCandle.low, isIndex)}</strong>
            </span>
            <span>
              C{' '}
              <strong
                className={`font-medium ${
                  activeCandle.close >= activeCandle.open ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatPriceCompact(activeCandle.close, isIndex)}
              </strong>
            </span>
            <span>
              Vol <strong className="font-medium text-slate-200">{formatVolumeCompact(activeCandle.volume)}</strong>
            </span>
            {activeInd?.rsi14 !== null && activeInd?.rsi14 !== undefined && (
              <span>
                RSI <strong className="font-medium text-sky-400">{activeInd.rsi14.toFixed(1)}</strong>
              </span>
            )}
            {activeInd?.ema21 !== null && activeInd?.ema21 !== undefined && (
              <span>
                EMA21 <strong className="font-medium text-sky-300">{formatPriceCompact(activeInd.ema21, isIndex)}</strong>
              </span>
            )}
          </>
        ) : (
          <span className="text-slate-500">Memuat data candlestick...</span>
        )}
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="relative w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block cursor-crosshair touch-none"
          onMouseDown={(e) => {
            dragRef.current = { active: true, startX: e.clientX, startOffset: rightOffset };
          }}
          onMouseUp={() => {
            dragRef.current.active = false;
          }}
          onMouseLeave={() => {
            dragRef.current.active = false;
            setHoverIndex(null);
            setHoverY(null);
          }}
          onMouseMove={handleMouseMove}
        />
      </div>
    </div>
  );
}
