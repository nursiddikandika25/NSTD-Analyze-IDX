import { analyzeMarketData } from './analysis.ts';
import { fetchIdxFundamentals } from './fundamentals.ts';
import { getIdxMarketSessionLabel, roundToIdxTick } from './idxCatalog.ts';
import { fetchIdxMarketData } from './marketData.ts';
import { fetchIdxMediaNews } from './newsMedia.ts';
import { getWatchlist } from './storage.ts';
import type {
  BuyRecommendationItem,
  BuyRecommendationsResponse,
  Projection3Day,
  StockAnalysisResult,
} from './types.ts';

function build3DayProjection(
  dailyAnalysis: StockAnalysisResult,
  compositeScore: number,
  analystUpsidePct: number | null
): Projection3Day {
  const price = dailyAnalysis.quote.price;
  const lastInd = dailyAnalysis.indicators[dailyAnalysis.indicators.length - 1];
  const dailyAtr = Math.max(price * 0.012, lastInd?.atr14 ?? price * 0.02);

  // 3-day volatility envelope: sqrt(3) * ATR(14), adjusted by composite conviction
  const convictionFactor = 0.65 + (compositeScore / 100) * 0.65;
  const expectedMove3d = dailyAtr * 1.732 * convictionFactor;

  const capByAnalyst =
    analystUpsidePct !== null && analystUpsidePct > 2
      ? Math.min(expectedMove3d * 1.35, price * (Math.min(18, analystUpsidePct) / 100))
      : expectedMove3d * 1.25;

  const conservativeTargetPrice = roundToIdxTick(
    Math.max(price * 1.012, price + expectedMove3d * 0.65)
  );
  const optimisticTargetPrice = roundToIdxTick(
    Math.max(conservativeTargetPrice * 1.01, price + Math.max(expectedMove3d * 1.15, capByAnalyst * 0.45))
  );
  const stopLossPrice = roundToIdxTick(Math.max(price * 0.9, price - dailyAtr * 1.25));

  const conservativeReturnPct =
    Math.round(((conservativeTargetPrice - price) / price) * 10000) / 100;
  const optimisticReturnPct =
    Math.round(((optimisticTargetPrice - price) / price) * 10000) / 100;
  const maxRiskPct = Math.round(((price - stopLossPrice) / price) * 10000) / 100;

  const sampleCapital = 50_000_000;
  const profitOn50MConservative = Math.round((sampleCapital * conservativeReturnPct) / 100);
  const profitOn50MOptimistic = Math.round((sampleCapital * optimisticReturnPct) / 100);

  const probabilityLabel =
    compositeScore >= 76 && dailyAnalysis.backtest.winrate >= 85
      ? 'Probabilitas Tinggi (Konfluensi + Fundamental + Media Selaras)'
      : compositeScore >= 64
        ? 'Probabilitas Moderat-Tinggi (Momentum Terukur)'
        : 'Pantau Konfirmasi Volume';

  return {
    horizonDays: 3,
    conservativeTargetPrice,
    conservativeReturnPct,
    optimisticTargetPrice,
    optimisticReturnPct,
    stopLossPrice,
    maxRiskPct,
    profitOn50MConservative,
    profitOn50MOptimistic,
    probabilityLabel,
  };
}

export async function generateBuyRecommendations(
  onlySymbol?: string
): Promise<BuyRecommendationsResponse> {
  const symbols = onlySymbol ? [onlySymbol] : getWatchlist();
  const items: BuyRecommendationItem[] = [];

  for (let i = 0; i < symbols.length; i += 4) {
    const batch = symbols.slice(i, i + 4);
    const batchResults = await Promise.all(
      batch.map(async (sym): Promise<BuyRecommendationItem | null> => {
        try {
          const dailyMarket = await fetchIdxMarketData(sym, '1d', false);
          const dailyAnalysis = analyzeMarketData(dailyMarket, '1d');

          const [fundamental, media] = await Promise.all([
            fetchIdxFundamentals(sym, dailyAnalysis.quote.price),
            fetchIdxMediaNews(sym),
          ]);

          const techBull = dailyAnalysis.tradePlan.bullishScore;
          const techBear = dailyAnalysis.tradePlan.bearishScore;
          const compositeScore = Math.round(
            techBull * 0.52 +
              fundamental.fundamentalScore * 0.28 +
              media.sentimentScore * 0.2
          );

          let actionLabel: BuyRecommendationItem['actionLabel'] = 'WAIT';
          if (
            dailyAnalysis.tradePlan.action === 'SELL' ||
            dailyAnalysis.tradePlan.action === 'STRONG SELL' ||
            (techBear >= 58 && techBear > techBull + 10)
          ) {
            actionLabel = 'AVOID';
          } else if (compositeScore >= 72 && techBull >= 65 && techBear <= 35) {
            actionLabel = 'STRONG BUY';
          } else if (compositeScore >= 62 && techBull >= 52 && techBear <= 42) {
            actionLabel = 'BUY';
          } else if (
            compositeScore >= 55 &&
            fundamental.fundamentalScore >= 65 &&
            media.sentimentScore >= 55 &&
            techBear <= 48
          ) {
            actionLabel = 'ACCUMULATE';
          }

          const projection3d = build3DayProjection(
            dailyAnalysis,
            compositeScore,
            fundamental.analystUpsidePct
          );

          const rationale = [
            `Teknikal harian (${techBull}/100, Winrate ${dailyAnalysis.backtest.winrate.toFixed(
              1
            )}%)`,
            fundamental.summary,
            media.headlines[0]
              ? `Media (${media.sentimentLabel}): "${media.headlines[0].title}"`
              : media.summary,
          ].join(' ');

          return {
            meta: dailyAnalysis.meta,
            price: dailyAnalysis.quote.price,
            changePct: dailyAnalysis.quote.changePct,
            compositeScore,
            actionLabel,
            technicalBullScore: techBull,
            technicalSignal: dailyAnalysis.tradePlan.action,
            backtestWinrate: dailyAnalysis.backtest.winrate,
            backtestTrades: dailyAnalysis.backtest.totalTrades,
            entryLow: dailyAnalysis.tradePlan.entryLow,
            entryHigh: dailyAnalysis.tradePlan.entryHigh,
            fundamental,
            media,
            projection3d,
            rationale,
          };
        } catch {
          return null;
        }
      })
    );

    for (const r of batchResults) {
      if (r) items.push(r);
    }
  }

  // Sort by buy action priority first, then composite score
  const rankOrder: Record<BuyRecommendationItem['actionLabel'], number> = {
    'STRONG BUY': 4,
    BUY: 3,
    ACCUMULATE: 2,
    WAIT: 1,
    AVOID: 0,
  };

  items.sort((a, b) => {
    const rankDiff = rankOrder[b.actionLabel] - rankOrder[a.actionLabel];
    if (rankDiff !== 0) return rankDiff;
    return b.compositeScore - a.compositeScore;
  });

  const categoryCounts = {
    strongBuy: items.filter((i) => i.actionLabel === 'STRONG BUY').length,
    buy: items.filter((i) => i.actionLabel === 'BUY').length,
    accumulate: items.filter((i) => i.actionLabel === 'ACCUMULATE').length,
    wait: items.filter((i) => i.actionLabel === 'WAIT').length,
    avoid: items.filter((i) => i.actionLabel === 'AVOID').length,
  };

  const buyableCount =
    categoryCounts.strongBuy + categoryCounts.buy + categoryCounts.accumulate;

  return {
    generatedAt: new Date().toISOString(),
    marketSession: getIdxMarketSessionLabel(),
    buyableCount,
    categoryCounts,
    items,
  };
}
