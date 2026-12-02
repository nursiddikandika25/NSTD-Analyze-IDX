import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Menu, RefreshCw, X } from 'lucide-react';
import type {
  AlertRecord,
  BpjsBsjpResponse,
  BuyRecommendationItem,
  BuyRecommendationsResponse,
  MarketOverviewResponse,
  NotificationConfig,
  StockAnalysisResult,
  Timeframe,
} from '../server/types.ts';
import { BacktestView } from './components/BacktestView.tsx';
import { BpjsBsjpView } from './components/BpjsBsjpView.tsx';
import { BuyRecommendationsView } from './components/BuyRecommendationsView.tsx';
import { CandlestickChart } from './components/CandlestickChart.tsx';
import { LotCalculator } from './components/LotCalculator.tsx';
import { NotificationView } from './components/NotificationView.tsx';
import { ScannerView } from './components/ScannerView.tsx';
import { WatchlistSidebar } from './components/WatchlistSidebar.tsx';
import {
  formatIdr,
  formatVolumeCompact,
  formatWibTime,
  getSignalColorClasses,
  getSignalTextLabel,
  playAlertTone,
} from './utils/formatters.ts';

type ActiveTab = 'recommendations' | 'bpjs_bsjp' | 'terminal' | 'scanner' | 'notifications';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('recommendations');
  const [terminalSubView, setTerminalSubView] = useState<'chart' | 'backtest'>('chart');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BBCA.JK');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');

  const [overview, setOverview] = useState<MarketOverviewResponse | null>(null);
  const [analysis, setAnalysis] = useState<StockAnalysisResult | null>(null);
  const [research, setResearch] = useState<BuyRecommendationItem | null>(null);
  const [recommendations, setRecommendations] = useState<BuyRecommendationsResponse | null>(null);
  const [bpjsBsjp, setBpjsBsjp] = useState<BpjsBsjpResponse | null>(null);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [notifConfig, setNotifConfig] = useState<NotificationConfig | null>(null);

  const [loadingOverview, setLoadingOverview] = useState<boolean>(true);
  const [loadingAnalysis, setLoadingAnalysis] = useState<boolean>(true);
  const [loadingRecommendations, setLoadingRecommendations] = useState<boolean>(false);
  const [loadingBpjsBsjp, setLoadingBpjsBsjp] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [mobileWatchlistOpen, setMobileWatchlistOpen] = useState<boolean>(false);
  const [toastAlert, setToastAlert] = useState<AlertRecord | null>(null);

  const soundEnabledRef = useRef<boolean>(true);
  useEffect(() => {
    if (notifConfig) {
      soundEnabledRef.current = notifConfig.soundAlertEnabled;
    }
  }, [notifConfig]);

  const fetchOverview = useCallback(async (tf: Timeframe, refresh = false) => {
    try {
      const resp = await fetch(
        `/api/market/overview?timeframe=${encodeURIComponent(tf)}${refresh ? '&refresh=1' : ''}`
      );
      if (!resp.ok) throw new Error('Gagal memuat daftar pantau saham IDX');
      const data = (await resp.json()) as MarketOverviewResponse;
      setOverview(data);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal terhubung ke server');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const fetchAnalysis = useCallback(async (symbol: string, tf: Timeframe, refresh = false) => {
    setLoadingAnalysis(true);
    try {
      const resp = await fetch(
        `/api/market/analyze/${encodeURIComponent(symbol)}?timeframe=${encodeURIComponent(tf)}${
          refresh ? '&refresh=1' : ''
        }`
      );
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Gagal menganalisa emiten');
      }
      const data = (await resp.json()) as StockAnalysisResult;
      setAnalysis(data);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat analisa saham');
    } finally {
      setLoadingAnalysis(false);
    }
  }, []);

  const fetchAlertsAndConfig = useCallback(async () => {
    try {
      const [alertsResp, cfgResp] = await Promise.all([
        fetch('/api/alerts'),
        fetch('/api/notifications/config'),
      ]);
      if (alertsResp.ok) {
        const aData = (await alertsResp.json()) as { alerts: AlertRecord[] };
        setAlerts(aData.alerts);
      }
      if (cfgResp.ok) {
        const cData = (await cfgResp.json()) as NotificationConfig;
        setNotifConfig(cData);
      }
    } catch {
      // Non-blocking initialization
    }
  }, []);

  const fetchResearch = useCallback(async (symbol: string) => {
    try {
      const resp = await fetch(`/api/market/research/${encodeURIComponent(symbol)}`);
      if (resp.ok) {
        const data = (await resp.json()) as BuyRecommendationItem | null;
        setResearch(data);
      }
    } catch {
      // Optional research enrichment
    }
  }, []);

  const fetchRecommendations = useCallback(async () => {
    setLoadingRecommendations(true);
    try {
      const resp = await fetch('/api/recommendations/buy-3d');
      if (resp.ok) {
        const data = (await resp.json()) as BuyRecommendationsResponse;
        setRecommendations(data);
      }
    } catch {
      setErrorMsg('Gagal memuat rekomendasi beli 3 hari');
    } finally {
      setLoadingRecommendations(false);
    }
  }, []);

  const fetchBpjsBsjp = useCallback(async () => {
    setLoadingBpjsBsjp(true);
    try {
      const resp = await fetch('/api/strategies/bpjs-bsjp');
      if (resp.ok) {
        const data = (await resp.json()) as BpjsBsjpResponse;
        setBpjsBsjp(data);
      }
    } catch {
      setErrorMsg('Gagal memuat analisa BPJS dan BSJP');
    } finally {
      setLoadingBpjsBsjp(false);
    }
  }, []);

  // Initial load & symbol/timeframe synchronization
  useEffect(() => {
    fetchOverview(timeframe, false);
  }, [fetchOverview, timeframe]);

  useEffect(() => {
    fetchAnalysis(selectedSymbol, timeframe, false);
  }, [fetchAnalysis, selectedSymbol, timeframe]);

  useEffect(() => {
    fetchResearch(selectedSymbol);
  }, [fetchResearch, selectedSymbol]);

  useEffect(() => {
    if (activeTab === 'recommendations' && !recommendations && !loadingRecommendations) {
      fetchRecommendations();
    }
  }, [activeTab, recommendations, loadingRecommendations, fetchRecommendations]);

  useEffect(() => {
    if (activeTab === 'bpjs_bsjp' && !bpjsBsjp && !loadingBpjsBsjp) {
      fetchBpjsBsjp();
    }
  }, [activeTab, bpjsBsjp, loadingBpjsBsjp, fetchBpjsBsjp]);

  useEffect(() => {
    fetchAlertsAndConfig();
  }, [fetchAlertsAndConfig]);

  // Real-time WebSocket stream with auto-reconnect
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);

      ws.onopen = () => {
        if (!unmounted) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            payload: unknown;
          };

          if (msg.type === 'market:overview') {
            setOverview(msg.payload as MarketOverviewResponse);
            fetchRecommendations();
            fetchBpjsBsjp();
          } else if (msg.type === 'alert:triggered') {
            const incoming = msg.payload as AlertRecord;
            setAlerts((prev) => {
              if (prev.some((a) => a.id === incoming.id)) return prev;
              return [incoming, ...prev].slice(0, 120);
            });
            setToastAlert(incoming);
            if (soundEnabledRef.current) {
              playAlertTone(incoming.action.includes('BUY'));
            }
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(`${incoming.action} · ${incoming.ticker}`, {
                body: `Harga ${formatIdr(incoming.price)} · Skor ${incoming.confluenceScore}/100 · TP1 ${formatIdr(incoming.tp1)}`,
              });
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, 4000);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const handleRunScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const resp = await fetch('/api/scanner/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timeframe }),
      });
      const data = (await resp.json()) as {
        overview?: MarketOverviewResponse;
        triggered?: AlertRecord[];
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'Gagal memindai pasar');
      if (data.overview) setOverview(data.overview);
      if (data.triggered && data.triggered.length > 0) {
        setAlerts((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const fresh = data.triggered!.filter((t) => !existingIds.has(t.id));
          return [...fresh, ...prev].slice(0, 120);
        });
        setToastAlert(data.triggered[0]);
      }
      await Promise.all([
        fetchAnalysis(selectedSymbol, timeframe, true),
        fetchRecommendations(),
        fetchBpjsBsjp(),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindai pasar');
    } finally {
      setScanning(false);
    }
  };

  const handleAddSymbol = async (rawSymbol: string) => {
    const resp = await fetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol: rawSymbol }),
    });
    const data = (await resp.json()) as { added?: string; error?: string };
    if (!resp.ok) throw new Error(data.error || 'Kode saham tidak ditemukan');
    if (data.added) {
      setSelectedSymbol(data.added);
    }
    await fetchOverview(timeframe, false);
  };

  const handleRemoveSymbol = async (symbol: string) => {
    const resp = await fetch(`/api/watchlist/${encodeURIComponent(symbol)}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      await fetchOverview(timeframe, false);
    }
  };

  const handleSaveConfig = async (patch: Partial<NotificationConfig>) => {
    const resp = await fetch('/api/notifications/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = (await resp.json()) as NotificationConfig & { error?: string };
    if (!resp.ok) throw new Error(data.error || 'Gagal menyimpan konfigurasi');
    setNotifConfig(data);
    return data;
  };

  const handleSendTest = async (telegramChatId: string, alertEmail: string) => {
    const resp = await fetch('/api/notifications/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telegramChatId, alertEmail }),
    });
    const data = (await resp.json()) as AlertRecord & { error?: string };
    if (!resp.ok) throw new Error(data.error || 'Gagal mengirim uji notifikasi');
    setAlerts((prev) => [data, ...prev].slice(0, 120));
    return data;
  };

  const isIndex = analysis?.meta.symbol === '^JKSE';
  const sigColors = analysis
    ? getSignalColorClasses(analysis.tradePlan.action)
    : getSignalColorClasses('NEUTRAL');

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F17] text-slate-100">
      {/* 3-Zone Top Header Bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-8 border-b border-slate-800 bg-[#0B0F17]/95 backdrop-blur px-4 py-3 lg:px-6">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileWatchlistOpen(true)}
            aria-label="Buka daftar saham"
            className="rounded-md border border-slate-800 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <a
            href="#terminal"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('terminal');
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            NSTD Analyze IDX
          </a>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'recommendations', label: 'Rekomendasi 3H' },
              { id: 'bpjs_bsjp', label: 'BPJS & BSJP' },
              { id: 'terminal', label: 'Terminal' },
              { id: 'scanner', label: 'Screener Sinyal' },
              { id: 'notifications', label: 'Notifikasi' },
            ] as const
          ).map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setActiveTab(nav.id)}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                activeTab === nav.id
                  ? 'border-blue-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleRunScan}
            disabled={scanning}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Memindai...' : 'Pindai Pasar'}</span>
          </button>
        </div>
      </header>

      {/* Mobile Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-800 bg-[#0E131D] px-4 py-2 md:hidden">
        {(
          [
            { id: 'recommendations', label: 'Rekomendasi 3H' },
            { id: 'bpjs_bsjp', label: 'BPJS & BSJP' },
            { id: 'terminal', label: 'Terminal' },
            { id: 'scanner', label: 'Screener' },
            { id: 'notifications', label: 'Notifikasi' },
          ] as const
        ).map((nav) => (
          <button
            key={nav.id}
            type="button"
            onClick={() => setActiveTab(nav.id)}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
              activeTab === nav.id
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {nav.label}
          </button>
        ))}
      </div>

      {/* Main Workspace Layout: Watchlist Sidebar + Primary Viewport */}
      <div className="flex flex-1 min-h-0">
        <WatchlistSidebar
          ihsg={overview?.ihsg ?? null}
          stocks={overview?.stocks ?? []}
          selectedSymbol={selectedSymbol}
          onSelectSymbol={(sym) => {
            setSelectedSymbol(sym);
            if (activeTab === 'scanner' || activeTab === 'notifications') {
              setActiveTab('terminal');
            }
          }}
          onAddSymbol={handleAddSymbol}
          onRemoveSymbol={handleRemoveSymbol}
          loading={loadingOverview}
          mobileOpen={mobileWatchlistOpen}
          onCloseMobile={() => setMobileWatchlistOpen(false)}
        />

        <main className="min-w-0 flex-1 overflow-y-auto p-4 lg:p-6">
          {/* Context Metadata Strip */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-2">
              <span>{overview?.marketSession || 'Bursa Efek Indonesia (BEI)'}</span>
              <span aria-hidden="true">·</span>
              <span>
                Feed:{' '}
                {analysis?.quote.source === 'SIMULATED_FALLBACK'
                  ? 'Mode Fallback Lokal (Upstream Tidak Terjangkau)'
                  : 'Data Real-Time Bursa Efek (.JK)'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{wsConnected ? 'Aliran Live Terhubung' : 'Sinkronisasi REST'}</span>
            </div>
            {overview?.lastScannedAt && (
              <div className="font-mono tabular-nums text-slate-400">
                Pemindaian terakhir {formatWibTime(overview.lastScannedAt)}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-rose-200 hover:text-white"
              >
                Tutup
              </button>
            </div>
          )}

          {activeTab === 'terminal' && (
            <div className="space-y-6">
              {/* Terminal Sub-View Toggle (Chart & Analisa vs Backtest 90%) */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#111827] p-0.5">
                  <button
                    type="button"
                    onClick={() => setTerminalSubView('chart')}
                    className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                      terminalSubView === 'chart'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Chart & Analisa 6 Pilar
                  </button>
                  <button
                    type="button"
                    onClick={() => setTerminalSubView('backtest')}
                    className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                      terminalSubView === 'backtest'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Verifikasi Backtest 90%
                  </button>
                </div>
              </div>

              {terminalSubView === 'backtest' ? (
                <BacktestView analysis={analysis} loading={loadingAnalysis} />
              ) : (
                <>
              {/* Selected Stock Title & Clean Unboxed Metadata */}
              {analysis ? (
                <>
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                        {analysis.meta.ticker} — {analysis.meta.name}
                      </h1>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>{analysis.meta.sector}</span>
                        <span aria-hidden="true">·</span>
                        <span>{analysis.meta.indexTag}</span>
                        <span aria-hidden="true">·</span>
                        <span>Timeframe {analysis.timeframe}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Volume {formatVolumeCompact(analysis.quote.volume)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums">
                      <div className="text-2xl font-bold text-white">
                        {formatIdr(analysis.quote.price, isIndex)}
                      </div>
                      <div
                        className={`text-xs font-medium ${
                          analysis.quote.change >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {analysis.quote.change >= 0 ? '+' : ''}
                        {formatIdr(analysis.quote.change, isIndex)} (
                        {analysis.quote.changePct >= 0 ? '+' : ''}
                        {analysis.quote.changePct.toFixed(2)}%)
                      </div>
                    </div>
                  </div>

                  {/* 4-Column Summary KPI Row */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
                      <div className="text-xs text-slate-400">Sinyal & Konfluensi</div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className={`text-lg font-bold ${sigColors.text}`}>
                          {getSignalTextLabel(analysis.tradePlan.action)}
                        </span>
                        <span className="font-mono text-sm font-semibold tabular-nums text-slate-200">
                          {analysis.tradePlan.confluenceScore}/100
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-400">
                        Bull {analysis.tradePlan.bullishScore} · Bear {analysis.tradePlan.bearishScore}
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
                      <div className="text-xs text-slate-400">Winrate Backtest Strategi</div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span
                          className={`font-mono text-lg font-bold tabular-nums ${
                            analysis.backtest.winrate >= 90
                              ? 'text-emerald-400'
                              : analysis.backtest.winrate >= 75
                                ? 'text-sky-400'
                                : 'text-amber-400'
                          }`}
                        >
                          {analysis.backtest.winrate.toFixed(1)}%
                        </span>
                        <span className="font-mono text-xs tabular-nums text-slate-300">
                          PF {analysis.backtest.profitFactor.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-xs tabular-nums text-slate-400">
                        {analysis.backtest.wins} Menang / {analysis.backtest.totalTrades} Setup A+
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
                      <div className="text-xs text-slate-400">Area Entry & Target Profit</div>
                      <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                        {formatIdr(analysis.tradePlan.entryLow, isIndex)} –{' '}
                        {formatIdr(analysis.tradePlan.entryHigh, isIndex)}
                      </div>
                      <div className="mt-1 font-mono text-xs tabular-nums text-emerald-400">
                        TP1 {formatIdr(analysis.tradePlan.tp1, isIndex)} · TP2{' '}
                        {formatIdr(analysis.tradePlan.tp2, isIndex)}
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
                      <div className="text-xs text-slate-400">Batas Stop Loss & R:R</div>
                      <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-rose-400">
                        {formatIdr(analysis.tradePlan.stopLoss, isIndex)}
                      </div>
                      <div className="mt-1 font-mono text-xs tabular-nums text-slate-400">
                        R:R 1:{analysis.tradePlan.riskReward1.toFixed(2)} / 1:
                        {analysis.tradePlan.riskReward2.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Multi-Pane Candlestick Chart */}
                  <CandlestickChart
                    ticker={analysis.meta.ticker}
                    isIndex={isIndex}
                    timeframe={timeframe}
                    onTimeframeChange={(tf) => setTimeframe(tf)}
                    candles={analysis.candles}
                    indicators={analysis.indicators}
                    markers={analysis.markers}
                    tradePlan={analysis.tradePlan}
                  />

                  {/* Institutional Reasoning Summary */}
                  <div className="rounded-lg border border-slate-800 bg-[#111827] px-5 py-4">
                    <div className="text-xs font-medium text-slate-400">
                      Kesimpulan Eksekusi Profesional Trader
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-slate-200">
                      {analysis.tradePlan.summaryReason}
                    </p>
                  </div>

                  {/* 6-Pillar Institutional Confluence Grid */}
                  <div>
                    <div className="mb-3 flex items-baseline justify-between gap-2">
                      <h2 className="text-base font-semibold text-slate-100">
                        Analisa Konfluensi 6 Pilar Institusional
                      </h2>
                      <span className="text-xs text-slate-400">
                        Support {formatIdr(analysis.tradePlan.supportLevel, isIndex)} · Resistance{' '}
                        {formatIdr(analysis.tradePlan.resistanceLevel, isIndex)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {analysis.pillars.map((pillar) => {
                        const statusColor =
                          pillar.status === 'BULLISH'
                            ? 'text-emerald-400'
                            : pillar.status === 'BEARISH'
                              ? 'text-rose-400'
                              : 'text-amber-400';
                        const statusText =
                          pillar.status === 'BULLISH'
                            ? 'Bullish'
                            : pillar.status === 'BEARISH'
                              ? 'Bearish'
                              : 'Netral';
                        return (
                          <div
                            key={pillar.id}
                            className="rounded-lg border border-slate-800 bg-[#111827] p-4"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-semibold text-slate-100">
                                {pillar.title}
                              </h3>
                              <span className={`text-xs font-semibold shrink-0 ${statusColor}`}>
                                {statusText}
                              </span>
                            </div>
                            <div className="mt-1 font-mono text-xs tabular-nums text-slate-400">
                              {pillar.metricLabel}
                            </div>
                            <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                              {pillar.explanation}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fundamental, Media Sentiment & 3-Day Profit Projection Panel */}
                  {research && research.meta.symbol === analysis.meta.symbol && (
                    <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-3">
                        <h2 className="text-base font-semibold text-slate-100">
                          Analisa Fundamental, Media Terupdate & Proyeksi 3 Hari ({analysis.meta.ticker})
                        </h2>
                        <span className="text-xs text-slate-400">
                          Skor Gabungan {research.compositeScore}/100 · {research.projection3d.probabilityLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-emerald-400">
                            Proyeksi Profit 3 Hari Bursa
                          </div>
                          <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                            <div className="rounded border border-slate-800 bg-[#0B0F17] p-2.5">
                              <div className="font-sans text-[11px] text-slate-400">Konservatif</div>
                              <div className="mt-0.5 text-sm font-semibold text-emerald-400">
                                {formatIdr(research.projection3d.conservativeTargetPrice, isIndex)} (+
                                {research.projection3d.conservativeReturnPct.toFixed(2)}%)
                              </div>
                            </div>
                            <div className="rounded border border-slate-800 bg-[#0B0F17] p-2.5">
                              <div className="font-sans text-[11px] text-slate-400">Optimis</div>
                              <div className="mt-0.5 text-sm font-semibold text-emerald-400">
                                {formatIdr(research.projection3d.optimisticTargetPrice, isIndex)} (+
                                {research.projection3d.optimisticReturnPct.toFixed(2)}%)
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-sky-400">
                            Fundamental ({research.fundamental.valuationLabel} · Skor{' '}
                            {research.fundamental.fundamentalScore}/100)
                          </div>
                          <p className="text-xs leading-relaxed text-slate-300">
                            {research.fundamental.summary}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-amber-400">
                            Berita Media ({research.media.sentimentLabel} · Skor{' '}
                            {research.media.sentimentScore}/100)
                          </div>
                          {research.media.headlines.length > 0 ? (
                            <ul className="space-y-1.5 text-xs">
                              {research.media.headlines.slice(0, 2).map((hl, i) => (
                                <li key={i}>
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
                                  <div className="text-[11px] text-slate-400">{hl.publisher}</div>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-400">{research.media.summary}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Lot & Risk Management Calculator */}
                  <LotCalculator
                    ticker={analysis.meta.ticker}
                    currentPrice={analysis.quote.price}
                    tradePlan={analysis.tradePlan}
                    isIndex={isIndex}
                  />
                </>
              ) : loadingAnalysis ? (
                <div className="space-y-4">
                  <div className="h-16 animate-pulse rounded-lg bg-slate-800/50" />
                  <div className="grid grid-cols-4 gap-4">
                    <div className="h-24 animate-pulse rounded-lg bg-slate-800/50" />
                    <div className="h-24 animate-pulse rounded-lg bg-slate-800/50" />
                    <div className="h-24 animate-pulse rounded-lg bg-slate-800/50" />
                    <div className="h-24 animate-pulse rounded-lg bg-slate-800/50" />
                  </div>
                  <div className="h-96 animate-pulse rounded-lg bg-slate-800/50" />
                </div>
              ) : null}
                </>
              )}
            </div>
          )}

          {activeTab === 'recommendations' && (
            <BuyRecommendationsView
              data={recommendations}
              loading={loadingRecommendations}
              onRefresh={fetchRecommendations}
              onOpenChart={(symbol) => {
                setSelectedSymbol(symbol);
                setTerminalSubView('chart');
                setActiveTab('terminal');
              }}
            />
          )}

          {activeTab === 'bpjs_bsjp' && (
            <BpjsBsjpView
              data={bpjsBsjp}
              loading={loadingBpjsBsjp}
              onRefresh={fetchBpjsBsjp}
              onOpenChart={(symbol) => {
                setSelectedSymbol(symbol);
                setTimeframe('15m');
                setTerminalSubView('chart');
                setActiveTab('terminal');
              }}
            />
          )}

          {activeTab === 'scanner' && (
            <ScannerView
              stocks={overview?.stocks ?? []}
              alerts={alerts}
              scanning={scanning}
              onRunScan={handleRunScan}
              onSelectForChart={(symbol) => {
                setSelectedSymbol(symbol);
                setTerminalSubView('chart');
                setActiveTab('terminal');
              }}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationView
              config={notifConfig}
              alerts={alerts}
              onSaveConfig={handleSaveConfig}
              onSendTest={handleSendTest}
            />
          )}
        </main>
      </div>

      {/* Non-Blocking Live Alert Toast */}
      {toastAlert && (
        <div className="fixed bottom-4 right-4 z-50 w-full max-w-sm rounded-lg border border-slate-700 bg-[#111827] p-4 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-slate-400">Peringatan Sinyal Real-Time</div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="text-sm font-bold text-white">{toastAlert.ticker}</span>
                <span
                  className={`text-xs font-semibold ${
                    getSignalColorClasses(toastAlert.action).text
                  }`}
                >
                  {getSignalTextLabel(toastAlert.action)}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-200">
                  {formatIdr(toastAlert.price)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToastAlert(null)}
              aria-label="Tutup notifikasi"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-300">{toastAlert.reason}</p>
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              TP1 {formatIdr(toastAlert.tp1)} · SL {formatIdr(toastAlert.stopLoss)}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedSymbol(toastAlert.symbol);
                setActiveTab('terminal');
                setToastAlert(null);
              }}
              className="font-medium text-blue-400 hover:text-blue-300"
            >
              Lihat Chart
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
