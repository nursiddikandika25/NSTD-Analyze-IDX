import { getIdxStockMeta, isValidIdxSymbol, normalizeIdxSymbol } from './idxCatalog.ts';

export interface MediaHeadline {
  title: string;
  publisher: string;
  publishedAt: string;
  link: string;
  sentiment: 'POSITIF' | 'NETRAL' | 'NEGATIF';
}

export interface MediaSentimentSnapshot {
  symbol: string;
  sentimentScore: number; // 0-100
  sentimentLabel: 'POSITIF' | 'NETRAL' | 'NEGATIF';
  summary: string;
  headlines: MediaHeadline[];
  fetchedAt: string;
}

interface MediaCacheItem {
  data: MediaSentimentSnapshot;
  expiresAt: number;
}

const mediaCache = new Map<string, MediaCacheItem>();

const POSITIVE_KEYWORDS = [
  'borong',
  'net buy',
  'akumulasi',
  'menguat',
  'rebound',
  'melonjak',
  'laba naik',
  'dividen',
  'ekspansi',
  'rekomendasi beli',
  'buy',
  'target harga',
  'cetak laba',
  'tumbuh',
  'prospek cerah',
  'surplus',
  'rekor',
  'inflow',
  'tertinggi',
  'raih kontrak',
];

const NEGATIVE_KEYWORDS = [
  'jual bersih',
  'net sell',
  'anjlok',
  'melemah',
  'ambruk',
  'rugi',
  'laba turun',
  'koreksi',
  'tekanan jual',
  'gagal',
  'suspend',
  'downgrade',
  'outflow',
  'tertekan',
  'defisit',
  'utang',
  'merosot',
];

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .trim();
}

function classifyHeadlineSentiment(title: string): 'POSITIF' | 'NETRAL' | 'NEGATIF' {
  const lower = title.toLowerCase();
  let pos = 0;
  let neg = 0;
  for (const kw of POSITIVE_KEYWORDS) {
    if (lower.includes(kw)) pos++;
  }
  for (const kw of NEGATIVE_KEYWORDS) {
    if (lower.includes(kw)) neg++;
  }
  if (pos > neg) return 'POSITIF';
  if (neg > pos) return 'NEGATIF';
  return 'NETRAL';
}

function sanitizeNewsUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export async function fetchIdxMediaNews(rawSymbol: string): Promise<MediaSentimentSnapshot> {
  const symbol = normalizeIdxSymbol(rawSymbol);
  if (!isValidIdxSymbol(symbol)) {
    throw new Error('Kode saham tidak valid untuk pencarian berita.');
  }

  const cached = mediaCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const meta = getIdxStockMeta(symbol);
  const queryTerm = symbol === '^JKSE' ? 'IHSG bursa saham' : `saham ${meta.ticker}`;
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
    `${queryTerm} when:7d`
  )}&hl=id&gl=ID&ceid=ID:id`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const resp = await fetch(rssUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; IDXAlphaPulse/1.0)',
      },
    });
    clearTimeout(timer);

    if (!resp.ok) throw new Error(`RSS HTTP ${resp.status}`);
    const xml = await resp.text();

    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const headlines: MediaHeadline[] = [];

    for (const block of itemMatches.slice(0, 5)) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);

      const rawTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
      if (!rawTitle) continue;

      const publisher = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : 'Media Keuangan';
      const cleanTitle = rawTitle.replace(new RegExp(`\\s*-\\s*${publisher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '').trim();
      const link = linkMatch ? sanitizeNewsUrl(decodeXmlEntities(linkMatch[1])) : '';
      const publishedAt = pubDateMatch ? decodeXmlEntities(pubDateMatch[1]) : new Date().toUTCString();

      headlines.push({
        title: cleanTitle || rawTitle,
        publisher,
        publishedAt,
        link,
        sentiment: classifyHeadlineSentiment(cleanTitle || rawTitle),
      });
    }

    const posCount = headlines.filter((h) => h.sentiment === 'POSITIF').length;
    const negCount = headlines.filter((h) => h.sentiment === 'NEGATIF').length;

    let sentimentScore = 55;
    if (headlines.length > 0) {
      sentimentScore = Math.max(
        20,
        Math.min(95, Math.round(55 + (posCount - negCount) * 14))
      );
    }

    const sentimentLabel: MediaSentimentSnapshot['sentimentLabel'] =
      sentimentScore >= 65 ? 'POSITIF' : sentimentScore <= 42 ? 'NEGATIF' : 'NETRAL';

    const summary =
      headlines.length === 0
        ? `Belum ada berita media signifikan dalam 7 hari terakhir untuk ${meta.ticker}.`
        : `${headlines.length} berita media terbaru (${posCount} positif, ${negCount} negatif): "${headlines[0].title}" (${headlines[0].publisher}).`;

    const snapshot: MediaSentimentSnapshot = {
      symbol,
      sentimentScore,
      sentimentLabel,
      summary,
      headlines,
      fetchedAt: new Date().toISOString(),
    };

    mediaCache.set(symbol, {
      data: snapshot,
      expiresAt: Date.now() + 10 * 60_000,
    });
    return snapshot;
  } catch {
    return {
      symbol,
      sentimentScore: 50,
      sentimentLabel: 'NETRAL',
      summary: `Feed berita media untuk ${meta.ticker} sedang menyinkronkan ulang.`,
      headlines: [],
      fetchedAt: new Date().toISOString(),
    };
  }
}
