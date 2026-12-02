import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { analyzeMarketData } from './server/analysis.ts';
import {
  getIdxMarketSessionLabel,
  IHSG_META,
  isValidIdxSymbol,
  normalizeIdxSymbol,
} from './server/idxCatalog.ts';
import { generateBpjsBsjpAnalysis } from './server/intradayStrategies.ts';
import { fetchIdxMarketData } from './server/marketData.ts';
import { generateBuyRecommendations } from './server/recommendations.ts';
import {
  dispatchAllNotificationChannels,
  sendEmailAlert,
  sendTelegramAlert,
} from './server/notifications.ts';
import {
  addToWatchlist,
  canTriggerAlert,
  getAlerts,
  getNotificationConfig,
  getWatchlist,
  recordAlert,
  removeFromWatchlist,
  updateNotificationConfig,
} from './server/storage.ts';
import type {
  AlertRecord,
  MarketOverviewResponse,
  StockAnalysisResult,
  StockSummaryItem,
  Timeframe,
} from './server/types.ts';

const PORT = 3000;
const VALID_TIMEFRAMES: Timeframe[] = ['15m', '1h', '1d', '1wk'];

function parseTimeframe(raw: unknown): Timeframe {
  if (typeof raw === 'string' && VALID_TIMEFRAMES.includes(raw as Timeframe)) {
    return raw as Timeframe;
  }
  return '15m';
}

function toSummaryItem(analysis: StockAnalysisResult): StockSummaryItem {
  const lastInd = analysis.indicators[analysis.indicators.length - 1];
  const avgVol = Math.max(1, analysis.quote.avgVolume || 1);
  const volRatio = Math.round((analysis.quote.volume / avgVol) * 100) / 100;

  return {
    meta: analysis.meta,
    quote: analysis.quote,
    tradePlan: analysis.tradePlan,
    backtestWinrate: analysis.backtest.winrate,
    backtestTrades: analysis.backtest.totalTrades,
    profitFactor: analysis.backtest.profitFactor,
    rsi14: lastInd?.rsi14 !== null && lastInd?.rsi14 !== undefined ? Math.round(lastInd.rsi14 * 10) / 10 : null,
    volumeRatio: volRatio,
  };
}

async function mapInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const chunkResults = await Promise.all(chunk.map(fn));
    results.push(...chunkResults);
  }
  return results;
}

async function buildMarketOverview(
  timeframe: Timeframe,
  forceRefresh = false
): Promise<{ overview: MarketOverviewResponse; analyses: StockAnalysisResult[] }> {
  const symbols = getWatchlist();
  const ihsgPromise = fetchIdxMarketData(IHSG_META.symbol, timeframe, forceRefresh)
    .then((m) => toSummaryItem(analyzeMarketData(m, timeframe)))
    .catch(() => null);

  const analyses = await mapInBatches(symbols, 5, async (sym) => {
    const market = await fetchIdxMarketData(sym, timeframe, forceRefresh);
    return analyzeMarketData(market, timeframe);
  });

  const ihsg = await ihsgPromise;

  return {
    overview: {
      ihsg,
      stocks: analyses.map(toSummaryItem),
      timeframe,
      lastScannedAt: new Date().toISOString(),
      marketSession: getIdxMarketSessionLabel(),
    },
    analyses,
  };
}

function matchesNotificationRule(analysis: StockAnalysisResult): boolean {
  const cfg = getNotificationConfig();
  const action = analysis.tradePlan.action;
  if (action === 'NEUTRAL') return false;

  const isBuy = action === 'BUY' || action === 'STRONG BUY';
  const isSell = action === 'SELL' || action === 'STRONG SELL';

  if (cfg.signalFilter === 'BUY_ONLY' && !isBuy) return false;
  if (cfg.signalFilter === 'SELL_ONLY' && !isSell) return false;
  if (analysis.tradePlan.confluenceScore < cfg.minConfluenceScore) return false;
  if (analysis.backtest.totalTrades >= 2 && analysis.backtest.winrate < cfg.minWinratePct) {
    return false;
  }

  return canTriggerAlert(analysis.meta.symbol, action, cfg.cooldownMinutes);
}

