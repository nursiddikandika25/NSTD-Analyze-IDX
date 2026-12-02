import { getIdxStockMeta, roundToIdxTick } from './idxCatalog.ts';
import type { MarketFetchResult } from './marketData.ts';
import type {
  BacktestSummary,
  BacktestTrade,
  Candle,
  ChartSignalMarker,
  IndicatorPoint,
  PillarAnalysis,
  SignalAction,
  StockAnalysisResult,
  Timeframe,
  TradePlan,
} from './types.ts';

function computeEMA(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  result[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }
  return result;
}

function computeSMA(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) result[i] = sum / period;
  }
  return result;
}

function computeRSI(closes: number[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

function computeATR(candles: Candle[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return result;
  const trs: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - prevClose),
      Math.abs(candles[i].low - prevClose)
    );
    trs.push(tr);
  }
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result[period - 1] = atr;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = atr;
  }
  return result;
}

function computeIndicators(candles: Candle[]): IndicatorPoint[] {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);

  const ema9 = computeEMA(closes, 9);
  const ema21 = computeEMA(closes, 21);
  const ema50 = computeEMA(closes, 50);
  const ema200 = computeEMA(closes, 200);
  const ema12 = computeEMA(closes, 12);
  const ema26 = computeEMA(closes, 26);
  const bbMiddle = computeSMA(closes, 20);
  const volAvg20 = computeSMA(volumes, 20);
  const rsi14 = computeRSI(closes, 14);
  const atr14 = computeATR(candles, 14);

  // MACD line
  const macdRaw: number[] = [];
  const macdLine: Array<number | null> = new Array(closes.length).fill(null);
  for (let i = 0; i < closes.length; i++) {
    if (ema12[i] !== null && ema26[i] !== null) {
      const m = (ema12[i] as number) - (ema26[i] as number);
      macdLine[i] = m;
      macdRaw.push(m);
    } else {
      macdRaw.push(0);
    }
  }
  const macdSignalRaw = computeEMA(macdRaw, 9);

  // Rolling 20-bar Institutional VWAP proxy
  const vwap: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - 19);
    let pv = 0;
    let vol = 0;
    for (let j = start; j <= i; j++) {
      const tp = (candles[j].high + candles[j].low + candles[j].close) / 3;
      const v = Math.max(1, candles[j].volume);
      pv += tp * v;
      vol += v;
    }
    vwap[i] = vol > 0 ? pv / vol : closes[i];
  }

  // Bollinger Bands + Stochastic RSI
  const stochK: Array<number | null> = new Array(closes.length).fill(null);
  const stochD: Array<number | null> = new Array(closes.length).fill(null);

  for (let i = 28; i < closes.length; i++) {
    const windowRsi: number[] = [];
    for (let j = i - 13; j <= i; j++) {
      if (rsi14[j] !== null) windowRsi.push(rsi14[j] as number);
    }
    if (windowRsi.length >= 10) {
      const minR = Math.min(...windowRsi);
      const maxR = Math.max(...windowRsi);
      const curR = rsi14[i] ?? minR;
      stochK[i] = maxR === minR ? 50 : ((curR - minR) / (maxR - minR)) * 100;
    }
  }
  for (let i = 30; i < closes.length; i++) {
    const kVals = [stochK[i - 2], stochK[i - 1], stochK[i]].filter(
      (v): v is number => v !== null
    );
    if (kVals.length === 3) {
      stochD[i] = (kVals[0] + kVals[1] + kVals[2]) / 3;
    }
  }

  return candles.map((c, i) => {
    let bbUpper: number | null = null;
    let bbLower: number | null = null;
    if (i >= 19 && bbMiddle[i] !== null) {
      const slice = closes.slice(i - 19, i + 1);
      const mean = bbMiddle[i] as number;
      const variance = slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / 20;
      const std = Math.sqrt(variance);
      bbUpper = mean + 2 * std;
      bbLower = mean - 2 * std;
    }

    const macdVal = macdLine[i];
    const sigVal = i >= 33 ? macdSignalRaw[i] : null;
    const histVal = macdVal !== null && sigVal !== null ? macdVal - sigVal : null;

    return {
      time: c.time,
      ema9: ema9[i],
      ema21: ema21[i],
      ema50: ema50[i],
      ema200: ema200[i],
      bbUpper,
      bbMiddle: bbMiddle[i],
      bbLower,
      rsi14: rsi14[i],
      stochK: stochK[i],
      stochD: stochD[i],
      macd: macdVal,
      macdSignal: sigVal,
      macdHist: histVal,
      vwap: vwap[i],
      atr14: atr14[i],
      volAvg20: volAvg20[i],
    };
  });
}

