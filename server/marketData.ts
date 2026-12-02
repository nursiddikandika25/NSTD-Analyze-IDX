import { isValidIdxSymbol, normalizeIdxSymbol, roundToIdxTick } from './idxCatalog.ts';
import type { Candle, DataSourceType, Timeframe } from './types.ts';

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
        regularMarketOpen?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: unknown;
  };
}

export interface MarketFetchResult {
  symbol: string;
  candles: Candle[];
  prevClose: number;
  livePrice: number;
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  dayVolume: number;
  source: DataSourceType;
  fetchedAt: string;
}

interface CacheEntry {
  data: MarketFetchResult;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

function getYahooParams(timeframe: Timeframe): { interval: string; range: string; ttlMs: number } {
  switch (timeframe) {
    case '15m':
      return { interval: '15m', range: '1mo', ttlMs: 20_000 };
    case '1h':
      return { interval: '60m', range: '3mo', ttlMs: 30_000 };
    case '1d':
      return { interval: '1d', range: '1y', ttlMs: 60_000 };
    case '1wk':
      return { interval: '1wk', range: '3y', ttlMs: 120_000 };
  }
}

const BASE_SEED_PRICES: Record<string, number> = {
  '^JKSE': 7280,
  'BBCA.JK': 9950,
  'BBRI.JK': 4420,
  'BMRI.JK': 6150,
  'BBNI.JK': 4860,
  'TLKM.JK': 2740,
  'ASII.JK': 4980,
  'ADRO.JK': 2480,
  'ANTM.JK': 1520,
  'AMMN.JK': 8950,
  'BREN.JK': 7125,
  'BRIS.JK': 2890,
  'ICBP.JK': 11450,
  'PGAS.JK': 1565,
  'PTBA.JK': 2740,
  'MDKA.JK': 2180,
  'UNTR.JK': 25800,
  'KLBF.JK': 1510,
  'GOTO.JK': 72,
};

function hashSymbol(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generateFallbackMarketData(symbol: string, timeframe: Timeframe): MarketFetchResult {
  const isIndex = symbol === '^JKSE';
  const basePrice = BASE_SEED_PRICES[symbol] || 2000 + (hashSymbol(symbol) % 3000);
  const stepSec =
    timeframe === '15m'
      ? 900
      : timeframe === '1h'
        ? 3600
        : timeframe === '1d'
          ? 86400
          : 604800;

  const count = 160;
  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = nowSec - count * stepSec;
  let seed = hashSymbol(`${symbol}-${timeframe}-${Math.floor(Date.now() / 300000)}`);

  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let price = basePrice * (0.94 + rand() * 0.08);
  const candles: Candle[] = [];

  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 14) * 0.004 + Math.cos(i / 29) * 0.003;
    const drift = (rand() - 0.485) * 0.015 + wave;
    const open = roundToIdxTick(price, isIndex);
    const closeRaw = price * (1 + drift);
    const close = roundToIdxTick(closeRaw, isIndex);
    const spread = Math.max(Math.abs(close - open), price * (0.004 + rand() * 0.008));
    const high = roundToIdxTick(Math.max(open, close) + spread * (0.3 + rand() * 0.5), isIndex);
    const low = roundToIdxTick(Math.min(open, close) - spread * (0.3 + rand() * 0.5), isIndex);
    const volume = Math.round((isIndex ? 12_000_000 : 1_800_000) * (0.6 + rand() * 1.4));

    candles.push({
      time: startSec + i * stepSec,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume,
    });
    price = close;
  }

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] || last;
  return {
    symbol,
    candles,
    prevClose: prev.close,
    livePrice: last.close,
    dayOpen: last.open,
    dayHigh: last.high,
    dayLow: last.low,
    dayVolume: last.volume,
    source: 'SIMULATED_FALLBACK',
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchIdxMarketData(
  rawSymbol: string,
  timeframe: Timeframe = '15m',
  forceRefresh = false
): Promise<MarketFetchResult> {
  const symbol = normalizeIdxSymbol(rawSymbol);
  if (!isValidIdxSymbol(symbol)) {
    throw new Error(`Kode saham IDX tidak valid: ${rawSymbol}`);
  }

  const cacheKey = `${symbol}:${timeframe}`;
  const { interval, range, ttlMs } = getYahooParams(timeframe);

  if (!forceRefresh) {
    const hit = cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return {
        ...hit.data,
        source: hit.data.source === 'LIVE_YAHOO' ? 'CACHED' : hit.data.source,
      };
    }
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; IDXAlphaPulse/1.0)',
        Accept: 'application/json',
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Yahoo Finance HTTP ${response.status}`);
    }

    const payload = (await response.json()) as YahooChartResponse;
    const result = payload.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const quote = result?.indicators?.quote?.[0];

    if (!result || !timestamps || !quote || timestamps.length < 30) {
      throw new Error('Data candlestick bursa tidak mencukupi');
    }

    const candles: Candle[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i];
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      const v = quote.volume?.[i];

      if (
        typeof t === 'number' &&
        typeof o === 'number' &&
        typeof h === 'number' &&
        typeof l === 'number' &&
        typeof c === 'number' &&
        Number.isFinite(o) &&
        Number.isFinite(h) &&
        Number.isFinite(l) &&
        Number.isFinite(c) &&
        c > 0
      ) {
        candles.push({
          time: t,
          open: Math.round(o * 100) / 100,
          high: Math.round(h * 100) / 100,
          low: Math.round(l * 100) / 100,
          close: Math.round(c * 100) / 100,
          volume: typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0,
        });
      }
    }

    if (candles.length < 30) {
      throw new Error('Jumlah candle valid kurang dari 30');
    }

    const lastCandle = candles[candles.length - 1];
    const prevCandle = candles[candles.length - 2] || lastCandle;
    const meta = result.meta as
      | (NonNullable<typeof result.meta> & { regularMarketPreviousClose?: number })
      | undefined;
    const livePrice =
      typeof meta?.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
        ? Math.round(meta.regularMarketPrice * 100) / 100
        : lastCandle.close;

    const prevClose =
      typeof meta?.regularMarketPreviousClose === 'number' && meta.regularMarketPreviousClose > 0
        ? meta.regularMarketPreviousClose
        : typeof meta?.previousClose === 'number' && meta.previousClose > 0
          ? meta.previousClose
          : prevCandle.close;

    const parsed: MarketFetchResult = {
      symbol,
      candles,
      prevClose,
      livePrice,
      dayOpen: typeof meta?.regularMarketOpen === 'number' ? meta.regularMarketOpen : lastCandle.open,
      dayHigh: typeof meta?.regularMarketDayHigh === 'number' ? meta.regularMarketDayHigh : lastCandle.high,
      dayLow: typeof meta?.regularMarketDayLow === 'number' ? meta.regularMarketDayLow : lastCandle.low,
      dayVolume: typeof meta?.regularMarketVolume === 'number' ? meta.regularMarketVolume : lastCandle.volume,
      source: 'LIVE_YAHOO',
      fetchedAt: new Date().toISOString(),
    };

    cache.set(cacheKey, {
      data: parsed,
      expiresAt: Date.now() + ttlMs,
    });

    return parsed;
  } catch {
    clearTimeout(timeout);
    const existing = cache.get(cacheKey);
    if (existing) {
      return {
        ...existing.data,
        source: existing.data.source === 'LIVE_YAHOO' ? 'CACHED' : existing.data.source,
      };
    }
    const fallback = generateFallbackMarketData(symbol, timeframe);
    cache.set(cacheKey, {
      data: fallback,
      expiresAt: Date.now() + 25_000,
    });
    return fallback;
  }
}
