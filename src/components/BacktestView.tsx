import type { StockAnalysisResult } from '../../server/types.ts';
import { formatIdr, formatShortDateWib } from '../utils/formatters.ts';
import { EquityCurveChart } from './EquityCurveChart.tsx';

interface BacktestViewProps {
  analysis: StockAnalysisResult | null;
  loading: boolean;
}

export function BacktestView({ analysis, loading }: BacktestViewProps) {
  if (loading || !analysis) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-lg bg-slate-800/50" />
        <div className="h-64 animate-pulse rounded-lg bg-slate-800/50" />
      </div>
    );
  }

  const { backtest, meta, timeframe } = analysis;
  const isIndex = meta.symbol === '^JKSE';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Verifikasi Backtest Strategi · {meta.ticker} ({meta.name})
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Simulasi walk-forward historis pada data candle {timeframe} menggunakan aturan konfluensi A+ (≥72 poin), scaling TP1 breakeven, dan estimasi biaya transaksi BEI 0,15%.
          </p>
        </div>
        <div className="text-xs font-medium text-slate-300">
          Status Target Winrate 90%:{' '}
          <span className={backtest.meetsTarget90 ? 'text-emerald-400' : 'text-amber-400'}>
            {backtest.meetsTarget90 ? 'Terpenuhi (≥90%)' : `${backtest.winrate.toFixed(1)}%`}
          </span>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Winrate Historis</div>
          <div
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              backtest.winrate >= 90
                ? 'text-emerald-400'
                : backtest.winrate >= 75
                  ? 'text-sky-400'
                  : 'text-amber-400'
            }`}
          >
            {backtest.winrate.toFixed(1)}%
          </div>
          <div className="mt-1 font-mono text-xs tabular-nums text-slate-400">
            {backtest.wins} Menang · {backtest.losses} Kalah ({backtest.totalTrades} Trade)
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Profit Factor</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {backtest.profitFactor.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Rasio laba kotor vs rugi kotor
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Rata-Rata Return / Trade</div>
          <div
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              backtest.avgReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {backtest.avgReturnPct >= 0 ? '+' : ''}
            {backtest.avgReturnPct.toFixed(2)}%
          </div>
          <div className="mt-1 text-xs text-slate-400">Bersih setelah fee transaksi</div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Max Drawdown</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-rose-400">
            -{backtest.maxDrawdownPct.toFixed(2)}%
          </div>
          <div className="mt-1 text-xs text-slate-400">Penurunan puncak ekuitas maksimal</div>
        </div>
      </div>

      {/* Equity Curve */}
      <EquityCurveChart data={backtest.equityCurve} />

      {/* Historical Trade Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#111827]">
        <div className="border-b border-slate-800 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Log Transaksi Backtest ({backtest.trades.length} Sinyal Terpenuhi)
          </h3>
        </div>
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-[#0E131D] text-slate-400">
              <th className="px-4 py-2.5 font-medium">#</th>
              <th className="px-4 py-2.5 font-medium">Arah</th>
              <th className="px-4 py-2.5 font-medium">Tanggal Masuk</th>
              <th className="px-4 py-2.5 font-medium">Tanggal Keluar</th>
              <th className="px-4 py-2.5 text-right font-medium">Harga Masuk</th>
              <th className="px-4 py-2.5 text-right font-medium">Harga Keluar</th>
              <th className="px-4 py-2.5 text-right font-medium">Skor</th>
              <th className="px-4 py-2.5 font-medium">Hasil</th>
              <th className="px-4 py-2.5 text-right font-medium">Return Bersih</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {backtest.trades.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                  Belum ada sinyal yang lolos ambang batas konfluensi tinggi pada periode data ini.
                </td>
              </tr>
            ) : (
              backtest.trades.map((tr) => (
                <tr key={tr.id} className="hover:bg-[#161E2E]">
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400">{tr.id}</td>
                  <td
                    className={`px-4 py-2.5 font-semibold ${
                      tr.direction === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {tr.direction === 'BUY' ? 'BELI' : 'JUAL'}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-300">
                    {formatShortDateWib(tr.entryTime)}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-300">
                    {formatShortDateWib(tr.exitTime)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                    {formatIdr(tr.entryPrice, isIndex)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                    {formatIdr(tr.exitPrice, isIndex)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                    {tr.confluenceScore}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-slate-300">
                    {tr.outcome}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                      tr.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {tr.returnPct >= 0 ? '+' : ''}
                    {tr.returnPct.toFixed(2)}%
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
