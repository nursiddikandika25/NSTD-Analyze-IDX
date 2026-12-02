import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Info, RefreshCw } from 'lucide-react';
import type { BuyRecommendationItem, BuyRecommendationsResponse } from '../../server/types.ts';
import { formatIdr, formatWibTime } from '../utils/formatters.ts';

interface BuyRecommendationsViewProps {
  data: BuyRecommendationsResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenChart: (symbol: string) => void;
}

type CategoryFilter = 'BUYABLE' | 'ALL' | BuyRecommendationItem['actionLabel'];

interface CategoryDefinition {
  id: BuyRecommendationItem['actionLabel'];
  title: string;
  colorClass: string;
  criteria: string;
  actionGuide: string;
}

const CATEGORY_GUIDE: CategoryDefinition[] = [
  {
    id: 'STRONG BUY',
    title: 'Beli Kuat',
    colorClass: 'text-emerald-400',
    criteria: 'Skor Gabungan ≥ 72, Teknikal ≥ 65, dan Tekanan Jual ≤ 35.',
    actionGuide: 'Prioritas utama untuk entry 1–3 hari dengan target TP dan Stop Loss terukur.',
  },
  {
    id: 'BUY',
    title: 'Layak Beli',
    colorClass: 'text-sky-400',
    criteria: 'Skor Gabungan ≥ 62, Teknikal ≥ 52, didukung fundamental atau berita positif.',
    actionGuide: 'Valid untuk beli bertahap mengikuti area entry yang disarankan.',
  },
  {
    id: 'ACCUMULATE',
    title: 'Cicil Beli',
    colorClass: 'text-amber-400',
    criteria: 'Skor Gabungan ≥ 55, Fundamental ≥ 65, serta sentimen media terjaga.',
    actionGuide: 'Cocok untuk akumulasi bertahap (averaging) di area support sambil menunggu breakout.',
  },
  {
    id: 'WAIT',
    title: 'Tunggu',
    colorClass: 'text-slate-300',
    criteria: 'Sinyal teknikal, valuasi, dan sentimen masih netral/konsolidasi.',
    actionGuide: 'Pantau dahulu di watchlist; belum ada dorongan beli maupun sinyal jual kuat.',
  },
  {
    id: 'AVOID',
    title: 'Hindari / Jual',
    colorClass: 'text-rose-400',
    criteria: 'Sinyal teknikal BEARISH / SELL aktif (tekanan distribusi dominan).',
    actionGuide: 'Tunda pembelian baru; amankan profit atau patuhi batas Stop Loss jika masih memegang.',
  },
];