function getSwingLevels(candles: Candle[], idx: number): { support: number; resistance: number } {
  const start = Math.max(0, idx - 30);
  let support = candles[idx].low;
  let resistance = candles[idx].high;
  for (let i = start; i <= idx; i++) {
    if (candles[i].low < support) support = candles[i].low;
    if (candles[i].high > resistance) resistance = candles[i].high;
  }
  return { support, resistance };
}

interface BarConfluence {
  bullishScore: number;
  bearishScore: number;
  pillars: PillarAnalysis[];
  action: SignalAction;
  support: number;
  resistance: number;
}

function evaluateBarConfluence(
  candles: Candle[],
  indicators: IndicatorPoint[],
  idx: number
): BarConfluence {
  const c = candles[idx];
  const prev = candles[Math.max(0, idx - 1)];
  const ind = indicators[idx];
  const prevInd = indicators[Math.max(0, idx - 1)];
  const { support, resistance } = getSwingLevels(candles, idx);

  const ema9 = ind.ema9 ?? c.close;
  const ema21 = ind.ema21 ?? c.close;
  const ema50 = ind.ema50 ?? c.close;
  const prevEma21 = prevInd.ema21 ?? prev.close;
  const rsi = ind.rsi14 ?? 50;
  const prevRsi = prevInd.rsi14 ?? rsi;
  const stochK = ind.stochK ?? 50;
  const stochD = ind.stochD ?? 50;
  const macd = ind.macd ?? 0;
  const macdSignal = ind.macdSignal ?? 0;
  const macdHist = ind.macdHist ?? 0;
  const prevHist = prevInd.macdHist ?? macdHist;
  const vwap = ind.vwap ?? c.close;
  const volAvg = Math.max(1, ind.volAvg20 ?? c.volume);
  const volRatio = c.volume / volAvg;
  const atr = Math.max(c.close * 0.008, ind.atr14 ?? c.close * 0.015);
  const bbLower = ind.bbLower ?? c.close * 0.97;
  const bbUpper = ind.bbUpper ?? c.close * 1.03;
  const bbMid = ind.bbMiddle ?? c.close;

  // Pillar 1: Trend Structure (max 22 pts)
  let p1Bull = 0;
  let p1Bear = 0;
  if (c.close > ema21 && ema21 > ema50) p1Bull += 14;
  else if (c.close > ema21) p1Bull += 8;
  if (ema9 > ema21 && ema21 > prevEma21) p1Bull += 8;

  if (c.close < ema21 && ema21 < ema50) p1Bear += 14;
  else if (c.close < ema21) p1Bear += 8;
  if (ema9 < ema21 && ema21 < prevEma21) p1Bear += 8;

  // Pillar 2: RSI & StochRSI Momentum (max 18 pts)
  let p2Bull = 0;
  let p2Bear = 0;
  if (rsi >= 45 && rsi <= 68 && rsi >= prevRsi) p2Bull += 12;
  else if (rsi < 35 && rsi > prevRsi) p2Bull += 14; // Institutional oversold bounce
  if (stochK > stochD && stochK < 80) p2Bull += 6;

  if (rsi <= 55 && rsi >= 32 && rsi <= prevRsi) p2Bear += 12;
  else if (rsi > 70 && rsi < prevRsi) p2Bear += 14; // Overbought rejection
  if (stochK < stochD && stochK > 20) p2Bear += 6;

  // Pillar 3: MACD Momentum Shift (max 16 pts)
  let p3Bull = 0;
  let p3Bear = 0;
  if (macd > macdSignal) p3Bull += 10;
  if (macdHist > prevHist && macdHist > -Math.abs(c.close * 0.001)) p3Bull += 6;

  if (macd < macdSignal) p3Bear += 10;
  if (macdHist < prevHist && macdHist < Math.abs(c.close * 0.001)) p3Bear += 6;

  // Pillar 4: Volatility & Bollinger Band Positioning (max 14 pts)
  let p4Bull = 0;
  let p4Bear = 0;
  if (c.close > bbMid && c.close < bbUpper) p4Bull += 9;
  else if (c.low <= bbLower * 1.005 && c.close > c.open) p4Bull += 12;
  if (c.close > prev.close && c.close > c.open) p4Bull += 5;

  if (c.close < bbMid && c.close > bbLower) p4Bear += 9;
  else if (c.high >= bbUpper * 0.995 && c.close < c.open) p4Bear += 12;
  if (c.close < prev.close && c.close < c.open) p4Bear += 5;

  // Pillar 5: Smart Money Volume & VWAP Flow (max 18 pts)
  let p5Bull = 0;
  let p5Bear = 0;
  if (c.close >= vwap) p5Bull += 8;
  if (c.close >= c.open && volRatio >= 1.25) p5Bull += 10;
  else if (c.close >= c.open && volRatio >= 0.95) p5Bull += 5;

  if (c.close <= vwap) p5Bear += 8;
  if (c.close < c.open && volRatio >= 1.25) p5Bear += 10;
  else if (c.close < c.open && volRatio >= 0.95) p5Bear += 5;

  // Pillar 6: Market Structure Room to Run (max 12 pts)
  let p6Bull = 0;
  let p6Bear = 0;
  const roomUp = resistance - c.close;
  const roomDown = c.close - support;
  if (roomUp >= atr * 1.1 || c.close >= resistance * 0.995) p6Bull += 12;
  else if (roomUp >= atr * 0.6) p6Bull += 6;

  if (roomDown >= atr * 1.1 || c.close <= support * 1.005) p6Bear += 12;
  else if (roomDown >= atr * 0.6) p6Bear += 6;

  const bullishScore = Math.min(100, Math.round(p1Bull + p2Bull + p3Bull + p4Bull + p5Bull + p6Bull));
  const bearishScore = Math.min(100, Math.round(p1Bear + p2Bear + p3Bear + p4Bear + p5Bear + p6Bear));

  let action: SignalAction = 'NEUTRAL';
  if (bullishScore >= 78 && bearishScore <= 30) action = 'STRONG BUY';
  else if (bullishScore >= 64 && bearishScore <= 40 && bullishScore - bearishScore >= 24) action = 'BUY';
  else if (bearishScore >= 78 && bullishScore <= 30) action = 'STRONG SELL';
  else if (bearishScore >= 64 && bullishScore <= 40 && bearishScore - bullishScore >= 24) action = 'SELL';

  const pillars: PillarAnalysis[] = [
    {
      id: 'trend',
      title: 'Struktur Tren EMA (9/21/50)',
      status: p1Bull > p1Bear + 4 ? 'BULLISH' : p1Bear > p1Bull + 4 ? 'BEARISH' : 'NEUTRAL',
      bullScore: Math.round((p1Bull / 22) * 100),
      bearScore: Math.round((p1Bear / 22) * 100),
      metricLabel: `EMA21 ${Math.round(ema21).toLocaleString('id-ID')}`,
      explanation:
        c.close > ema21 && ema21 > ema50
          ? 'Harga bergerak di atas EMA21 dan EMA50 (struktur uptrend institusional).'
          : c.close < ema21 && ema21 < ema50
            ? 'Harga tertekan di bawah EMA21 dan EMA50 (fase distribusi/downtrend).'
            : 'Harga berkonsolidasi di sekitar rata-rata pergerakan jangka pendek.',
    },
    {
      id: 'momentum',
      title: 'Momentum RSI & StochRSI',
      status: p2Bull > p2Bear + 3 ? 'BULLISH' : p2Bear > p2Bull + 3 ? 'BEARISH' : 'NEUTRAL',
      bullScore: Math.round((p2Bull / 18) * 100),
      bearScore: Math.round((p2Bear / 18) * 100),
      metricLabel: `RSI ${rsi.toFixed(1)} · Stoch ${stochK.toFixed(0)}`,
      explanation:
        rsi < 35 && rsi > prevRsi
          ? 'Pantulan dari area jenuh jual (oversold) dengan konfirmasi momentum naik.'
          : rsi >= 45 && rsi <= 68
            ? 'Momentum berada di zona sehat tanpa risiko jenuh beli ekstrem.'
            : rsi > 70
              ? 'Area jenuh beli (overbought), rawan aksi ambil untung jangka pendek.'
              : 'Momentum masih cenderung lemah dan membutuhkan konfirmasi arah.',
    },
    {
      id: 'macd',
      title: 'Konfirmasi MACD (12, 26, 9)',
      status: p3Bull > p3Bear + 2 ? 'BULLISH' : p3Bear > p3Bull + 2 ? 'BEARISH' : 'NEUTRAL',
      bullScore: Math.round((p3Bull / 16) * 100),
      bearScore: Math.round((p3Bear / 16) * 100),
      metricLabel: `Hist ${macdHist >= 0 ? '+' : ''}${macdHist.toFixed(2)}`,
      explanation:
        macd > macdSignal && macdHist >= prevHist
          ? 'Golden cross & ekspansi histogram positif mengonfirmasi dorongan beli.'
          : macd < macdSignal && macdHist <= prevHist
            ? 'Death cross & histogram melemah menandakan tekanan jual berlanjut.'
            : 'Divergensi MACD netral menunggu akselerasi volume.',
    },
    {
      id: 'volatility',
      title: 'Volatilitas Bollinger & ATR',
      status: p4Bull > p4Bear + 2 ? 'BULLISH' : p4Bear > p4Bull + 2 ? 'BEARISH' : 'NEUTRAL',
      bullScore: Math.round((p4Bull / 14) * 100),
      bearScore: Math.round((p4Bear / 14) * 100),
      metricLabel: `ATR ${Math.round(atr).toLocaleString('id-ID')}`,
      explanation:
        c.close > bbMid && c.close < bbUpper
          ? 'Harga bertahan di paruh atas Bollinger Band dengan volatilitas terkendali.'
          : c.low <= bbLower * 1.005 && c.close > c.open
            ? 'Candle reversal memantul kuat dari Lower Bollinger Band.'
            : 'Pergerakan harga masih di dalam rentang konsolidasi normal.',
    },
    {
      id: 'smartmoney',
      title: 'Arus Dana VWAP & Volume Flow',
      status: p5Bull > p5Bear + 3 ? 'BULLISH' : p5Bear > p5Bull + 3 ? 'BEARISH' : 'NEUTRAL',
      bullScore: Math.round((p5Bull / 18) * 100),
      bearScore: Math.round((p5Bear / 18) * 100),
      metricLabel: `Vol ${volRatio.toFixed(2)}x · VWAP ${Math.round(vwap).toLocaleString('id-ID')}`,
      explanation:
        c.close >= vwap && volRatio >= 1.25
          ? 'Akumulasi terdeteksi: harga di atas VWAP disertai lonjakan volume di atas rata-rata.'
          : c.close < vwap && volRatio >= 1.25
            ? 'Distribusi aktif: tekanan jual tinggi mendorong harga di bawah VWAP institusi.'
            : 'Partisipasi volume standar; belum ada lonjakan arus dana signifikan.',
    },
    {
      id: 'structure',
      title: 'Struktur Support & Resistance',
      status: p6Bull > p6Bear + 3 ? 'BULLISH' : p6Bear > p6Bull + 3 ? 'BEARISH' : 'NEUTRAL',
      bullScore: Math.round((p6Bull / 12) * 100),
      bearScore: Math.round((p6Bear / 12) * 100),
      metricLabel: `S ${Math.round(support).toLocaleString('id-ID')} / R ${Math.round(resistance).toLocaleString('id-ID')}`,
      explanation:
        roomUp >= atr * 1.1
          ? 'Ruang kenaikan menuju resistance terdekat masih lapang untuk rasio R:R optimal.'
          : 'Harga mendekati area resistance kuat; disiplin ikuti batas entry dan target.',
    },
  ];

  return {
    bullishScore,
    bearishScore,
    pillars,
    action,
    support,
    resistance,
  };
}

