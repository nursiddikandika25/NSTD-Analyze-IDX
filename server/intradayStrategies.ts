import { analyzeMarketData } from './analysis.ts';
import { getIdxMarketSessionLabel, roundToIdxTick } from './idxCatalog.ts';
import { fetchIdxMarketData } from './marketData.ts';
import { getWatchlist } from './storage.ts';
import type {
  BpjsBsjpResponse,
  Candle,
  IndicatorPoint,
  IntradayStrategyItem,
} from './types.ts';

function getWibParts(unixSec: number): { dateKey: string; hhmm: number } {
  const utcMs = unixSec * 1000;
  const wib = new Date(utcMs + 7 * 3600_000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  const hhmm = wib.getUTCHours() * 100 + wib.getUTCMinutes();
  return { dateKey: `${y}-${m}-${d}`, hhmm };
}

function formatWibDateTimeFromUnix(unixSec: number): string {
  const dt = new Date(unixSec * 1000);
  return `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt)} WIB`;
}

function getCurrentWibAndNextTradingDay(): {
  hhmm: number;
  wibDateLabel: string;
  wibTimeLabel: string;
  wibDateTimeLabel: string;
  nextTradingDateLabel: string;
} {
  const now = new Date();
  const wibDateLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(now);

  const wibTimeLabel = `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now)} WIB`;

  const wibDateTimeLabel = `${wibDateLabel} · ${wibTimeLabel}`;

  // Calculate WIB hours/minutes
  const wibShifted = new Date(now.getTime() + now.getTimezoneOffset() * 60_000 + 7 * 3600_000);
  const hhmm = wibShifted.getHours() * 100 + wibShifted.getMinutes();

  // Next BEI trading day (skip Saturday & Sunday)
  const nextDate = new Date(now.getTime() + 24 * 3600_000);
  while (true) {
    const dayStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
    }).format(nextDate);
    if (dayStr !== 'Sat' && dayStr !== 'Sun') break;
    nextDate.setTime(nextDate.getTime() + 24 * 3600_000);
  }

  const nextTradingDateLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(nextDate);

  return {
    hhmm,
    wibDateLabel,
    wibTimeLabel,
    wibDateTimeLabel,
    nextTradingDateLabel,
  };
}

interface DaySessionData {
  dateKey: string;
  bars: Array<{ candle: Candle; ind: IndicatorPoint; idx: number }>;
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  dayClose: number;
}

function groupBarsByWibDay(
  candles: Candle[],
  indicators: IndicatorPoint[]
): DaySessionData[] {
  const map = new Map<string, DaySessionData>();

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const ind = indicators[i];
    const { dateKey } = getWibParts(c.time);
    let bucket = map.get(dateKey);
    if (!bucket) {
      bucket = {
        dateKey,
        bars: [],
        dayOpen: c.open,
        dayHigh: c.high,
        dayLow: c.low,
        dayClose: c.close,
      };
      map.set(dateKey, bucket);
    }
    bucket.bars.push({ candle: c, ind, idx: i });
    if (c.high > bucket.dayHigh) bucket.dayHigh = c.high;
    if (c.low < bucket.dayLow) bucket.dayLow = c.low;
    bucket.dayClose = c.close;
  }

  return Array.from(map.values());
}

