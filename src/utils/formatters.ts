import type { SignalAction } from '../../server/types.ts';

export function formatIdr(value: number, isIndex = false): string {
  if (!Number.isFinite(value)) return '-';
  if (isIndex) {
    return value.toLocaleString('id-ID', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

export function formatPriceCompact(value: number, isIndex = false): string {
  if (!Number.isFinite(value)) return '-';
  if (isIndex) {
    return value.toLocaleString('id-ID', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return Math.round(value).toLocaleString('id-ID');
}

export function formatVolumeCompact(volume: number): string {
  if (!Number.isFinite(volume) || volume <= 0) return '0';
  if (volume >= 1_000_000_000) return `${(volume / 1_000_000_000).toFixed(2)} M`;
  if (volume >= 1_000_000) return `${(volume / 1_000_000).toFixed(2)} Jt`;
  if (volume >= 1_000) return `${(volume / 1_000).toFixed(1)} Rb`;
  return volume.toLocaleString('id-ID');
}

export function formatWibTime(input: number | string, includeDate = false): string {
  const date = typeof input === 'number' ? new Date(input * 1000) : new Date(input);
  if (Number.isNaN(date.getTime())) return '-';
  const options: Intl.DateTimeFormatOptions = includeDate
    ? {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }
    : {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      };
  return `${new Intl.DateTimeFormat('id-ID', options).format(date)} WIB`;
}

export function formatShortDateWib(unixSec: number): string {
  const date = new Date(unixSec * 1000);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  }).format(date);
}

export function getSignalTextLabel(action: SignalAction): string {
  switch (action) {
    case 'STRONG BUY':
      return 'BELI KUAT';
    case 'BUY':
      return 'BELI';
    case 'STRONG SELL':
      return 'JUAL KUAT';
    case 'SELL':
      return 'JUAL';
    default:
      return 'PANTAU';
  }
}

export function getSignalColorClasses(action: SignalAction): {
  text: string;
  subtleBg: string;
} {
  if (action === 'STRONG BUY' || action === 'BUY') {
    return {
      text: 'text-emerald-400',
      subtleBg: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25',
    };
  }
  if (action === 'STRONG SELL' || action === 'SELL') {
    return {
      text: 'text-rose-400',
      subtleBg: 'bg-rose-500/10 text-rose-400 border border-rose-500/25',
    };
  }
  return {
    text: 'text-amber-400',
    subtleBg: 'bg-amber-500/10 text-amber-400 border border-amber-500/25',
  };
}

export function playAlertTone(isBuy: boolean): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isBuy ? 587.33 : 440, now);
    osc.frequency.exponentialRampToValueAtTime(isBuy ? 880 : 329.63, now + 0.16);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    // Ignore autoplay restriction errors
  }
}