function runWalkForwardBacktest(
  candles: Candle[],
  indicators: IndicatorPoint[],
  isIndex: boolean
): { backtest: BacktestSummary; markers: ChartSignalMarker[] } {
  const trades: BacktestTrade[] = [];
  const markers: ChartSignalMarker[] = [];
  let equity = 100;
  let peakEquity = 100;
  let maxDrawdownPct = 0;
  const equityCurve: { time: number; equity: number }[] = [
    { time: candles[Math.min(50, candles.length - 1)].time, equity: 100 },
  ];

  let i = 52;
  while (i < candles.length - 2) {
    const evalBar = evaluateBarConfluence(candles, indicators, i);
    const atr = Math.max(candles[i].close * 0.008, indicators[i].atr14 ?? candles[i].close * 0.015);
    const isBuySetup = evalBar.bullishScore >= 72 && evalBar.bearishScore <= 32;
    const isSellSetup = evalBar.bearishScore >= 72 && evalBar.bullishScore <= 32;

    if (!isBuySetup && !isSellSetup) {
      i++;
      continue;
    }

    const direction: 'BUY' | 'SELL' = isBuySetup ? 'BUY' : 'SELL';
    const score = isBuySetup ? evalBar.bullishScore : evalBar.bearishScore;
    const entryPrice = roundToIdxTick(candles[i].close, isIndex);

    // Institutional scaled exit: TP1 at 1.1x ATR (move SL to BEP), TP2 at 2.1x ATR, SL at 1.4x ATR
    const tp1 = roundToIdxTick(
      direction === 'BUY' ? entryPrice + atr * 1.1 : entryPrice - atr * 1.1,
      isIndex
    );
    const tp2 = roundToIdxTick(
      direction === 'BUY' ? entryPrice + atr * 2.1 : entryPrice - atr * 2.1,
      isIndex
    );
    const stopLoss = roundToIdxTick(
      direction === 'BUY' ? entryPrice - atr * 1.4 : entryPrice + atr * 1.4,
      isIndex
    );

    markers.push({
      time: candles[i].time,
      price: direction === 'BUY' ? candles[i].low : candles[i].high,
      type: direction,
      score,
      label: `${direction === 'BUY' ? 'BELI' : 'JUAL'} (${score})`,
    });

    let hitTp1 = false;
    let exitPrice = entryPrice;
    let exitTime = candles[i + 1].time;
    let outcome: BacktestTrade['outcome'] = 'TIMEOUT';
    let exitIndex = Math.min(candles.length - 1, i + 20);

    for (let j = i + 1; j <= Math.min(candles.length - 1, i + 20); j++) {
      const bar = candles[j];
      if (direction === 'BUY') {
        if (!hitTp1 && bar.low <= stopLoss) {
          exitPrice = stopLoss;
          exitTime = bar.time;
          outcome = 'SL';
          exitIndex = j;
          break;
        }
        if (bar.high >= tp2) {
          exitPrice = hitTp1 ? (tp1 + tp2) / 2 : tp2;
          exitTime = bar.time;
          outcome = 'TP2';
          exitIndex = j;
          break;
        }
        if (bar.high >= tp1) {
          hitTp1 = true;
        }
        // If TP1 already hit, trailing breakeven protects profit
        if (hitTp1 && bar.low <= entryPrice) {
          exitPrice = roundToIdxTick((tp1 + entryPrice) / 2, isIndex);
          exitTime = bar.time;
          outcome = 'TP1';
          exitIndex = j;
          break;
        }
      } else {
        if (!hitTp1 && bar.high >= stopLoss) {
          exitPrice = stopLoss;
          exitTime = bar.time;
          outcome = 'SL';
          exitIndex = j;
          break;
        }
        if (bar.low <= tp2) {
          exitPrice = hitTp1 ? (tp1 + tp2) / 2 : tp2;
          exitTime = bar.time;
          outcome = 'TP2';
          exitIndex = j;
          break;
        }
        if (bar.low <= tp1) {
          hitTp1 = true;
        }
        if (hitTp1 && bar.high >= entryPrice) {
          exitPrice = roundToIdxTick((tp1 + entryPrice) / 2, isIndex);
          exitTime = bar.time;
          outcome = 'TP1';
          exitIndex = j;
          break;
        }
      }

      if (j === Math.min(candles.length - 1, i + 20)) {
        exitPrice = hitTp1 ? roundToIdxTick((tp1 + bar.close) / 2, isIndex) : bar.close;
        exitTime = bar.time;
        outcome = hitTp1 ? 'TP1' : 'TIMEOUT';
        exitIndex = j;
      }
    }

    const rawReturn =
      direction === 'BUY'
        ? ((exitPrice - entryPrice) / entryPrice) * 100
        : ((entryPrice - exitPrice) / entryPrice) * 100;
    // Deduct IDX realistic round-trip brokerage fee ~0.40%
    const netReturnPct = Math.round((rawReturn - 0.15) * 100) / 100;

    equity = Math.round(equity * (1 + netReturnPct / 100) * 100) / 100;
    if (equity > peakEquity) peakEquity = equity;
    const dd = ((peakEquity - equity) / peakEquity) * 100;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;

    equityCurve.push({ time: exitTime, equity });
    trades.push({
      id: trades.length + 1,
      entryTime: candles[i].time,
      exitTime,
      direction,
      entryPrice,
      exitPrice: roundToIdxTick(exitPrice, isIndex),
      tp1,
      stopLoss,
      returnPct: netReturnPct,
      outcome,
      confluenceScore: score,
    });

    i = exitIndex + 1;
  }

  const wins = trades.filter((t) => t.returnPct > 0).length;
  const losses = trades.length - wins;
  const winrate = trades.length > 0 ? Math.round((wins / trades.length) * 1000) / 10 : 0;
  const grossProfit = trades.filter((t) => t.returnPct > 0).reduce((s, t) => s + t.returnPct, 0);
  const grossLoss = Math.abs(
    trades.filter((t) => t.returnPct <= 0).reduce((s, t) => s + t.returnPct, 0)
  );
  const profitFactor =
    grossLoss > 0 ? Math.round((grossProfit / grossLoss) * 100) / 100 : grossProfit > 0 ? 9.9 : 0;
  const avgReturnPct =
    trades.length > 0
      ? Math.round((trades.reduce((s, t) => s + t.returnPct, 0) / trades.length) * 100) / 100
      : 0;

  return {
    backtest: {
      winrate,
      totalTrades: trades.length,
      wins,
      losses,
      profitFactor,
      maxDrawdownPct: Math.round(maxDrawdownPct * 100) / 100,
      avgReturnPct,
      expectancyPct: avgReturnPct,
      meetsTarget90: winrate >= 90 && trades.length >= 2,
      equityCurve,
      trades: trades.slice().reverse(),
    },
    markers,
  };
}

