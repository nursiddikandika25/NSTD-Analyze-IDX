import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import type { StockSummaryItem } from '../../server/types.ts';
import {
  formatPriceCompact,
  getSignalColorClasses,
  getSignalTextLabel,
} from '../utils/formatters.ts';

interface WatchlistSidebarProps {
  ihsg: StockSummaryItem | null;
  stocks: StockSummaryItem[];
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  onAddSymbol: (symbol: string) => Promise<void>;
  onRemoveSymbol: (symbol: string) => Promise<void>;
  loading: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

type WatchFilter = 'ALL' | 'BUY' | 'SELL' | 'WIN90';

export function WatchlistSidebar({
  ihsg,
  stocks,
  selectedSymbol,
  onSelectSymbol,
  onAddSymbol,
  onRemoveSymbol,
  loading,
  mobileOpen,
  onCloseMobile,
}: WatchlistSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<WatchFilter>('ALL');
  const [newTicker, setNewTicker] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const filteredStocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stocks.filter((item) => {
      if (q) {
        const match =
          item.meta.ticker.toLowerCase().includes(q) ||
          item.meta.name.toLowerCase().includes(q) ||
          item.meta.sector.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (filter === 'BUY') {
        return item.tradePlan.action === 'BUY' || item.tradePlan.action === 'STRONG BUY';
      }
      if (filter === 'SELL') {
        return item.tradePlan.action === 'SELL' || item.tradePlan.action === 'STRONG SELL';
      }
      if (filter === 'WIN90') {
        return item.backtestWinrate >= 90 && item.backtestTrades >= 2;
      }
      return true;
    });
  }, [stocks, searchQuery, filter]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicker.trim() || adding) return;
    setAdding(true);
    setAddError(null);
    try {
      await onAddSymbol(newTicker.trim());
      setNewTicker('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Gagal menambah emiten');
    } finally {
      setAdding(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0E131D] border-r border-slate-800">
      {/* IHSG Benchmark Row */}
      <div className="border-b border-slate-800 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">Indeks Acuan BEI</span>
          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Tutup daftar pantau"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {ihsg ? (
          <button
            type="button"
            onClick={() => {
              onSelectSymbol(ihsg.meta.symbol);
              onCloseMobile();
            }}
            className={`mt-2 flex w-full items-center justify-between rounded-md border px-3 py-2 text-left transition-colors ${
              selectedSymbol === ihsg.meta.symbol
                ? 'border-blue-500/60 bg-blue-500/10'
                : 'border-slate-800 bg-[#111827] hover:border-slate-700'
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-slate-100">IHSG</div>
              <div className="text-xs text-slate-400">Komposit Jakarta</div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-sm font-semibold text-slate-100">
                {formatPriceCompact(ihsg.quote.price, true)}
              </div>
              <div
                className={`text-xs ${
                  ihsg.quote.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {ihsg.quote.changePct >= 0 ? '+' : ''}
                {ihsg.quote.changePct.toFixed(2)}%
              </div>
            </div>
          </button>
        ) : (
          <div className="mt-2 h-14 animate-pulse rounded-md bg-slate-800/60" />
        )}
      </div>

      {/* Add Ticker + Search + Filter */}
      <div className="space-y-2.5 border-b border-slate-800 p-3">
        <form onSubmit={handleAddSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={newTicker}
            onChange={(e) => setNewTicker(e.target.value.toUpperCase())}
            placeholder="Tambah emiten (mis. ACES)"
            maxLength={8}
            className="min-w-0 flex-1 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding || !newTicker.trim()}
            aria-label="Tambah saham ke watchlist"
            className="inline-flex items-center justify-center rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </form>
        {addError && <p className="text-xs text-rose-400">{addError}</p>}

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari saham IDX..."
            className="w-full rounded-md border border-slate-800 bg-[#0B0F17] py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-md bg-[#0B0F17] p-0.5 border border-slate-800">
          {(
            [
              { id: 'ALL', label: 'Semua' },
              { id: 'BUY', label: 'Beli' },
              { id: 'SELL', label: 'Jual' },
              { id: 'WIN90', label: '≥90%' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`whitespace-nowrap shrink-0 rounded py-1 text-[11px] font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Watchlist Items */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
        {loading && stocks.length === 0 ? (
          Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="px-3.5 py-3">
              <div className="h-4 w-24 animate-pulse rounded bg-slate-800" />
              <div className="mt-1.5 h-3 w-36 animate-pulse rounded bg-slate-800/60" />
            </div>
          ))
        ) : filteredStocks.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Tidak ada emiten yang cocok dengan filter saat ini.
          </div>
        ) : (
          filteredStocks.map((item) => {
            const isSelected = selectedSymbol === item.meta.symbol;
            const sigStyle = getSignalColorClasses(item.tradePlan.action);
            return (
              <div
                key={item.meta.symbol}
                className={`group flex items-center justify-between gap-2 px-3.5 py-2.5 transition-colors ${
                  isSelected ? 'bg-blue-600/10' : 'hover:bg-[#131A26]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectSymbol(item.meta.symbol);
                    onCloseMobile();
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        isSelected ? 'text-blue-400' : 'text-slate-100'
                      }`}
                    >
                      {item.meta.ticker}
                    </span>
                    <span className={`text-[11px] font-medium ${sigStyle.text}`}>
                      {getSignalTextLabel(item.tradePlan.action)}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-400">
                    Skor {item.tradePlan.confluenceScore} · WR {item.backtestWinrate.toFixed(0)}%
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-xs font-semibold text-slate-100">
                      {formatPriceCompact(item.quote.price)}
                    </div>
                    <div
                      className={`text-[11px] ${
                        item.quote.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {item.quote.changePct >= 0 ? '+' : ''}
                      {item.quote.changePct.toFixed(2)}%
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Hapus ${item.meta.ticker}`}
                    onClick={() => onRemoveSymbol(item.meta.symbol)}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 transition-opacity"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-[272px] shrink-0 lg:block">{sidebarContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 max-w-[85vw] h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
        </div>
      )}
    </>
  );
}
