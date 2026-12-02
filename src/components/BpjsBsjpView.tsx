import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Clock, RefreshCw } from 'lucide-react';
import type { BpjsBsjpResponse, IntradayStrategyItem } from '../../server/types.ts';
import { formatIdr } from '../utils/formatters.ts';

interface BpjsBsjpViewProps {
  data: BpjsBsjpResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenChart: (symbol: string) => void;
}

type StrategyTab = 'BPJS' | 'BPJS_BESOK' | 'BSJP';

function getLiveWibClock() {
  const now = new Date();
  const dateLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(now);
  const timeLabel =
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(now)
      .replace(/\./g, ':') + ' WIB';
  return { dateLabel, timeLabel };
}

export function BpjsBsjpView({
  data,
  loading,
  onRefresh,
  onOpenChart,
}: BpjsBsjpViewProps) {
  const [activeStrategy, setActiveStrategy] = useState<StrategyTab>('BPJS_BESOK');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SIAP ENTRY'>('ALL');
  const [capitalInput, setCapitalInput] = useState<number>(10_000_000);
  const [liveClock, setLiveClock] = useState(getLiveWibClock);
  const userSelectedRef = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveClock(getLiveWibClock());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!data || userSelectedRef.current) return;
    if (data.recommendedWindow === 'BPJS') {
      setActiveStrategy('BPJS');
    } else if (data.recommendedWindow === 'BSJP') {
      setActiveStrategy('BSJP');
    } else {
      setActiveStrategy('BPJS_BESOK');
    }
  }, [data]);

  const handleSelectStrategy = (strategy: StrategyTab) => {
    userSelectedRef.current = true;
    setActiveStrategy(strategy);
  };

  const activeRawList = useMemo(() => {
    if (!data) return [];
    if (activeStrategy === 'BPJS') return data.bpjs || [];
    if (activeStrategy === 'BPJS_BESOK') return data.bpjsTomorrow || [];
    return data.bsjp || [];
  }, [data, activeStrategy]);

  const list = useMemo(() => {
    if (statusFilter === 'SIAP ENTRY') {
      return activeRawList.filter((item) => item.status === 'SIAP ENTRY');
    }
    return activeRawList;
  }, [activeRawList, statusFilter]);

  const getStatusStyle = (status: IntradayStrategyItem['status']) => {
    if (status === 'SIAP ENTRY') {
      return 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30';
    }
    if (status === 'PANTAU') {
      return 'bg-amber-500/15 text-amber-400 border border-amber-500/30';
    }
    return 'bg-slate-800 text-slate-300 border border-slate-700';
  };

  const siapCountBpjs = (data?.bpjs || []).filter((i) => i.status === 'SIAP ENTRY').length;
  const siapCountBpjsTomorrow = (data?.bpjsTomorrow || []).filter((i) => i.status === 'SIAP ENTRY').length;
  const siapCountBsjp = (data?.bsjp || []).filter((i) => i.status === 'SIAP ENTRY').length;
  const activeSiapCount = activeRawList.filter((i) => i.status === 'SIAP ENTRY').length;

  const targetColumnTitle =
    activeStrategy === 'BPJS'
      ? 'Target Jual Sore'
      : activeStrategy === 'BPJS_BESOK'
        ? 'Proyeksi Jual Sore Besok'
        : 'Target Jual Pagi Esok';

  return (
    <div className="space-y-5">
      {/* Header + Real-Time WIB Clock */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Analisa BPJS, Prediksi Besok & BSJP Real-Time
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Strategi jangka pendek Bursa Efek Indonesia berbasis data intraday 15 menit, VWAP, dan tren harian dengan jadwal eksekusi tanggal & jam WIB aktual.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Menganalisa...' : 'Update Real-Time BEI'}</span>
        </button>
      </div>

      {/* Real-Time WIB Date & Time Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#111827] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="flex items-center gap-2 text-slate-200">
            <Calendar className="h-4 w-4 text-sky-400 shrink-0" />
            <span>
              Waktu Real-Time BEI:{' '}
              <strong className="font-mono tabular-nums text-white">
                {liveClock.dateLabel} · {liveClock.timeLabel}
              </strong>
            </span>
          </div>
          {data && (
            <>
              <span className="text-slate-500">·</span>
              <span className="text-slate-300">
                Status Sesi: <strong className="text-sky-300">{data.marketSession}</strong>
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-slate-300">
                Hari Bursa Berikutnya:{' '}
                <strong className="text-emerald-400">{data.nextTradingDateLabel}</strong>
              </span>
            </>
          )}
        </div>
        {data && (
          <div className="font-mono text-[11px] tabular-nums text-slate-400">
            Sinkronisasi Data: {data.wibDateTimeLabel}
          </div>
        )}
      </div>

      {/* 3-Card Strategy Switcher */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <button
          type="button"
          onClick={() => handleSelectStrategy('BPJS')}
          className={`rounded-lg border p-4 text-left transition-colors ${
            activeStrategy === 'BPJS'
              ? 'border-blue-500 bg-blue-500/10'
              : 'border-slate-800 bg-[#111827] hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">
              BPJS Hari Ini
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-400">
              {siapCountBpjs} Siap Entry
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-sky-400">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>
              {data?.wibDateLabel || 'Hari Ini'} · Beli 09:00–10:15 → Jual 15:15–15:50 WIB
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Beli Pagi Jual Sore di hari bursa yang sama pada saham dengan lonjakan volume di atas VWAP dan struktur EMA bullish.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleSelectStrategy('BPJS_BESOK')}
          className={`rounded-lg border p-4 text-left transition-colors ${
            activeStrategy === 'BPJS_BESOK'
              ? 'border-emerald-500 bg-emerald-500/10'
              : 'border-slate-800 bg-[#111827] hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">
              Prediksi BPJS Besok
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-400">
              {siapCountBpjsTomorrow} Kandidat Besok
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-400">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>
              {data?.nextTradingDateLabel || 'Hari Bursa Berikutnya'} · Beli 09:00–10:15 → Jual 15:15–15:50 WIB
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Proyeksi Beli Pagi Jual Sore untuk sesi bursa berikutnya dari momentum penutupan, VWAP, tren harian, dan winrate BPJS historis.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleSelectStrategy('BSJP')}
          className={`rounded-lg border p-4 text-left transition-colors ${
            activeStrategy === 'BSJP'
              ? 'border-amber-500 bg-amber-500/10'
              : 'border-slate-800 bg-[#111827] hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">
              BSJP Hari Ini
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-400">
              {siapCountBsjp} Siap Entry
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-400">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Beli Sore 15:00–15:50 WIB → Jual Pagi {data?.nextTradingDateLabel || 'Besok'} 09:00–09:45 WIB
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Menjaring akumulasi akhir sesi mendekati harga tertinggi harian (High of Day) di atas VWAP untuk potensi gap-up pembukaan besok pagi.
          </p>
        </button>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#111827] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B0F17] p-0.5">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === 'ALL'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Semua ({activeRawList.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('SIAP ENTRY')}
              className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === 'SIAP ENTRY'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Siap Entry Saja ({activeSiapCount})
            </button>
          </div>

          {data && (
            <span className="text-xs text-slate-400">
              {activeStrategy === 'BPJS_BESOK'
                ? `Rencana BPJS untuk ${data.nextTradingDateLabel}`
                : data.recommendedWindow === 'BPJS'
                  ? 'Jendela Aktif Saat Ini: Fokus BPJS Pagi'
                  : data.recommendedWindow === 'BSJP'
                    ? 'Jendela Aktif Saat Ini: Fokus BSJP Sore'
                    : 'Bursa tutup — fokus persiapan Prediksi BPJS Besok'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="bpjs-capital" className="text-slate-400 whitespace-nowrap">
            Modal Trade (Rp):
          </label>
          <input
            id="bpjs-capital"
            type="number"
            min={1_000_000}
            step={1_000_000}
            value={capitalInput}
            onChange={(e) => setCapitalInput(Math.max(1_000_000, Number(e.target.value)))}
            className="w-36 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Table */}
      {loading && !data ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-800/50" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
          Belum ada saham berstatus Siap Entry untuk strategi ini. Ubah filter ke &quot;Semua&quot; untuk melihat kandidat Pantau & Tunggu.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#111827]">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0E131D] text-slate-400">
                <th className="px-4 py-3 font-medium">Saham & Waktu Data</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Jadwal Beli & Jual (WIB)</th>
                <th className="px-4 py-3 text-right font-medium">Harga & Area Beli</th>
                <th className="px-4 py-3 text-right font-medium">{targetColumnTitle}</th>
                <th className="px-4 py-3 text-right font-medium">Cut Loss (SL)</th>
                <th className="px-4 py-3 text-right font-medium">Winrate Backtest</th>
                <th className="px-4 py-3 font-medium">Analisa Sesi & Volume</th>
                <th className="px-4 py-3 text-right font-medium">Chart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {list.map((item) => {
                const estProfitRp = Math.round((capitalInput * item.targetReturnPct) / 100);
                return (
                  <tr
                    key={`${item.strategy}-${item.meta.symbol}`}
                    className="hover:bg-[#161E2E] transition-colors"
                  >
                    <td className="px-4 py-3.5 align-top">
                      <div className="text-sm font-bold text-white">{item.meta.ticker}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{item.meta.name}</div>
                      <div className="mt-1 font-mono text-[11px] tabular-nums text-sky-400/90">
                        Candle: {item.lastCandleTimeWib}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${getStatusStyle(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                      <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
                        Skor {item.score}/100
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top space-y-1 text-[11px] whitespace-nowrap">
                      <div className="text-sky-300">
                        <span className="text-slate-400">Beli:</span> {item.entrySchedule}
                      </div>
                      <div className="text-emerald-300">
                        <span className="text-slate-400">Jual:</span> {item.exitSchedule}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums">
                      <div className="text-sm font-semibold text-white">
                        {formatIdr(item.price)}
                      </div>
                      <div
                        className={`text-[11px] ${
                          item.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {item.changePct >= 0 ? '+' : ''}
                        {item.changePct.toFixed(2)}%
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Area {formatIdr(item.entryLow)}–{formatIdr(item.entryHigh)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums">
                      <div className="text-sm font-semibold text-emerald-400">
                        {formatIdr(item.targetPrice)} (+{item.targetReturnPct.toFixed(2)}%)
                      </div>
                      <div className="mt-0.5 text-[11px] text-emerald-400/80">
                        Est. +{formatIdr(estProfitRp)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums">
                      <div className="font-semibold text-rose-400">
                        {formatIdr(item.stopLossPrice)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        -{item.riskPct.toFixed(2)}%
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums">
                      <div
                        className={`font-semibold ${
                          item.winrate >= 75
                            ? 'text-emerald-400'
                            : item.winrate >= 55
                              ? 'text-sky-400'
                              : 'text-slate-300'
                        }`}
                      >
                        {item.winrate.toFixed(1)}%
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {item.backtestTrades} sesi · Avg {item.avgHistoricalReturnPct >= 0 ? '+' : ''}
                        {item.avgHistoricalReturnPct.toFixed(2)}%
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top max-w-xs space-y-1 text-xs">
                      <div className="text-slate-300">{item.reason}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        Vol {item.volumeRatio.toFixed(2)}x · Posisi {item.dayRangePositionPct}%
                        {item.rsi14 !== null ? ` · RSI ${item.rsi14.toFixed(1)}` : ''}
                        {` · ${item.aboveVwap ? 'Di Atas VWAP' : 'Di Bawah VWAP'}`}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top">
                      <button
                        type="button"
                        onClick={() => onOpenChart(item.meta.symbol)}
                        className="rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500 hover:text-blue-400 whitespace-nowrap shrink-0"
                      >
                        Lihat Chart
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
