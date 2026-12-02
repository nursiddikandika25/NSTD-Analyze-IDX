export type Timeframe = '15m' | '1h' | '1d' | '1wk';

export type SignalAction =
  | 'STRONG BUY'
  | 'BUY'
  | 'NEUTRAL'
  | 'SELL'
  | 'STRONG SELL';

export type DataSourceType = 'LIVE_YAHOO' | 'CACHED' | 'SIMULATED_FALLBACK';

export interface Candle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IdxStockMeta {
  symbol: string;
  ticker: string;
  name: string;
  sector: string;
  indexTag: string;
}

export interface IndicatorPoint {
  time: number;
  ema9: number | null;
  ema21: number | null;
  ema50: number | null;
  ema200: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  rsi14: number | null;
  stochK: number | null;
  stochD: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  vwap: number | null;
  atr14: number | null;
  volAvg20: number | null;
}

export interface PillarAnalysis {
  id: string;
  title: string;
  status: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  bullScore: number;
  bearScore: number;
  metricLabel: string;
  explanation: string;
}

export interface TradePlan {
  action: SignalAction;
  bullishScore: number;
  bearishScore: number;
  confluenceScore: number; // Dominant directional score 0-100
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  riskReward1: number;
  riskReward2: number;
  supportLevel: number;
  resistanceLevel: number;
  summaryReason: string;
}

export interface ChartSignalMarker {
  time: number;
  price: number;
  type: 'BUY' | 'SELL';
  score: number;
  label: string;
}

export interface BacktestTrade {
  id: number;
  entryTime: number;
  exitTime: number;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  exitPrice: number;
  tp1: number;
  stopLoss: number;
  returnPct: number;
  outcome: 'TP2' | 'TP1' | 'SL' | 'TIMEOUT';
  confluenceScore: number;
}

export interface BacktestSummary {
  winrate: number;
  totalTrades: number;
  wins: number;
  losses: number;
  profitFactor: number;
  maxDrawdownPct: number;
  avgReturnPct: number;
  expectancyPct: number;
  meetsTarget90: boolean;
  equityCurve: { time: number; equity: number }[];
  trades: BacktestTrade[];
}

export interface StockQuote {
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  avgVolume: number;
  valueIdr: number;
  updatedAt: string;
  source: DataSourceType;
}

export interface StockSummaryItem {
  meta: IdxStockMeta;
  quote: StockQuote;
  tradePlan: TradePlan;
  backtestWinrate: number;
  backtestTrades: number;
  profitFactor: number;
  rsi14: number | null;
  volumeRatio: number;
}

export interface StockAnalysisResult {
  meta: IdxStockMeta;
  timeframe: Timeframe;
  quote: StockQuote;
  candles: Candle[];
  indicators: IndicatorPoint[];
  pillars: PillarAnalysis[];
  tradePlan: TradePlan;
  markers: ChartSignalMarker[];
  backtest: BacktestSummary;
}

export interface MarketOverviewResponse {
  ihsg: StockSummaryItem | null;
  stocks: StockSummaryItem[];
  timeframe: Timeframe;
  lastScannedAt: string;
  marketSession: string;
}

export interface ChannelDeliveryStatus {
  sent: boolean;
  detail: string;
}

export interface AlertRecord {
  id: string;
  symbol: string;
  ticker: string;
  name: string;
  action: SignalAction;
  price: number;
  confluenceScore: number;
  winrate: number;
  entryLow: number;
  entryHigh: number;
  tp1: number;
  tp2: number;
  stopLoss: number;
  timeframe: Timeframe;
  reason: string;
  triggeredAt: string;
  channels: {
    dashboard: boolean;
    telegram: ChannelDeliveryStatus;
    email: ChannelDeliveryStatus;
  };
}

export interface NotificationConfig {
  telegramChatId: string;
  telegramEnabled: boolean;
  telegramBotConfigured: boolean;
  alertEmail: string;
  emailEnabled: boolean;
  smtpConfigured: boolean;
  minConfluenceScore: number;
  minWinratePct: number;
  signalFilter: 'ALL' | 'BUY_ONLY' | 'SELL_ONLY';
  cooldownMinutes: number;
  autoScanSeconds: number;
  soundAlertEnabled: boolean;
}

