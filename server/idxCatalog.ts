import type { IdxStockMeta } from './types.ts';

export const IHSG_META: IdxStockMeta = {
  symbol: '^JKSE',
  ticker: 'IHSG',
  name: 'Indeks Harga Saham Gabungan',
  sector: 'Indeks Komposit',
  indexTag: 'BEI',
};

export const DEFAULT_IDX_STOCKS: IdxStockMeta[] = [
  {
    symbol: 'BBCA.JK',
    ticker: 'BBCA',
    name: 'Bank Central Asia Tbk',
    sector: 'Perbankan',
    indexTag: 'LQ45',
  },
  {
    symbol: 'BBRI.JK',
    ticker: 'BBRI',
    name: 'Bank Rakyat Indonesia Tbk',
    sector: 'Perbankan',
    indexTag: 'LQ45',
  },
  {
    symbol: 'BMRI.JK',
    ticker: 'BMRI',
    name: 'Bank Mandiri (Persero) Tbk',
    sector: 'Perbankan',
    indexTag: 'LQ45',
  },
  {
    symbol: 'BBNI.JK',
    ticker: 'BBNI',
    name: 'Bank Negara Indonesia Tbk',
    sector: 'Perbankan',
    indexTag: 'LQ45',
  },
  {
    symbol: 'TLKM.JK',
    ticker: 'TLKM',
    name: 'Telkom Indonesia (Persero) Tbk',
    sector: 'Telekomunikasi',
    indexTag: 'LQ45',
  },
  {
    symbol: 'ASII.JK',
    ticker: 'ASII',
    name: 'Astra International Tbk',
    sector: 'Otomotif & Konglomerasi',
    indexTag: 'LQ45',
  },
  {
    symbol: 'ADRO.JK',
    ticker: 'ADRO',
    name: 'Alamtri Resources Indonesia Tbk',
    sector: 'Energi & Pertambangan',
    indexTag: 'LQ45',
  },
  {
    symbol: 'ANTM.JK',
    ticker: 'ANTM',
    name: 'Aneka Tambang Tbk',
    sector: 'Mineral & Logam',
    indexTag: 'LQ45',
  },
  {
    symbol: 'AMMN.JK',
    ticker: 'AMMN',
    name: 'Amman Mineral Internasional Tbk',
    sector: 'Mineral & Logam',
    indexTag: 'LQ45',
  },
  {
    symbol: 'BREN.JK',
    ticker: 'BREN',
    name: 'Barito Renewables Energy Tbk',
    sector: 'Energi Terbarukan',
    indexTag: 'IDX80',
  },
  {
    symbol: 'BRIS.JK',
    ticker: 'BRIS',
    name: 'Bank Syariah Indonesia Tbk',
    sector: 'Perbankan Syariah',
    indexTag: 'LQ45',
  },
  {
    symbol: 'ICBP.JK',
    ticker: 'ICBP',
    name: 'Indofood CBP Sukses Makmur Tbk',
    sector: 'Konsumer Primer',
    indexTag: 'LQ45',
  },
  {
    symbol: 'PGAS.JK',
    ticker: 'PGAS',
    name: 'Perusahaan Gas Negara Tbk',
    sector: 'Energi & Utilitas',
    indexTag: 'LQ45',
  },
  {
    symbol: 'PTBA.JK',
    ticker: 'PTBA',
    name: 'Bukit Asam Tbk',
    sector: 'Batu Bara',
    indexTag: 'LQ45',
  },
  {
    symbol: 'MDKA.JK',
    ticker: 'MDKA',
    name: 'Merdeka Copper Gold Tbk',
    sector: 'Mineral & Logam',
    indexTag: 'LQ45',
  },
  {
    symbol: 'UNTR.JK',
    ticker: 'UNTR',
    name: 'United Tractors Tbk',
    sector: 'Alat Berat & Energi',
    indexTag: 'LQ45',
  },
  {
    symbol: 'KLBF.JK',
    ticker: 'KLBF',
    name: 'Kalbe Farma Tbk',
    sector: 'Kesehatan',
    indexTag: 'LQ45',
  },
  {
    symbol: 'GOTO.JK',
    ticker: 'GOTO',
    name: 'GoTo Gojek Tokopedia Tbk',
    sector: 'Teknologi',
    indexTag: 'LQ45',
  },
];

const STOCK_MAP = new Map<string, IdxStockMeta>(
  [IHSG_META, ...DEFAULT_IDX_STOCKS].map((s) => [s.symbol, s])
);

export function normalizeIdxSymbol(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (cleaned === '^JKSE' || cleaned === 'IHSG') return '^JKSE';
  if (cleaned.endsWith('.JK')) return cleaned;
  if (/^[A-Z]{4}$/.test(cleaned)) return `${cleaned}.JK`;
  return cleaned;
}

export function isValidIdxSymbol(symbol: string): boolean {
  return /^(\^JKSE|[A-Z]{4}\.JK)$/.test(symbol);
}

export function getIdxStockMeta(symbol: string): IdxStockMeta {
  const norm = normalizeIdxSymbol(symbol);
  const found = STOCK_MAP.get(norm);
  if (found) return found;
  const ticker = norm.replace('.JK', '');
  return {
    symbol: norm,
    ticker,
    name: `${ticker} Tbk`,
    sector: 'Bursa Efek Indonesia',
    indexTag: 'IDX',
  };
}

/**
 * Official BEI (IDX) Fraksi Harga tick-size rounding.
 */
export function roundToIdxTick(price: number, isIndex = false): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  if (isIndex) return Math.round(price * 100) / 100;
  let tick = 1;
  if (price >= 5000) tick = 25;
  else if (price >= 2000) tick = 10;
  else if (price >= 500) tick = 5;
  else if (price >= 200) tick = 2;
  else tick = 1;

  return Math.max(tick, Math.round(price / tick) * tick);
}

export function getIdxMarketSessionLabel(): string {
  // Convert current time to WIB (UTC+7)
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const wib = new Date(utcMs + 7 * 3600000);
  const day = wib.getDay(); // 0 = Sun, 6 = Sat
  const hhmm = wib.getHours() * 100 + wib.getMinutes();

  if (day === 0 || day === 6) {
    return 'Bursa Tutup · Akhir Pekan (WIB)';
  }
  if (hhmm >= 845 && hhmm < 900) return 'Pra-Pembukaan BEI (WIB)';
  if (hhmm >= 900 && hhmm <= 1200) return 'Sesi I BEI Berlangsung (WIB)';
  if (hhmm > 1200 && hhmm < 1330) return 'Jeda Siang BEI (WIB)';
  if (hhmm >= 1330 && hhmm <= 1549) return 'Sesi II BEI Berlangsung (WIB)';
  if (hhmm >= 1550 && hhmm <= 1615) return 'Pra-Penutupan BEI (WIB)';
  return 'Pasca-Penutupan BEI (WIB)';
}
