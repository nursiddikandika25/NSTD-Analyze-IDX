import { isValidIdxSymbol, normalizeIdxSymbol } from './idxCatalog.ts';

export interface FundamentalSnapshot {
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
  fundamentalScore: number; // 0-100
  valuationLabel: 'MURAH' | 'WAJAR' | 'PREMIUM';
  summary: string;
  source: 'LIVE_YAHOO_FUNDAMENTAL' | 'UNAVAILABLE';
}

interface YahooCrumbSession {
  cookie: string;
  crumb: string;
  expiresAt: number;
}

interface FundamentalCacheItem {
  data: FundamentalSnapshot;
  expiresAt: number;
}

let crumbSession: YahooCrumbSession | null = null;
const fundCache = new Map<string, FundamentalCacheItem>();

async function getYahooCrumb(): Promise<YahooCrumbSession | null> {
  if (crumbSession && crumbSession.expiresAt > Date.now()) {
    return crumbSession;
  }

  try {
    const c1 = new AbortController();
    const t1 = setTimeout(() => c1.abort(), 5000);
    const initResp = await fetch('https://fc.yahoo.com', {
      signal: c1.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; IDXAlphaPulse/1.0)' },
    });
    clearTimeout(t1);

    const rawCookieHeader =
      typeof initResp.headers.getSetCookie === 'function'
        ? initResp.headers.getSetCookie()
        : [initResp.headers.get('set-cookie') || ''];

    const cookie = rawCookieHeader
      .map((c) => c.split(';')[0].trim())
      .filter(Boolean)
      .join('; ');

    if (!cookie) return null;

    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 5000);
    const crumbResp = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
      signal: c2.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; IDXAlphaPulse/1.0)',
        Cookie: cookie,
      },
    });
    clearTimeout(t2);

    if (!crumbResp.ok) return null;
    const crumb = (await crumbResp.text()).trim();
    if (!crumb || crumb.includes('<')) return null;

    crumbSession = {
      cookie,
      crumb,
      expiresAt: Date.now() + 20 * 60_000,
    };
    return crumbSession;
  } catch {
    return null;
  }
}

function numRaw(obj: unknown): number | null {
  if (obj && typeof obj === 'object' && 'raw' in obj) {
    const val = (obj as { raw?: unknown }).raw;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
  }
  if (typeof obj === 'number' && Number.isFinite(obj)) return obj;
  return null;
}

