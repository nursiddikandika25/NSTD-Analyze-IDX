import fs from 'fs';
import path from 'path';
import { DEFAULT_IDX_STOCKS, isValidIdxSymbol, normalizeIdxSymbol } from './idxCatalog.ts';
import type { AlertRecord, NotificationConfig } from './types.ts';

interface PersistedState {
  watchlist: string[];
  config: Omit<NotificationConfig, 'telegramBotConfigured' | 'smtpConfigured'>;
  alerts: AlertRecord[];
  lastTriggeredMap: Record<string, number>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.resolve(DATA_DIR, 'state.json');

function ensureSafeStatePath(targetPath: string): void {
  if (!targetPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid state file path');
  }
}

function getDefaultState(): PersistedState {
  return {
    watchlist: DEFAULT_IDX_STOCKS.map((s) => s.symbol),
    config: {
      telegramChatId: process.env.TELEGRAM_CHAT_ID || '',
      telegramEnabled: true,
      alertEmail: process.env.ALERT_EMAIL_TO || '',
      emailEnabled: true,
      minConfluenceScore: 76,
      minWinratePct: 80,
      signalFilter: 'ALL',
      cooldownMinutes: 60,
      autoScanSeconds: 45,
      soundAlertEnabled: true,
    },
    alerts: [],
    lastTriggeredMap: {},
  };
}

function loadState(): PersistedState {
  ensureSafeStatePath(STATE_FILE);
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STATE_FILE)) {
      const initial = getDefaultState();
      fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const defaults = getDefaultState();
    return {
      watchlist: Array.isArray(parsed.watchlist)
        ? parsed.watchlist.map(normalizeIdxSymbol).filter(isValidIdxSymbol)
        : defaults.watchlist,
      config: {
        ...defaults.config,
        ...(parsed.config || {}),
      },
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts.slice(0, 120) : [],
      lastTriggeredMap: parsed.lastTriggeredMap || {},
    };
  } catch {
    return getDefaultState();
  }
}

let state: PersistedState = loadState();

function persistState(): void {
  ensureSafeStatePath(STATE_FILE);
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist state:', err);
  }
}

export function getWatchlist(): string[] {
  return [...state.watchlist];
}

export function addToWatchlist(rawSymbol: string): string[] {
  const symbol = normalizeIdxSymbol(rawSymbol);
  if (!isValidIdxSymbol(symbol) || symbol === '^JKSE') {
    throw new Error('Masukkan kode saham IDX 4 huruf yang valid, misalnya BBCA atau ACES.JK');
  }
  if (!state.watchlist.includes(symbol)) {
    state.watchlist = [symbol, ...state.watchlist];
    persistState();
  }
  return getWatchlist();
}

export function removeFromWatchlist(rawSymbol: string): string[] {
  const symbol = normalizeIdxSymbol(rawSymbol);
  state.watchlist = state.watchlist.filter((s) => s !== symbol);
  persistState();
  return getWatchlist();
}

export function isTelegramBotConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_TOKEN.trim().length > 10);
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );
}

export function getNotificationConfig(): NotificationConfig {
  return {
    ...state.config,
    telegramChatId: state.config.telegramChatId || process.env.TELEGRAM_CHAT_ID || '',
    alertEmail: state.config.alertEmail || process.env.ALERT_EMAIL_TO || '',
    telegramBotConfigured: isTelegramBotConfigured(),
    smtpConfigured: isSmtpConfigured(),
  };
}

export function updateNotificationConfig(
  patch: Partial<Omit<NotificationConfig, 'telegramBotConfigured' | 'smtpConfigured'>>
): NotificationConfig {
  const next = { ...state.config };

  if (typeof patch.telegramChatId === 'string') {
    next.telegramChatId = patch.telegramChatId.trim().slice(0, 64);
  }
  if (typeof patch.telegramEnabled === 'boolean') {
    next.telegramEnabled = patch.telegramEnabled;
  }
  if (typeof patch.alertEmail === 'string') {
    next.alertEmail = patch.alertEmail.trim().slice(0, 120);
  }
  if (typeof patch.emailEnabled === 'boolean') {
    next.emailEnabled = patch.emailEnabled;
  }
  if (typeof patch.minConfluenceScore === 'number' && Number.isFinite(patch.minConfluenceScore)) {
    next.minConfluenceScore = Math.max(50, Math.min(95, Math.round(patch.minConfluenceScore)));
  }
  if (typeof patch.minWinratePct === 'number' && Number.isFinite(patch.minWinratePct)) {
    next.minWinratePct = Math.max(0, Math.min(95, Math.round(patch.minWinratePct)));
  }
  if (
    patch.signalFilter === 'ALL' ||
    patch.signalFilter === 'BUY_ONLY' ||
    patch.signalFilter === 'SELL_ONLY'
  ) {
    next.signalFilter = patch.signalFilter;
  }
  if (typeof patch.cooldownMinutes === 'number' && Number.isFinite(patch.cooldownMinutes)) {
    next.cooldownMinutes = Math.max(5, Math.min(1440, Math.round(patch.cooldownMinutes)));
  }
  if (typeof patch.autoScanSeconds === 'number' && Number.isFinite(patch.autoScanSeconds)) {
    next.autoScanSeconds = Math.max(20, Math.min(300, Math.round(patch.autoScanSeconds)));
  }
  if (typeof patch.soundAlertEnabled === 'boolean') {
    next.soundAlertEnabled = patch.soundAlertEnabled;
  }

  state.config = next;
  persistState();
  return getNotificationConfig();
}

export function getAlerts(): AlertRecord[] {
  return [...state.alerts];
}

export function recordAlert(alert: AlertRecord): void {
  state.alerts = [alert, ...state.alerts].slice(0, 120);
  state.lastTriggeredMap[`${alert.symbol}:${alert.action}`] = Date.now();
  persistState();
}

export function canTriggerAlert(symbol: string, action: string, cooldownMinutes: number): boolean {
  const key = `${symbol}:${action}`;
  const lastMs = state.lastTriggeredMap[key];
  if (!lastMs) return true;
  return Date.now() - lastMs >= cooldownMinutes * 60_000;
}
