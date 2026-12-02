import nodemailer from 'nodemailer';
import { getNotificationConfig } from './storage.ts';
import type { AlertRecord, ChannelDeliveryStatus } from './types.ts';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIdr(val: number): string {
  return `Rp ${Math.round(val).toLocaleString('id-ID')}`;
}

export async function sendTelegramAlert(
  alert: AlertRecord,
  chatIdOverride?: string
): Promise<ChannelDeliveryStatus> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const cfg = getNotificationConfig();
  const chatId = (chatIdOverride || cfg.telegramChatId).trim();

  if (!cfg.telegramEnabled && !chatIdOverride) {
    return { sent: false, detail: 'Kanal Telegram dinonaktifkan oleh pengguna.' };
  }
  if (!token) {
    return {
      sent: false,
      detail: 'TELEGRAM_BOT_TOKEN belum dikonfigurasi di environment server.',
    };
  }
  if (!chatId) {
    return {
      sent: false,
      detail: 'Telegram Chat ID belum diisi pada pengaturan notifikasi.',
    };
  }

  const isBuy = alert.action.includes('BUY');
  const signalLabel = isBuy ? 'SINYAL BELI' : 'SINYAL JUAL';

  const text = [
    `<b>${escapeHtml(signalLabel)} · ${escapeHtml(alert.ticker)}</b> (${escapeHtml(alert.name)})`,
    `Aksi: <b>${escapeHtml(alert.action)}</b> · Timeframe ${escapeHtml(alert.timeframe)}`,
    `Harga Terakhir: <b>${escapeHtml(formatIdr(alert.price))}</b>`,
    `Skor Konfluensi: <b>${alert.confluenceScore}/100</b> · Backtest Winrate: <b>${alert.winrate.toFixed(1)}%</b>`,
    ``,
    `Area Entry: ${escapeHtml(formatIdr(alert.entryLow))} – ${escapeHtml(formatIdr(alert.entryHigh))}`,
    `Target Profit 1: ${escapeHtml(formatIdr(alert.tp1))}`,
    `Target Profit 2: ${escapeHtml(formatIdr(alert.tp2))}`,
    `Batas Stop Loss: ${escapeHtml(formatIdr(alert.stopLoss))}`,
    ``,
    `Analisa: ${escapeHtml(alert.reason)}`,
  ].join('\n');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    clearTimeout(timer);

    const data = (await resp.json()) as { ok?: boolean; description?: string };
    if (!resp.ok || !data.ok) {
      return {
        sent: false,
        detail: `Telegram API gagal: ${data.description || resp.statusText}`,
      };
    }

    return {
      sent: true,
      detail: `Terkirim ke Telegram Chat ID ${chatId}`,
    };
  } catch (err) {
    return {
      sent: false,
      detail: `Gagal menghubungi Telegram API: ${err instanceof Error ? err.message : 'Timeout'}`,
    };
  }
}

export async function sendEmailAlert(
  alert: AlertRecord,
  emailOverride?: string
): Promise<ChannelDeliveryStatus> {
  const cfg = getNotificationConfig();
  const recipient = (emailOverride || cfg.alertEmail).trim();

  if (!cfg.emailEnabled && !emailOverride) {
    return { sent: false, detail: 'Kanal Email dinonaktifkan oleh pengguna.' };
  }
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return {
      sent: false,
      detail: 'Alamat email penerima belum diisi atau tidak valid.',
    };
  }

  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true';
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || user;

  if (!host || !user || !pass) {
    return {
      sent: false,
      detail: 'SMTP_HOST, SMTP_USER, atau SMTP_PASS belum dikonfigurasi di environment server.',
    };
  }

  const isBuy = alert.action.includes('BUY');
  const accentHex = isBuy ? '#10B981' : '#EF4444';
  const subject = `[NSTD Analyze IDX] ${alert.action} ${alert.ticker} (${formatIdr(alert.price)}) · Skor ${alert.confluenceScore}/100`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0B0F17; color: #F1F5F9; padding: 24px; border-radius: 8px; max-width: 560px;">
      <div style="font-size: 12px; color: #94A3B8; margin-bottom: 8px;">NSTD Analyze IDX · Peringatan Trading Otomatis</div>
      <h2 style="margin: 0 0 12px 0; color: #FFFFFF; font-size: 20px;">
        <span style="color: ${accentHex};">${escapeHtml(alert.action)}</span> — ${escapeHtml(alert.ticker)} (${escapeHtml(alert.name)})
      </h2>
      <p style="margin: 0 0 16px 0; color: #CBD5E1; font-size: 14px; line-height: 1.5;">
        ${escapeHtml(alert.reason)}
      </p>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; color: #94A3B8;">Harga Terakhir</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; text-align: right; font-weight: 600;">${escapeHtml(formatIdr(alert.price))}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; color: #94A3B8;">Skor Konfluensi / Winrate</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; text-align: right; font-weight: 600;">${alert.confluenceScore}/100 · ${alert.winrate.toFixed(1)}%</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; color: #94A3B8;">Area Entry</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; text-align: right;">${escapeHtml(formatIdr(alert.entryLow))} – ${escapeHtml(formatIdr(alert.entryHigh))}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; color: #94A3B8;">Target Profit 1 / 2</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #1E293B; text-align: right; color: #10B981;">${escapeHtml(formatIdr(alert.tp1))} / ${escapeHtml(formatIdr(alert.tp2))}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #94A3B8;">Stop Loss</td>
          <td style="padding: 8px 0; text-align: right; color: #EF4444;">${escapeHtml(formatIdr(alert.stopLoss))}</td>
        </tr>
      </table>
      <div style="font-size: 11px; color: #64748B;">Timeframe ${escapeHtml(alert.timeframe)} · Waktu Pemicu ${escapeHtml(alert.triggeredAt)}</div>
    </div>
  `;

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from,
      to: recipient,
      subject,
      html,
      text: `${alert.action} ${alert.ticker} (${formatIdr(alert.price)}) - Skor ${alert.confluenceScore}/100 - Winrate ${alert.winrate.toFixed(1)}% - Entry ${formatIdr(alert.entryLow)}-${formatIdr(alert.entryHigh)}, TP1 ${formatIdr(alert.tp1)}, SL ${formatIdr(alert.stopLoss)}`,
    });

    return {
      sent: true,
      detail: `Email terkirim ke ${recipient}`,
    };
  } catch (err) {
    return {
      sent: false,
      detail: `Gagal mengirim email SMTP: ${err instanceof Error ? err.message : 'Error'}`,
    };
  }
}

export async function dispatchAllNotificationChannels(
  alert: AlertRecord
): Promise<AlertRecord> {
  const [telegram, email] = await Promise.all([
    sendTelegramAlert(alert),
    sendEmailAlert(alert),
  ]);

  return {
    ...alert,
    channels: {
      dashboard: true,
      telegram,
      email,
    },
  };
}