export interface FundamentalData {
  symbol: string;
  perTrailing: number | null;
  perForward: number | null;
  pbv: number | null;
  roePct: number | null;
  profitMarginPct: number | null;
  revenueGrowthPct: number | null;
  earningsGrowthPct: number | null;
  debtToEquity: number | null;
  dividendYieldPct: number | null;
  marketCapTrillionIdr: number | null;
  analystTargetPrice: number | null;
  analystUpsidePct: number | null;
  fundamentalScore: number;
  valuationLabel: 'MURAH' | 'WAJAR' | 'PREMIUM';
  summary: string;
  source: 'LIVE_YAHOO_FUNDAMENTAL' | 'UNAVAILABLE';
}

export interface MediaHeadlineItem {
  title: string;
  publisher: string;
  publishedAt: string;
  link: string;
  sentiment: 'POSITIF' | 'NETRAL' | 'NEGATIF';
}

export interface MediaSentimentData {
  symbol: string;
  sentimentScore: number;
  sentimentLabel: 'POSITIF' | 'NETRAL' | 'NEGATIF';
  summary: string;
  headlines: MediaHeadlineItem[];
  fetchedAt: string;
}

export interface Projection3Day {
  horizonDays: number;
  conservativeTargetPrice: number;
  conservativeReturnPct: number;
  optimisticTargetPrice: number;
  optimisticReturnPct: number;
  stopLossPrice: number;
  maxRiskPct: number;
  profitOn50MConservative: number;
  profitOn50MOptimistic: number;
  probabilityLabel: string;
}

export interface BuyRecommendationItem {
  meta: IdxStockMeta;
  price: number;
  changePct: number;
  compositeScore: number;
  actionLabel: 'STRONG BUY' | 'BUY' | 'ACCUMULATE' | 'WAIT' | 'AVOID';
  technicalBullScore: number;
  technicalSignal: SignalAction;
  backtestWinrate: number;
  backtestTrades: number;
  entryLow: number;
  entryHigh: number;
  fundamental: FundamentalData;
  media: MediaSentimentData;
  projection3d: Projection3Day;
  rationale: string;
}

export interface CategoryCounts {
  strongBuy: number;
  buy: number;
  accumulate: number;
  wait: number;
  avoid: number;
}

export interface BuyRecommendationsResponse {
  generatedAt: string;
  marketSession: string;
  buyableCount: number;
  categoryCounts: CategoryCounts;
  items: BuyRecommendationItem[];
}

export interface IntradayStrategyItem {
  meta: IdxStockMeta;
  strategy: 'BPJS' | 'BPJS_BESOK' | 'BSJP';
  status: 'SIAP ENTRY' | 'PANTAU' | 'TUNGGU';
  score: number; // 0-100
  price: number;
  changePct: number;
  entryLow: number;
  entryHigh: number;
  targetPrice: number;
  targetReturnPct: number;
  stopLossPrice: number;
  riskPct: number;
  winrate: number;
  backtestTrades: number;
  avgHistoricalReturnPct: number;
  volumeRatio: number;
  dayRangePositionPct: number; // 0-100 where close sits in day's low-high range
  rsi14: number | null;
  aboveVwap: boolean;
  lastCandleTimeWib: string;
  entrySchedule: string;
  exitSchedule: string;
  idealTimeWindow: string;
  reason: string;
}

export interface BpjsBsjpResponse {
  generatedAt: string;
  wibDateLabel: string;
  wibTimeLabel: string;
  wibDateTimeLabel: string;
  nextTradingDateLabel: string;
  marketSession: string;
  recommendedWindow: 'BPJS' | 'BSJP' | 'PERSIAPAN';
  bpjs: IntradayStrategyItem[];
  bpjsTomorrow: IntradayStrategyItem[];
  bsjp: IntradayStrategyItem[];
}