export async function fetchIdxFundamentals(
  rawSymbol: string,
  currentPrice: number
): Promise<FundamentalSnapshot> {
  const symbol = normalizeIdxSymbol(rawSymbol);
  if (!isValidIdxSymbol(symbol) || symbol === '^JKSE') {
    return {
      symbol,
      perTrailing: null,
      perForward: null,
      pbv: null,
      roePct: null,
      profitMarginPct: null,
      revenueGrowthPct: null,
      earningsGrowthPct: null,
      debtToEquity: null,
      dividendYieldPct: null,
      marketCapTrillionIdr: null,
      analystTargetPrice: null,
      analystUpsidePct: null,
      fundamentalScore: 50,
      valuationLabel: 'WAJAR',
      summary: 'Data fundamental tidak berlaku untuk indeks komposit.',
      source: 'UNAVAILABLE',
    };
  }

  const cached = fundCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const session = await getYahooCrumb();
  if (!session) {
    return {
      symbol,
      perTrailing: null,
      perForward: null,
      pbv: null,
      roePct: null,
      profitMarginPct: null,
      revenueGrowthPct: null,
      earningsGrowthPct: null,
      debtToEquity: null,
      dividendYieldPct: null,
      marketCapTrillionIdr: null,
      analystTargetPrice: null,
      analystUpsidePct: null,
      fundamentalScore: 50,
      valuationLabel: 'WAJAR',
      summary: 'Data fundamental tidak tersedia sementara.',
      source: 'UNAVAILABLE',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
      symbol
    )}?modules=summaryDetail,financialData,defaultKeyStatistics&crumb=${encodeURIComponent(
      session.crumb
    )}`;

    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; IDXAlphaPulse/1.0)',
        Cookie: session.cookie,
      },
    });
    clearTimeout(timer);

    if (resp.status === 401) {
      crumbSession = null;
      throw new Error('Crumb expired');
    }
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const json = (await resp.json()) as {
      quoteSummary?: {
        result?: Array<{
          summaryDetail?: Record<string, unknown>;
          financialData?: Record<string, unknown>;
          defaultKeyStatistics?: Record<string, unknown>;
        }>;
      };
    };

    const res = json.quoteSummary?.result?.[0];
    if (!res) throw new Error('Empty quoteSummary');

    const sd = res.summaryDetail || {};
    const fd = res.financialData || {};
    const ks = res.defaultKeyStatistics || {};

    const perTrailing = numRaw(sd.trailingPE);
    const perForward = numRaw(sd.forwardPE) ?? numRaw(ks.forwardPE);
    const rawPbv = numRaw(ks.priceToBook);
    const pbv = rawPbv !== null && rawPbv > 0 && rawPbv <= 50 ? rawPbv : null;
    const roe = numRaw(fd.returnOnEquity);
    const roePct = roe !== null ? Math.round(roe * 1000) / 10 : null;
    const pm = numRaw(fd.profitMargins) ?? numRaw(ks.profitMargins);
    const profitMarginPct = pm !== null ? Math.round(pm * 1000) / 10 : null;
    const revG = numRaw(fd.revenueGrowth);
    const revenueGrowthPct = revG !== null ? Math.round(revG * 1000) / 10 : null;
    const earnG = numRaw(fd.earningsGrowth);
    const earningsGrowthPct = earnG !== null ? Math.round(earnG * 1000) / 10 : null;
    const dte = numRaw(fd.debtToEquity);
    const debtToEquity = dte !== null ? Math.round(dte * 10) / 10 : null;
    const divY = numRaw(sd.dividendYield);
    const dividendYieldPct = divY !== null ? Math.round(divY * 10000) / 100 : null;
    const mcap = numRaw(sd.marketCap);
    const marketCapTrillionIdr =
      mcap !== null ? Math.round((mcap / 1_000_000_000_000) * 10) / 10 : null;
    const analystTargetPrice = numRaw(fd.targetMeanPrice);
    const analystUpsidePct =
      analystTargetPrice !== null && currentPrice > 0
        ? Math.round(((analystTargetPrice - currentPrice) / currentPrice) * 1000) / 10
        : null;

    // Score fundamental quality & valuation (0-100)
    let score = 45;
    if (perTrailing !== null) {
      if (perTrailing > 0 && perTrailing <= 12) score += 14;
      else if (perTrailing > 12 && perTrailing <= 18) score += 9;
      else if (perTrailing > 30 || perTrailing < 0) score -= 8;
    }
    if (pbv !== null) {
      if (pbv > 0 && pbv <= 1.5) score += 10;
      else if (pbv > 1.5 && pbv <= 2.8) score += 5;
      else if (pbv > 5) score -= 6;
    }
    if (roePct !== null) {
      if (roePct >= 18) score += 14;
      else if (roePct >= 12) score += 9;
      else if (roePct < 5) score -= 8;
    }
    if (earningsGrowthPct !== null) {
      if (earningsGrowthPct >= 10) score += 10;
      else if (earningsGrowthPct >= 0) score += 4;
      else if (earningsGrowthPct < -15) score -= 8;
    }
    if (dividendYieldPct !== null && dividendYieldPct >= 3) {
      score += 6;
    }
    if (analystUpsidePct !== null) {
      if (analystUpsidePct >= 15) score += 8;
      else if (analystUpsidePct >= 5) score += 4;
      else if (analystUpsidePct < -5) score -= 6;
    }

    const fundamentalScore = Math.max(15, Math.min(98, Math.round(score)));
    const valuationLabel: FundamentalSnapshot['valuationLabel'] =
      (perTrailing !== null && perTrailing > 0 && perTrailing <= 13) ||
      (pbv !== null && pbv > 0 && pbv <= 1.4)
        ? 'MURAH'
        : (perTrailing !== null && perTrailing > 25) || (pbv !== null && pbv > 3.8)
          ? 'PREMIUM'
          : 'WAJAR';

    const parts: string[] = [];
    if (perTrailing !== null) parts.push(`PER ${perTrailing.toFixed(1)}x`);
    if (pbv !== null) parts.push(`PBV ${pbv.toFixed(2)}x`);
    if (roePct !== null) parts.push(`ROE ${roePct.toFixed(1)}%`);
    if (dividendYieldPct !== null && dividendYieldPct > 0) {
      parts.push(`Dividen ${dividendYieldPct.toFixed(2)}%`);
    }
    if (analystUpsidePct !== null) {
      parts.push(
        `Potensi target analis ${analystUpsidePct >= 0 ? '+' : ''}${analystUpsidePct.toFixed(1)}%`
      );
    }

    const snapshot: FundamentalSnapshot = {
      symbol,
      perTrailing: perTrailing !== null ? Math.round(perTrailing * 10) / 10 : null,
      perForward: perForward !== null ? Math.round(perForward * 10) / 10 : null,
      pbv: pbv !== null ? Math.round(pbv * 100) / 100 : null,
      roePct,
      profitMarginPct,
      revenueGrowthPct,
      earningsGrowthPct,
      debtToEquity,
      dividendYieldPct,
      marketCapTrillionIdr,
      analystTargetPrice: analystTargetPrice !== null ? Math.round(analystTargetPrice) : null,
      analystUpsidePct,
      fundamentalScore,
      valuationLabel,
      summary:
        parts.length > 0
          ? `Valuasi ${valuationLabel}: ${parts.join(' · ')}.`
          : 'Metrik fundamental tersedia secara parsial.',
      source: 'LIVE_YAHOO_FUNDAMENTAL',
    };

    fundCache.set(symbol, {
      data: snapshot,
      expiresAt: Date.now() + 15 * 60_000,
    });
    return snapshot;
  } catch {
    return {
      symbol,
      perTrailing: null,
      perForward: null,
      pbv: null,
      roePct: null,
      profitMarginPct: null,
      revenueGrowthPct: null,
      earningsGrowthPct: null,
      debtToEquity: null,
      dividendYieldPct: null,
      marketCapTrillionIdr: null,
      analystTargetPrice: null,
      analystUpsidePct: null,
      fundamentalScore: 55,
      valuationLabel: 'WAJAR',
      summary: 'Data fundamental sedang menyinkronkan ulang.',
      source: 'UNAVAILABLE',
    };
  }
}
