import { useMemo, useState } from 'react';
import { ArrowUpDown, RefreshCw } from 'lucide-react';
import type { AlertRecord, StockSummaryItem } from '../../server/types.ts';
import {
  formatIdr,
  formatWibTime,
  getSignalColorClasses,
  getSignalTextLabel,
} from '../utils/formatters.ts';

interface ScannerViewProps {
  stocks: StockSummaryItem[];
  alerts: AlertRecord[];
  scanning: boolean;
  onRunScan: () => Promise<void>;
  onSelectForChart: (symbol: string) => void;
}

type SortKey = 'score' | 'winrate' | 'change' | 'volume';
type SignalFilter = 'ALL' | 'BUY' | 'SELL' | 'WIN90';

export function ScannerView({
  stocks,
  alerts,
  scanning,
  onRunScan,
  onSelectForChart,
}: ScannerViewProps) {
  const [filter, setFilter] = useState<SignalFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('score');

  const rows = useMemo(() => {
    const filtered = stocks.filter((s) => {
      if (filter === 'BUY') {
        return s.tradePlan.action === 'BUY' || s.tradePlan.action === 'STRONG BUY';
      }
      if (filter === 'SELL') {
        return s.tradePlan.action === 'SELL' || s.tradePlan.action === 'STRONG SELL';
      }
      if (filter === 'WIN90') {
        return s.backtestWinrate >= 90 && s.backtestTrades >= 2;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'winrate') return b.backtestWinrate - a.backtestWinrate;
      if (sortBy === 'change') return b.quote.changePct - a.quote.changePct;
      if (sortBy === 'volume') return b.volumeRatio - a.volumeRatio;
      return b.tradePlan.confluenceScore - a.tradePlan.confluenceScore;
    });
  }, [stocks, filter, sortBy]);

  const buyCount = stocks.filter(
    (s) => s.tradePlan.action === 'BUY' || s.tradePlan.action === 'STRONG BUY'
  ).length;
  const sellCount = stocks.filter(
    (s) => s.tradePlan.action === 'SELL' || s.tradePlan.action === 'STRONG SELL'
  ).length;
  const highWinrateCount = stocks.filter(
    (s) => s.backtestWinrate >= 90 && s.backtestTrades >= 2
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Screener Sinyal & Peringatan Real-Time IDX
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Pemindaian konfluensi 6 pilar lintas saham likuid Bursa Efek Indonesia beserta status pengiriman peringatan.
          </p>
        </div>

        <button
          type="button"
          onClick={onRunScan}
          disabled={scanning}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Memindai Pasar...' : 'Pindai & Evaluasi Sinyal'}
        </button>
      </div>

      {/* 4-column Summary Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Total Saham Dipantau</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {stocks.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Saham aktif IDX</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Sinyal Beli Aktif</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-400">
            {buyCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Konfluensi Bullish terkonfirmasi</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Sinyal Jual Aktif</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-rose-400">
            {sellCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Tekanan distribusi terdeteksi</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Emiten Backtest ≥90%</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sky-400">
            {highWinrateCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Lulus verifikasi strategi A+</div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
          {(
            [
              { id: 'ALL', label: 'Semua Saham' },
              { id: 'BUY', label: 'Sinyal Beli' },
              { id: 'SELL', label: 'Sinyal Jual' },
              { id: 'WIN90', label: 'Winrate ≥90%' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === t.id
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ArrowUpDown className="h-3.5 w-3.5" />
          <span>Urutkan:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-md border border-slate-800 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="score">Skor Konfluensi Tertinggi</option>
            <option value="winrate">Winrate Backtest Tertinggi</option>
            <option value="change">Perubahan Harga (%)</option>
            <option value="volume">Rasio Volume Tertinggi</option>
          </select>
        </div>
      </div>

      {/* Screener Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#111827]">
        <table className="w-full min-w-[880px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-[#0E131D] text-slate-400">
              <th className="px-4 py-3 font-medium">Emiten</th>
              <th className="px-4 py-3 text-right font-medium">Harga</th>
              <th className="px-4 py-3 text-right font-medium">Perubahan</th>
              <th className="px-4 py-3 font-medium">Sinyal</th>
              <th className="px-4 py-3 text-right font-medium">Konfluensi</th>
              <th className="px-4 py-3 text-right font-medium">Winrate</th>
              <th className="px-4 py-3 text-right font-medium">RSI (14)</th>
              <th className="px-4 py-3 text-right font-medium">Vol Rasio</th>
              <th className="px-4 py-3 text-right font-medium">TP1 / SL</th>
              <th className="px-4 py-3 text-right font-medium">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                  Tidak ada saham yang memenuhi filter screener saat ini.
                </td>
              </tr>
            ) : (
              rows.map((s) => {
                const sig = getSignalColorClasses(s.tradePlan.action);
                return (
                  <tr key={s.meta.symbol} className="hover:bg-[#161E2E] transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-100">{s.meta.ticker}</div>
                      <div className="text-[11px] text-slate-400">
                        {s.meta.sector} · {s.meta.indexTag}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">
                      {formatIdr(s.quote.price)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums ${
                        s.quote.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {s.quote.changePct >= 0 ? '+' : ''}
                      {s.quote.changePct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium ${sig.subtleBg}`}>
                        {getSignalTextLabel(s.tradePlan.action)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-100">
                      {s.tradePlan.confluenceScore}/100
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${
                        s.backtestWinrate >= 90
                          ? 'text-emerald-400'
                          : s.backtestWinrate >= 75
                            ? 'text-sky-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {s.backtestWinrate.toFixed(1)}% ({s.backtestTrades})
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {s.rsi14 !== null ? s.rsi14.toFixed(1) : '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {s.volumeRatio.toFixed(2)}x
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[11px]">
                      <div className="text-emerald-400">{formatIdr(s.tradePlan.tp1)}</div>
                      <div className="text-rose-400">{formatIdr(s.tradePlan.stopLoss)}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectForChart(s.meta.symbol)}
                        className="rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-blue-500 hover:text-blue-400 whitespace-nowrap"
                      >
                        Buka Chart
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Latest Triggered Signals Log */}
      <div className="rounded-lg border border-slate-800 bg-[#111827]">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Riwayat Peringatan Sinyal Terbaru
          </h3>
          <span className="text-xs text-slate-400">
            {alerts.length} peringatan tercatat
          </span>
        </div>
        {alerts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Belum ada sinyal baru yang melewati ambang batas peringatan. Klik "Pindai & Evaluasi Sinyal" atau atur sensitivitas di menu Notifikasi.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {alerts.slice(0, 8).map((a) => {
              const sig = getSignalColorClasses(a.action);
              return (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-100">{a.ticker}</span>
                      <span className={`font-semibold ${sig.text}`}>
                        {getSignalTextLabel(a.action)}
                      </span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {formatIdr(a.price)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-400">{a.reason}</p>
                  </div>

                  <div className="text-right text-[11px] text-slate-400">
                    <div className="font-mono tabular-nums text-slate-300">
                      {formatWibTime(a.triggeredAt, true)}
                    </div>
                    <div className="mt-0.5">
                      Telegram: {a.channels.telegram.sent ? 'Terkirim' : 'Siaga'} · Email:{' '}
                      {a.channels.email.sent ? 'Terkirim' : 'Siaga'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