function backtestBpjs(days: DaySessionData[]): {
  winrate: number;
  trades: number;
  avgReturnPct: number;
} {
  const returns: number[] = [];

  for (const day of days) {
    if (day.bars.length < 4) continue;
    const morningBar = day.bars.find((b) => {
      const { hhmm } = getWibParts(b.candle.time);
      const vwap = b.ind.vwap ?? b.candle.close;
      const rsi = b.ind.rsi14 ?? 50;
      return (
        hhmm >= 900 &&
        hhmm <= 1015 &&
        b.candle.close >= vwap &&
        b.candle.close >= b.candle.open &&
        rsi >= 42 &&
        rsi <= 74
      );
    });

    if (!morningBar) continue;
    const entryPrice = morningBar.candle.close;
    const stopLoss = entryPrice * 0.985;
    let exitPrice = day.dayClose;

    const entryIdxInDay = day.bars.indexOf(morningBar);
    for (let k = entryIdxInDay + 1; k < day.bars.length; k++) {
      const b = day.bars[k].candle;
      if (b.low <= stopLoss) {
        exitPrice = stopLoss;
        break;
      }
      const { hhmm } = getWibParts(b.time);
      if (hhmm >= 1530) {
        exitPrice = b.close;
        break;
      }
    }

    const netPct = ((exitPrice - entryPrice) / entryPrice) * 100 - 0.15;
    returns.push(netPct);
  }

  if (returns.length === 0) {
    return { winrate: 0, trades: 0, avgReturnPct: 0 };
  }
  const wins = returns.filter((r) => r > 0).length;
  const avg = returns.reduce((s, r) => s + r, 0) / returns.length;
  return {
    winrate: Math.round((wins / returns.length) * 1000) / 10,
    trades: returns.length,
    avgReturnPct: Math.round(avg * 100) / 100,
  };
}

function backtestBsjp(days: DaySessionData[]): {
  winrate: number;
  trades: number;
  avgReturnPct: number;
} {
  const returns: number[] = [];

  for (let d = 0; d < days.length - 1; d++) {
    const today = days[d];
    const nextDay = days[d + 1];
    if (today.bars.length < 3 || nextDay.bars.length < 2) continue;

    const lateBar =
      today.bars
        .slice()
        .reverse()
        .find((b) => getWibParts(b.candle.time).hhmm >= 1445) ||
      today.bars[today.bars.length - 1];

    const range = Math.max(1, today.dayHigh - today.dayLow);
    const closePos = (today.dayClose - today.dayLow) / range;
    const vwap = lateBar.ind.vwap ?? lateBar.candle.close;
    const dayChgPct = ((today.dayClose - today.dayOpen) / Math.max(1, today.dayOpen)) * 100;

    if (closePos < 0.65 || lateBar.candle.close < vwap || dayChgPct < -0.5 || dayChgPct > 6.5) {
      continue;
    }

    const entryPrice = lateBar.candle.close;
    const stopLoss = entryPrice * 0.982;
    const morningExitBar = nextDay.bars[Math.min(2, nextDay.bars.length - 1)].candle;
    const firstMorningBar = nextDay.bars[0].candle;
    let exitPrice = morningExitBar.close;

    if (firstMorningBar.low <= stopLoss) {
      exitPrice = stopLoss;
    } else if (firstMorningBar.high >= entryPrice * 1.015) {
      exitPrice = Math.max(firstMorningBar.close, entryPrice * 1.012);
    }

    const netPct = ((exitPrice - entryPrice) / entryPrice) * 100 - 0.15;
    returns.push(netPct);
  }

  if (returns.length === 0) {
    return { winrate: 0, trades: 0, avgReturnPct: 0 };
  }
  const wins = returns.filter((r) => r > 0).length;
  const avg = returns.reduce((s, r) => s + r, 0) / returns.length;
  return {
    winrate: Math.round((wins / returns.length) * 1000) / 10,
    trades: returns.length,
    avgReturnPct: Math.round(avg * 100) / 100,
  };
}