async function evaluateAndDispatchAlerts(
  analyses: StockAnalysisResult[],
  broadcast: (msg: unknown) => void
): Promise<AlertRecord[]> {
  const triggered: AlertRecord[] = [];

  for (const item of analyses) {
    if (!matchesNotificationRule(item)) continue;

    const draft: AlertRecord = {
      id: `alt-${Date.now()}-${item.meta.ticker}`,
      symbol: item.meta.symbol,
      ticker: item.meta.ticker,
      name: item.meta.name,
      action: item.tradePlan.action,
      price: item.quote.price,
      confluenceScore: item.tradePlan.confluenceScore,
      winrate: item.backtest.winrate,
      entryLow: item.tradePlan.entryLow,
      entryHigh: item.tradePlan.entryHigh,
      tp1: item.tradePlan.tp1,
      tp2: item.tradePlan.tp2,
      stopLoss: item.tradePlan.stopLoss,
      timeframe: item.timeframe,
      reason: item.tradePlan.summaryReason,
      triggeredAt: new Date().toISOString(),
      channels: {
        dashboard: true,
        telegram: { sent: false, detail: 'Memproses' },
        email: { sent: false, detail: 'Memproses' },
      },
    };

    const delivered = await dispatchAllNotificationChannels(draft);
    recordAlert(delivered);
    triggered.push(delivered);
    broadcast({ type: 'alert:triggered', payload: delivered });
  }

  return triggered;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const broadcast = (data: unknown) => {
    const raw = JSON.stringify(data);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  };

  let activeTimeframe: Timeframe = '15m';
  let isScanning = false;

  wss.on('connection', async (ws) => {
    ws.send(
      JSON.stringify({
        type: 'connection:ready',
        payload: { connectedAt: new Date().toISOString(), timeframe: activeTimeframe },
      })
    );
    try {
      const { overview } = await buildMarketOverview(activeTimeframe, false);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'market:overview', payload: overview }));
      }
    } catch {
      // Initial sync error handled silently; client also fetches via REST
    }
  });

  // REST API Endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/market/overview', async (req, res) => {
    try {
      const tf = parseTimeframe(req.query.timeframe);
      activeTimeframe = tf;
      const force = req.query.refresh === '1';
      const { overview } = await buildMarketOverview(tf, force);
      res.json(overview);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memuat ringkasan pasar IDX',
      });
    }
  });

  app.get('/api/market/analyze/:symbol', async (req, res) => {
    try {
      const symbol = normalizeIdxSymbol(req.params.symbol || '');
      if (!isValidIdxSymbol(symbol)) {
        res.status(400).json({ error: 'Kode saham IDX tidak valid (contoh: BBCA atau BBCA.JK)' });
        return;
      }
      const tf = parseTimeframe(req.query.timeframe);
      const force = req.query.refresh === '1';
      const market = await fetchIdxMarketData(symbol, tf, force);
      const analysis = analyzeMarketData(market, tf);
      res.json(analysis);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menganalisa saham',
      });
    }
  });

  app.get('/api/market/research/:symbol', async (req, res) => {
    try {
      const symbol = normalizeIdxSymbol(req.params.symbol || '');
      if (!isValidIdxSymbol(symbol)) {
        res.status(400).json({ error: 'Kode saham IDX tidak valid' });
        return;
      }
      const result = await generateBuyRecommendations(symbol);
      res.json(result.items[0] || null);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memuat riset fundamental & media',
      });
    }
  });

  app.get('/api/recommendations/buy-3d', async (_req, res) => {
    try {
      const result = await generateBuyRecommendations();
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menyusun rekomendasi beli 3 hari',
      });
    }
  });

  app.get('/api/strategies/bpjs-bsjp', async (_req, res) => {
    try {
      const result = await generateBpjsBsjpAnalysis();
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memuat analisa BPJS dan BSJP',
      });
    }
  });

  app.post('/api/watchlist', async (req, res) => {
    try {
      const rawSymbol = typeof req.body?.symbol === 'string' ? req.body.symbol : '';
      const symbol = normalizeIdxSymbol(rawSymbol);
      if (!isValidIdxSymbol(symbol) || symbol === '^JKSE') {
        res.status(400).json({ error: 'Kode saham harus 4 huruf IDX (contoh: ACES atau BRIS.JK)' });
        return;
      }
      // Verify ticker resolves data before adding
      await fetchIdxMarketData(symbol, activeTimeframe, false);
      const list = addToWatchlist(symbol);
      const { overview } = await buildMarketOverview(activeTimeframe, false);
      broadcast({ type: 'market:overview', payload: overview });
      res.json({ watchlist: list, added: symbol });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menambahkan saham ke watchlist',
      });
    }
  });

  app.delete('/api/watchlist/:symbol', async (req, res) => {
    try {
      const symbol = normalizeIdxSymbol(req.params.symbol || '');
      if (!isValidIdxSymbol(symbol)) {
        res.status(400).json({ error: 'Kode saham tidak valid' });
        return;
      }
      const list = removeFromWatchlist(symbol);
      const { overview } = await buildMarketOverview(activeTimeframe, false);
      broadcast({ type: 'market:overview', payload: overview });
      res.json({ watchlist: list });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus saham',
      });
    }
  });

  app.post('/api/scanner/run', async (req, res) => {
    if (isScanning) {
      res.status(409).json({ error: 'Pemindaian sedang berjalan, harap tunggu sebentar.' });
      return;
    }
    isScanning = true;
    try {
      const tf = parseTimeframe(req.body?.timeframe || activeTimeframe);
      activeTimeframe = tf;
      const { overview, analyses } = await buildMarketOverview(tf, true);
      const triggered = await evaluateAndDispatchAlerts(analyses, broadcast);
      broadcast({ type: 'market:overview', payload: overview });
      res.json({
        overview,
        triggeredCount: triggered.length,
        triggered,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memindai pasar',
      });
    } finally {
      isScanning = false;
    }
  });

  app.get('/api/alerts', (_req, res) => {
    res.json({ alerts: getAlerts() });
  });

  app.get('/api/notifications/config', (_req, res) => {
    res.json(getNotificationConfig());
  });

  app.put('/api/notifications/config', (req, res) => {
    try {
      const updated = updateNotificationConfig(req.body || {});
      res.json(updated);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Konfigurasi tidak valid',
      });
    }
  });

  app.post('/api/notifications/test', async (req, res) => {
    try {
      const telegramChatId =
        typeof req.body?.telegramChatId === 'string' ? req.body.telegramChatId.trim() : undefined;
      const alertEmail =
        typeof req.body?.alertEmail === 'string' ? req.body.alertEmail.trim() : undefined;

      const testAlert: AlertRecord = {
        id: `test-${Date.now()}`,
        symbol: 'BBCA.JK',
        ticker: 'BBCA',
        name: 'Bank Central Asia Tbk',
        action: 'STRONG BUY',
        price: 9950,
        confluenceScore: 91,
        winrate: 91.7,
        entryLow: 9900,
        entryHigh: 9975,
        tp1: 10200,
        tp2: 10475,
        stopLoss: 9725,
        timeframe: activeTimeframe,
        reason: 'Uji koneksi notifikasi real-time NSTD Analyze IDX (Sinyal Simulasi Pengujian).',
        triggeredAt: new Date().toISOString(),
        channels: {
          dashboard: true,
          telegram: { sent: false, detail: 'Pending' },
          email: { sent: false, detail: 'Pending' },
        },
      };

      const [telegram, email] = await Promise.all([
        sendTelegramAlert(testAlert, telegramChatId),
        sendEmailAlert(testAlert, alertEmail),
      ]);

      const delivered: AlertRecord = {
        ...testAlert,
        channels: { dashboard: true, telegram, email },
      };

      recordAlert(delivered);
      broadcast({ type: 'alert:triggered', payload: delivered });
      res.json(delivered);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menjalankan uji notifikasi',
      });
    }
  });

  // Periodic background market scanner & live WebSocket broadcaster
  let timerHandle: ReturnType<typeof setTimeout> | null = null;
  const scheduleNextScan = () => {
    const cfg = getNotificationConfig();
    const delayMs = Math.max(20, cfg.autoScanSeconds) * 1000;
    timerHandle = setTimeout(async () => {
      if (!isScanning && wss.clients.size > 0) {
        isScanning = true;
        try {
          const { overview, analyses } = await buildMarketOverview(activeTimeframe, true);
          await evaluateAndDispatchAlerts(analyses, broadcast);
          broadcast({ type: 'market:overview', payload: overview });
        } catch {
          // Keep background scanner resilient
        } finally {
          isScanning = false;
        }
      }
      scheduleNextScan();
    }, delayMs);
  };
  scheduleNextScan();

  // Vite middleware in dev or static files in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NSTD Analyze IDX server running on http://localhost:${PORT}`);
  });

  process.on('SIGTERM', () => {
    if (timerHandle) clearTimeout(timerHandle);
    server.close();
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