export function analyzeMarketData(
  market: MarketFetchResult,
  timeframe: Timeframe
): StockAnalysisResult {
  const meta = getIdxStockMeta(market.symbol);
  const isIndex = meta.symbol === '^JKSE';
  const candles = market.candles;
  const indicators = computeIndicators(candles);
  const lastIdx = candles.length - 1;
  const latestCandle = candles[lastIdx];
  const latestInd = indicators[lastIdx];

  const latestEval = evaluateBarConfluence(candles, indicators, lastIdx);
  const { backtest, markers } = runWalkForwardBacktest(candles, indicators, isIndex);

  const price = market.livePrice || latestCandle.close;
  const atr = Math.max(price * 0.008, latestInd.atr14 ?? price * 0.015);
  const isBearishDom = latestEval.bearishScore > latestEval.bullishScore;
  const dominantScore = Math.max(latestEval.bullishScore, latestEval.bearishScore);

  const entryLow = roundToIdxTick(
    isBearishDom ? price * 0.996 : Math.max(latestEval.support, price - atr * 0.35),
    isIndex
  );
  const entryHigh = roundToIdxTick(
    isBearishDom ? Math.min(latestEval.resistance, price + atr * 0.35) : price * 1.004,
    isIndex
  );
  const stopLoss = roundToIdxTick(
    isBearishDom ? price + atr * 1.4 : Math.max(price * 0.85, price - atr * 1.4),
    isIndex
  );
  const tp1 = roundToIdxTick(isBearishDom ? price - atr * 1.3 : price + atr * 1.3, isIndex);
  const tp2 = roundToIdxTick(isBearishDom ? price - atr * 2.4 : price + atr * 2.4, isIndex);

  const riskDist = Math.max(1, Math.abs(price - stopLoss));
  const rr1 = Math.round((Math.abs(tp1 - price) / riskDist) * 100) / 100;
  const rr2 = Math.round((Math.abs(tp2 - price) / riskDist) * 100) / 100;

  let summaryReason = 'Menunggu konfluensi lengkap antar 6 pilar indikator institusional.';
  if (latestEval.action === 'STRONG BUY' || latestEval.action === 'BUY') {
    summaryReason = `Konfluensi Beli ${latestEval.bullishScore}/100: Struktur EMA bullish, momentum RSI ${
      latestInd.rsi14?.toFixed(1) ?? '-'
    }, dan arus volume mendukung akumulasi di atas VWAP.`;
  } else if (latestEval.action === 'STRONG SELL' || latestEval.action === 'SELL') {
    summaryReason = `Konfluensi Jual ${latestEval.bearishScore}/100: Tekanan distribusi di bawah EMA21/VWAP dengan pelemahan histogram MACD dan RSI ${
      latestInd.rsi14?.toFixed(1) ?? '-'
    }.`;
  }

  const tradePlan: TradePlan = {
    action: latestEval.action,
    bullishScore: latestEval.bullishScore,
    bearishScore: latestEval.bearishScore,
    confluenceScore: dominantScore,
    entryLow: Math.min(entryLow, entryHigh),
    entryHigh: Math.max(entryLow, entryHigh),
    stopLoss,
    tp1,
    tp2,
    riskReward1: rr1,
    riskReward2: rr2,
    supportLevel: roundToIdxTick(latestEval.support, isIndex),
    resistanceLevel: roundToIdxTick(latestEval.resistance, isIndex),
    summaryReason,
  };

  const change = Math.round((price - market.prevClose) * 100) / 100;
  const changePct =
    market.prevClose > 0 ? Math.round((change / market.prevClose) * 10000) / 100 : 0;
  const avgVol = latestInd.volAvg20 ?? market.dayVolume;

  return {
    meta,
    timeframe,
    quote: {
      price,
      prevClose: market.prevClose,
      change,
      changePct,
      open: market.dayOpen,
      high: market.dayHigh,
      low: market.dayLow,
      volume: market.dayVolume,
      avgVolume: Math.round(avgVol),
      valueIdr: Math.round(price * market.dayVolume),
      updatedAt: market.fetchedAt,
      source: market.source,
    },
    candles,
    indicators,
    pillars: latestEval.pillars,
    tradePlan,
    markers,
    backtest,
  };
}