export async function generateBpjsBsjpAnalysis(): Promise<BpjsBsjpResponse> {
  const symbols = getWatchlist();
  const wibInfo = getCurrentWibAndNextTradingDay();
  const todayShortLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(new Date());

  const bpjs: IntradayStrategyItem[] = [];
  const bpjsTomorrow: IntradayStrategyItem[] = [];
  const bsjp: IntradayStrategyItem[] = [];

  for (let i = 0; i < symbols.length; i += 4) {
    const batch = symbols.slice(i, i + 4);
    await Promise.all(
      batch.map(async (sym) => {
        try {
          const [market15m, market1d] = await Promise.all([
            fetchIdxMarketData(sym, '15m', false),
            fetchIdxMarketData(sym, '1d', false),
          ]);
          const analysis15m = analyzeMarketData(market15m, '15m');
          const analysis1d = analyzeMarketData(market1d, '1d');

          const days = groupBarsByWibDay(analysis15m.candles, analysis15m.indicators);
          const latestDay = days[days.length - 1];
          const lastBar = analysis15m.candles[analysis15m.candles.length - 1];
          const lastInd = analysis15m.indicators[analysis15m.indicators.length - 1];
          const lastDailyInd = analysis1d.indicators[analysis1d.indicators.length - 1];

          const price = analysis15m.quote.price;
          const changePct = analysis15m.quote.changePct;
          const vwap = lastInd?.vwap ?? price;
          const ema21 = lastInd?.ema21 ?? price;
          const ema9 = lastInd?.ema9 ?? price;
          const rsi = lastInd?.rsi14 ?? 50;
          const dailyRsi = lastDailyInd?.rsi14 ?? 50;
          const atr = Math.max(price * 0.006, lastInd?.atr14 ?? price * 0.012);
          const dailyAtr = Math.max(price * 0.01, lastDailyInd?.atr14 ?? price * 0.02);
          const volAvg = Math.max(1, lastInd?.volAvg20 ?? lastBar.volume);
          const volRatio = Math.round((lastBar.volume / volAvg) * 100) / 100;
          const aboveVwap = price >= vwap;
          const lastCandleTimeWib = formatWibDateTimeFromUnix(lastBar.time);

          const dayHigh = latestDay ? latestDay.dayHigh : analysis15m.quote.high;
          const dayLow = latestDay ? latestDay.dayLow : analysis15m.quote.low;
          const dayRange = Math.max(1, dayHigh - dayLow);
          const dayRangePositionPct = Math.round(
            Math.max(0, Math.min(100, ((price - dayLow) / dayRange) * 100))
          );

          const bpjsBt = backtestBpjs(days);
          const bsjpBt = backtestBsjp(days);

          // --- 1. BPJS Hari Ini ---
          let bpjsScore = 35;
          if (aboveVwap) bpjsScore += 18;
          if (price >= ema9 && ema9 >= ema21) bpjsScore += 16;
          else if (price >= ema21) bpjsScore += 9;
          if (volRatio >= 1.2) bpjsScore += 14;
          else if (volRatio >= 0.9) bpjsScore += 7;
          if (rsi >= 45 && rsi <= 68) bpjsScore += 12;
          else if (rsi < 40 && lastBar.close > lastBar.open) bpjsScore += 8;
          if (changePct >= 0 && changePct <= 4.0) bpjsScore += 6;
          else if (changePct > 6.0) bpjsScore -= 12;

          bpjsScore = Math.max(15, Math.min(96, Math.round(bpjsScore)));
          const bpjsTarget = roundToIdxTick(Math.max(price * 1.012, price + atr * 1.65));
          const bpjsSl = roundToIdxTick(Math.max(price * 0.95, price - atr * 1.1));
          const bpjsTargetPct = Math.round(((bpjsTarget - price) / price) * 10000) / 100;
          const bpjsRiskPct = Math.round(((price - bpjsSl) / price) * 10000) / 100;

          bpjs.push({
            meta: analysis15m.meta,
            strategy: 'BPJS',
            status: bpjsScore >= 72 ? 'SIAP ENTRY' : bpjsScore >= 58 ? 'PANTAU' : 'TUNGGU',
            score: bpjsScore,
            price,
            changePct,
            entryLow: roundToIdxTick(price * 0.996),
            entryHigh: roundToIdxTick(price * 1.003),
            targetPrice: bpjsTarget,
            targetReturnPct: bpjsTargetPct,
            stopLossPrice: bpjsSl,
            riskPct: bpjsRiskPct,
            winrate: bpjsBt.winrate,
            backtestTrades: bpjsBt.trades,
            avgHistoricalReturnPct: bpjsBt.avgReturnPct,
            volumeRatio: volRatio,
            dayRangePositionPct,
            rsi14: lastInd?.rsi14 ? Math.round(lastInd.rsi14 * 10) / 10 : null,
            aboveVwap,
            lastCandleTimeWib,
            entrySchedule: `${todayShortLabel} · 09:00–10:15 WIB`,
            exitSchedule: `${todayShortLabel} · 15:15–15:50 WIB`,
            idealTimeWindow: 'Beli 09:00–10:15 WIB · Jual 15:15–15:50 WIB',
            reason: `${
              aboveVwap ? 'Harga di atas VWAP Sesi I' : 'Harga masih menguji VWAP'
            }, rasio volume ${volRatio.toFixed(2)}x, RSI(14) ${rsi.toFixed(
              1
            )} memberi ruang kenaikan intraday menuju sore.`,
          });

          // --- 2. Prediksi BPJS untuk Besok ---
          let tomScore = 30;
          if (analysis1d.tradePlan.bullishScore >= 64) tomScore += 22;
          else if (analysis1d.tradePlan.bullishScore >= 50) tomScore += 12;
          if (aboveVwap) tomScore += 14;
          if (dayRangePositionPct >= 65) tomScore += 14;
          else if (dayRangePositionPct >= 45) tomScore += 7;
          if (dailyRsi >= 42 && dailyRsi <= 66) tomScore += 10;
          if (bpjsBt.winrate >= 60) tomScore += 10;
          if (changePct > 6.5) tomScore -= 10; // Overextended today

          tomScore = Math.max(15, Math.min(96, Math.round(tomScore)));
          const tomEntryLow = roundToIdxTick(Math.max(price * 0.99, price - atr * 0.4));
          const tomEntryHigh = roundToIdxTick(price * 1.006);
          const tomTarget = roundToIdxTick(
            Math.max(price * 1.015, price + Math.max(atr * 1.8, dailyAtr * 0.95))
          );
          const tomSl = roundToIdxTick(Math.max(price * 0.94, price - Math.max(atr * 1.2, dailyAtr * 0.65)));
          const tomTargetPct = Math.round(((tomTarget - price) / price) * 10000) / 100;
          const tomRiskPct = Math.round(((price - tomSl) / price) * 10000) / 100;

          bpjsTomorrow.push({
            meta: analysis15m.meta,
            strategy: 'BPJS_BESOK',
            status: tomScore >= 72 ? 'SIAP ENTRY' : tomScore >= 58 ? 'PANTAU' : 'TUNGGU',
            score: tomScore,
            price,
            changePct,
            entryLow: Math.min(tomEntryLow, tomEntryHigh),
            entryHigh: Math.max(tomEntryLow, tomEntryHigh),
            targetPrice: tomTarget,
            targetReturnPct: tomTargetPct,
            stopLossPrice: tomSl,
            riskPct: tomRiskPct,
            winrate: bpjsBt.winrate,
            backtestTrades: bpjsBt.trades,
            avgHistoricalReturnPct: bpjsBt.avgReturnPct,
            volumeRatio: volRatio,
            dayRangePositionPct,
            rsi14: lastDailyInd?.rsi14 ? Math.round(lastDailyInd.rsi14 * 10) / 10 : null,
            aboveVwap,
            lastCandleTimeWib,
            entrySchedule: `${wibInfo.nextTradingDateLabel} · 09:00–10:15 WIB`,
            exitSchedule: `${wibInfo.nextTradingDateLabel} · 15:15–15:50 WIB`,
            idealTimeWindow: `Besok (${wibInfo.nextTradingDateLabel}) · Beli Pagi 09:00–10:15 WIB · Jual Sore 15:15–15:50 WIB`,
            reason: `Penutupan ${dayRangePositionPct}% rentang harian & tren harian ${analysis1d.tradePlan.bullishScore}/100. Pantau pembukaan besok bertahan di ${roundToIdxTick(
              price * 0.995
            ).toLocaleString('id-ID')}–${roundToIdxTick(price * 1.006).toLocaleString(
              'id-ID'
            )} untuk target jual sore ${tomTarget.toLocaleString('id-ID')}.`,
          });

          // --- 3. BSJP Hari Ini ---
          let bsjpScore = 32;
          if (dayRangePositionPct >= 75) bsjpScore += 24;
          else if (dayRangePositionPct >= 60) bsjpScore += 14;
          if (aboveVwap) bsjpScore += 16;
          if (price >= ema21) bsjpScore += 10;
          if (changePct >= 0.3 && changePct <= 5.5) bsjpScore += 12;
          else if (changePct > 7.0) bsjpScore -= 10;
          if (volRatio >= 1.1) bsjpScore += 8;

          bsjpScore = Math.max(15, Math.min(96, Math.round(bsjpScore)));
          const bsjpTarget = roundToIdxTick(Math.max(price * 1.012, price + atr * 1.5));
          const bsjpSl = roundToIdxTick(Math.max(price * 0.95, price - atr * 1.15));
          const bsjpTargetPct = Math.round(((bsjpTarget - price) / price) * 10000) / 100;
          const bsjpRiskPct = Math.round(((price - bsjpSl) / price) * 10000) / 100;

          bsjp.push({
            meta: analysis15m.meta,
            strategy: 'BSJP',
            status: bsjpScore >= 72 ? 'SIAP ENTRY' : bsjpScore >= 58 ? 'PANTAU' : 'TUNGGU',
            score: bsjpScore,
            price,
            changePct,
            entryLow: roundToIdxTick(price * 0.995),
            entryHigh: roundToIdxTick(price * 1.004),
            targetPrice: bsjpTarget,
            targetReturnPct: bsjpTargetPct,
            stopLossPrice: bsjpSl,
            riskPct: bsjpRiskPct,
            winrate: bsjpBt.winrate,
            backtestTrades: bsjpBt.trades,
            avgHistoricalReturnPct: bsjpBt.avgReturnPct,
            volumeRatio: volRatio,
            dayRangePositionPct,
            rsi14: lastInd?.rsi14 ? Math.round(lastInd.rsi14 * 10) / 10 : null,
            aboveVwap,
            lastCandleTimeWib,
            entrySchedule: `${todayShortLabel} · 15:00–15:50 WIB`,
            exitSchedule: `${wibInfo.nextTradingDateLabel} · 09:00–09:45 WIB`,
            idealTimeWindow: `Beli Sore 15:00–15:50 WIB · Jual Pagi ${wibInfo.nextTradingDateLabel} 09:00–09:45 WIB`,
            reason: `Posisi penutupan di ${dayRangePositionPct}% rentang harian (${
              dayRangePositionPct >= 70 ? 'kuat mendekati High' : 'konsolidasi tengah'
            }) ${aboveVwap ? 'di atas VWAP' : 'mendekati VWAP'} untuk potensi lanjutan esok pagi.`,
          });
        } catch {
          // Skip unavailable ticker
        }
      })
    );
  }

  bpjs.sort((a, b) => b.score - a.score || b.winrate - a.winrate);
  bpjsTomorrow.sort((a, b) => b.score - a.score || b.winrate - a.winrate);
  bsjp.sort((a, b) => b.score - a.score || b.dayRangePositionPct - a.dayRangePositionPct);

  const recommendedWindow: BpjsBsjpResponse['recommendedWindow'] =
    wibInfo.hhmm >= 855 && wibInfo.hhmm <= 1200
      ? 'BPJS'
      : wibInfo.hhmm >= 1330 && wibInfo.hhmm <= 1615
        ? 'BSJP'
        : 'PERSIAPAN';

  return {
    generatedAt: new Date().toISOString(),
    wibDateLabel: wibInfo.wibDateLabel,
    wibTimeLabel: wibInfo.wibTimeLabel,
    wibDateTimeLabel: wibInfo.wibDateTimeLabel,
    nextTradingDateLabel: wibInfo.nextTradingDateLabel,
    marketSession: getIdxMarketSessionLabel(),
    recommendedWindow,
    bpjs,
    bpjsTomorrow,
    bsjp,
  };
}