export function BuyRecommendationsView({
  data,
  loading,
  onRefresh,
  onOpenChart,
}: BuyRecommendationsViewProps) {
  const [simpleMode, setSimpleMode] = useState<boolean>(true);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('BUYABLE');
  const [showCategoryInfo, setShowCategoryInfo] = useState<boolean>(true);
  const [capitalInput, setCapitalInput] = useState<number>(10_000_000);

  const counts = useMemo(() => {
    if (data?.categoryCounts) return data.categoryCounts;
    const all = data?.items || [];
    return {
      strongBuy: all.filter((i) => i.actionLabel === 'STRONG BUY').length,
      buy: all.filter((i) => i.actionLabel === 'BUY').length,
      accumulate: all.filter((i) => i.actionLabel === 'ACCUMULATE').length,
      wait: all.filter((i) => i.actionLabel === 'WAIT').length,
      avoid: all.filter((i) => i.actionLabel === 'AVOID').length,
    };
  }, [data]);

  const items = useMemo(() => {
    const all = data?.items || [];
    if (categoryFilter === 'ALL') return all;
    if (categoryFilter === 'BUYABLE') {
      return all.filter(
        (i) => i.actionLabel === 'STRONG BUY' || i.actionLabel === 'BUY' || i.actionLabel === 'ACCUMULATE'
      );
    }
    return all.filter((i) => i.actionLabel === categoryFilter);
  }, [data, categoryFilter]);

  const getBadgeStyle = (action: BuyRecommendationItem['actionLabel']) => {
    if (action === 'STRONG BUY')
      return 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30';
    if (action === 'BUY') return 'bg-sky-500/15 text-sky-400 border border-sky-500/30';
    if (action === 'ACCUMULATE')
      return 'bg-amber-500/15 text-amber-400 border border-amber-500/30';
    if (action === 'AVOID')
      return 'bg-rose-500/15 text-rose-400 border border-rose-500/30';
    return 'bg-slate-800 text-slate-300 border border-slate-700';
  };

  const getActionText = (action: BuyRecommendationItem['actionLabel']) => {
    if (action === 'STRONG BUY') return 'BELI KUAT';
    if (action === 'BUY') return 'LAYAK BELI';
    if (action === 'ACCUMULATE') return 'CICIL BELI';
    if (action === 'AVOID') return 'HINDARI / JUAL';
    return 'TUNGGU';
  };

  const getCountForCategory = (id: BuyRecommendationItem['actionLabel']) => {
    if (id === 'STRONG BUY') return counts.strongBuy;
    if (id === 'BUY') return counts.buy;
    if (id === 'ACCUMULATE') return counts.accumulate;
    if (id === 'WAIT') return counts.wait;
    return counts.avoid;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Saham Layak Beli · Proyeksi 3 Hari
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Klasifikasi status real-time saham BEI berdasarkan gabungan Teknikal, Fundamental, dan Berita Media terupdate.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Memperbarui...' : 'Update Data Real-Time'}</span>
        </button>
      </div>

      {/* 5-Category Status Summary Strip (Clickable Filter + Live Counts) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {CATEGORY_GUIDE.map((cat) => {
          const count = getCountForCategory(cat.id);
          const isActive = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() =>
                setCategoryFilter((prev) => (prev === cat.id ? 'BUYABLE' : cat.id))
              }
              className={`rounded-lg border p-3.5 text-left transition-colors ${
                isActive
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-slate-800 bg-[#111827] hover:border-slate-700'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-xs font-bold ${cat.colorClass}`}>{cat.title}</span>
                <span className="font-mono text-lg font-bold tabular-nums text-white">
                  {count}
                </span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-slate-400">
                {cat.criteria}
              </p>
            </button>
          );
        })}
      </div>

      {/* Category Information & Legend Panel (Collapsible) */}
      <div className="rounded-lg border border-slate-800 bg-[#111827]">
        <button
          type="button"
          onClick={() => setShowCategoryInfo((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs font-medium text-slate-200 hover:bg-[#161E2E] transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Info className="h-3.5 w-3.5 text-blue-400" />
            <span>Informasi Kriteria & Panduan Eksekusi Setiap Kategori Status</span>
          </span>
          {showCategoryInfo ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showCategoryInfo && (
          <div className="grid grid-cols-1 gap-3 border-t border-slate-800 p-4 md:grid-cols-2 xl:grid-cols-5">
            {CATEGORY_GUIDE.map((cat) => (
              <div key={cat.id} className="space-y-1 text-xs">
                <div className={`font-semibold ${cat.colorClass}`}>{cat.title}</div>
                <div className="text-[11px] text-slate-300">{cat.criteria}</div>
                <div className="text-[11px] text-slate-400">{cat.actionGuide}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#111827] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B0F17] p-0.5">
            <button
              type="button"
              onClick={() => setSimpleMode(true)}
              className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                simpleMode ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Ringkas
            </button>
            <button
              type="button"
              onClick={() => setSimpleMode(false)}
              className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                !simpleMode ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Detail Lengkap
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-md border border-slate-800 bg-[#0B0F17] p-0.5">
            {(
              [
                { id: 'BUYABLE', label: `Layak Beli (${counts.strongBuy + counts.buy + counts.accumulate})` },
                { id: 'STRONG BUY', label: `Beli Kuat (${counts.strongBuy})` },
                { id: 'BUY', label: `Layak Beli (${counts.buy})` },
                { id: 'ACCUMULATE', label: `Cicil (${counts.accumulate})` },
                { id: 'ALL', label: `Semua (${data?.items.length ?? 0})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  categoryFilter === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="sim-capital" className="text-slate-400 whitespace-nowrap">
            Modal Beli (Rp):
          </label>
          <input
            id="sim-capital"
            type="number"
            min={1_000_000}
            step={1_000_000}
            value={capitalInput}
            onChange={(e) => setCapitalInput(Math.max(1_000_000, Number(e.target.value)))}
            className="w-36 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Loading / Empty / Content */}
      {loading && !data ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-800/50" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
          Tidak ada saham pada kategori ini saat ini. Pilih kategori lain atau klik &quot;Semua&quot;.
        </div>
      ) : simpleMode ? (
        /* SIMPLE MODE: Ultra-clean, easy-to-scan table */
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#111827]">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0E131D] text-slate-400">
                <th className="px-4 py-3 font-medium">Saham</th>
                <th className="px-4 py-3 font-medium">Status Kategori</th>
                <th className="px-4 py-3 text-right font-medium">Harga Sekarang</th>
                <th className="px-4 py-3 text-right font-medium">Target Profit 3 Hari</th>
                <th className="px-4 py-3 text-right font-medium">Batas Rugi (SL)</th>
                <th className="px-4 py-3 font-medium">Alasan Teknikal, Fundamental & Media</th>
                <th className="px-4 py-3 text-right font-medium">Chart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {items.map((item) => {
                const estConsRp = Math.round(
                  (capitalInput * item.projection3d.conservativeReturnPct) / 100
                );
                const estOptRp = Math.round(
                  (capitalInput * item.projection3d.optimisticReturnPct) / 100
                );
                const topHeadline = item.media.headlines[0];

                return (
                  <tr key={item.meta.symbol} className="hover:bg-[#161E2E] transition-colors">
                    <td className="px-4 py-3.5 align-top">
                      <div className="text-sm font-bold text-white">{item.meta.ticker}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{item.meta.name}</div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${getBadgeStyle(
                          item.actionLabel
                        )}`}
                      >
                        {getActionText(item.actionLabel)}
                      </span>
                      <div className="mt-1 font-mono text-[11px] text-slate-400">
                        Skor {item.compositeScore}/100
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
                    </td>

                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums">
                      <div className="text-sm font-semibold text-emerald-400">
                        +{item.projection3d.conservativeReturnPct.toFixed(1)}% s/d +
                        {item.projection3d.optimisticReturnPct.toFixed(1)}%
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-300">
                        {formatIdr(item.projection3d.conservativeTargetPrice)} –{' '}
                        {formatIdr(item.projection3d.optimisticTargetPrice)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-emerald-400/80">
                        Est. +{formatIdr(estConsRp)} s/d +{formatIdr(estOptRp)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums">
                      <div className="font-semibold text-rose-400">
                        {formatIdr(item.projection3d.stopLossPrice)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        -{item.projection3d.maxRiskPct.toFixed(1)}%
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top max-w-md space-y-1 text-xs">
                      <div className="text-slate-300">
                        <span className="text-sky-400 font-medium">
                          Teknikal {item.technicalBullScore}/100
                        </span>
                        {' · '}
                        <span>
                          Fundamental {item.fundamental.valuationLabel} (PER{' '}
                          {item.fundamental.perTrailing !== null
                            ? `${item.fundamental.perTrailing.toFixed(1)}x`
                            : '-'}
                          {item.fundamental.roePct !== null
                            ? `, ROE ${item.fundamental.roePct.toFixed(1)}%`
                            : ''}
                          )
                        </span>
                      </div>
                      <div className="text-slate-400">
                        <span
                          className={
                            item.media.sentimentLabel === 'POSITIF'
                              ? 'text-emerald-400 font-medium'
                              : item.media.sentimentLabel === 'NEGATIF'
                                ? 'text-rose-400 font-medium'
                                : 'text-amber-400 font-medium'
                          }
                        >
                          Media {item.media.sentimentLabel}:
                        </span>{' '}
                        {topHeadline ? (
                          topHeadline.link ? (
                            <a
                              href={topHeadline.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-300 hover:text-blue-400 underline decoration-slate-700"
                            >
                              {topHeadline.title} ({topHeadline.publisher})
                            </a>
                          ) : (
                            <span>{topHeadline.title}</span>
                          )
                        ) : (
                          <span>{item.media.summary}</span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top">
                      <button
                        type="button"
                        onClick={() => onOpenChart(item.meta.symbol)}
                        className="rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500 hover:text-blue-400 whitespace-nowrap"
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
      ) : (
        /* DETAILED RESEARCH MODE */
        <div className="space-y-4">
          {items.map((item) => {
            const estConsProfit = Math.round(
              (capitalInput * item.projection3d.conservativeReturnPct) / 100
            );
            const estOptProfit = Math.round(
              (capitalInput * item.projection3d.optimisticReturnPct) / 100
            );
            const lotsAffordable = Math.max(1, Math.floor(capitalInput / (item.price * 100)));

            return (
              <div
                key={item.meta.symbol}
                className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-lg font-bold text-white">
                        {item.meta.ticker} — {item.meta.name}
                      </h3>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${getBadgeStyle(
                          item.actionLabel
                        )}`}
                      >
                        {getActionText(item.actionLabel)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>{item.meta.sector}</span>
                      <span aria-hidden="true">·</span>
                      <span>Skor Gabungan {item.compositeScore}/100</span>
                      <span aria-hidden="true">·</span>
                      <span>Teknikal {item.technicalBullScore}/100</span>
                      <span aria-hidden="true">·</span>
                      <span>Fundamental {item.fundamental.fundamentalScore}/100</span>
                      <span aria-hidden="true">·</span>
                      <span>Media {item.media.sentimentScore}/100</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-lg font-bold text-white">{formatIdr(item.price)}</div>
                      <div
                        className={`text-xs ${
                          item.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {item.changePct >= 0 ? '+' : ''}
                        {item.changePct.toFixed(2)}% hari ini
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenChart(item.meta.symbol)}
                      className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs font-medium text-slate-200 hover:border-blue-500 hover:text-blue-400 whitespace-nowrap shrink-0"
                    >
                      Analisa Chart
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-emerald-400">
                      Proyeksi Profit 3 Hari Bursa
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                      <div className="rounded bg-[#0B0F17] p-2.5 border border-slate-800">
                        <div className="text-[11px] text-slate-400 font-sans">Target Konservatif</div>
                        <div className="mt-0.5 text-sm font-semibold text-emerald-400">
                          {formatIdr(item.projection3d.conservativeTargetPrice)} (+
                          {item.projection3d.conservativeReturnPct.toFixed(2)}%)
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          +{formatIdr(estConsProfit)}
                        </div>
                      </div>

                      <div className="rounded bg-[#0B0F17] p-2.5 border border-slate-800">
                        <div className="text-[11px] text-slate-400 font-sans">Target Optimis</div>
                        <div className="mt-0.5 text-sm font-semibold text-emerald-400">
                          {formatIdr(item.projection3d.optimisticTargetPrice)} (+
                          {item.projection3d.optimisticReturnPct.toFixed(2)}%)
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          +{formatIdr(estOptProfit)}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono tabular-nums">
                      <span>
                        Entry: {formatIdr(item.entryLow)}–{formatIdr(item.entryHigh)}
                      </span>
                      <span className="text-rose-400">
                        SL: {formatIdr(item.projection3d.stopLossPrice)} (-
                        {item.projection3d.maxRiskPct.toFixed(2)}%)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Alokasi ±{lotsAffordable.toLocaleString('id-ID')} Lot · Winrate historis{' '}
                      {item.backtestWinrate.toFixed(1)}% ({item.backtestTrades} setup)
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-sky-400">Analisa Fundamental</span>
                      <span className="text-slate-300">
                        Valuasi {item.fundamental.valuationLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                      <div className="rounded bg-[#0B0F17] p-2 border border-slate-800">
                        <div className="text-[11px] text-slate-400 font-sans">PER / PBV</div>
                        <div className="mt-0.5 text-slate-100">
                          {item.fundamental.perTrailing !== null
                            ? `${item.fundamental.perTrailing.toFixed(1)}x`
                            : '-'}{' '}
                          /{' '}
                          {item.fundamental.pbv !== null
                            ? `${item.fundamental.pbv.toFixed(2)}x`
                            : '-'}
                        </div>
                      </div>
                      <div className="rounded bg-[#0B0F17] p-2 border border-slate-800">
                        <div className="text-[11px] text-slate-400 font-sans">ROE / Margin</div>
                        <div className="mt-0.5 text-slate-100">
                          {item.fundamental.roePct !== null
                            ? `${item.fundamental.roePct.toFixed(1)}%`
                            : '-'}{' '}
                          /{' '}
                          {item.fundamental.profitMarginPct !== null
                            ? `${item.fundamental.profitMarginPct.toFixed(1)}%`
                            : '-'}
                        </div>
                      </div>
                      <div className="rounded bg-[#0B0F17] p-2 border border-slate-800">
                        <div className="text-[11px] text-slate-400 font-sans">Dividen / Laba</div>
                        <div className="mt-0.5 text-slate-100">
                          {item.fundamental.dividendYieldPct !== null
                            ? `${item.fundamental.dividendYieldPct.toFixed(2)}%`
                            : '-'}{' '}
                          /{' '}
                          {item.fundamental.earningsGrowthPct !== null
                            ? `${item.fundamental.earningsGrowthPct >= 0 ? '+' : ''}${item.fundamental.earningsGrowthPct.toFixed(0)}%`
                            : '-'}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {item.fundamental.summary}
                      {item.fundamental.analystTargetPrice !== null && (
                        <span>
                          {' '}
                          Target konsensus analis:{' '}
                          <strong className="font-mono text-slate-100">
                            {formatIdr(item.fundamental.analystTargetPrice)}
                          </strong>
                          .
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-amber-400">Media & Berita Terupdate</span>
                      <span
                        className={
                          item.media.sentimentLabel === 'POSITIF'
                            ? 'text-emerald-400'
                            : item.media.sentimentLabel === 'NEGATIF'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }
                      >
                        Sentimen {item.media.sentimentLabel}
                      </span>
                    </div>
                    {item.media.headlines.length === 0 ? (
                      <p className="text-xs text-slate-400">{item.media.summary}</p>
                    ) : (
                      <ul className="space-y-2">
                        {item.media.headlines.slice(0, 3).map((hl, idx) => (
                          <li key={idx} className="text-xs leading-snug">
                            {hl.link ? (
                              <a
                                href={hl.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-start gap-1 text-slate-200 hover:text-blue-400"
                              >
                                <span>{hl.title}</span>
                                <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-60" />
                              </a>
                            ) : (
                              <span className="text-slate-200">{hl.title}</span>
                            )}
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              {hl.publisher} · {formatWibTime(hl.publishedAt, true)} ·{' '}
                              <span
                                className={
                                  hl.sentiment === 'POSITIF'
                                    ? 'text-emerald-400'
                                    : hl.sentiment === 'NEGATIF'
                                      ? 'text-rose-400'
                                      : 'text-slate-400'
                                }
                              >
                                {hl.sentiment}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
