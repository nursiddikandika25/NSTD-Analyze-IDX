import { useEffect, useState } from 'react';
import { Bell, Mail, Send, CheckCircle2, AlertCircle } from 'lucide-react';
import type { AlertRecord, NotificationConfig } from '../../server/types.ts';
import { formatIdr, formatWibTime, getSignalColorClasses, getSignalTextLabel } from '../utils/formatters.ts';

interface NotificationViewProps {
  config: NotificationConfig | null;
  alerts: AlertRecord[];
  onSaveConfig: (patch: Partial<NotificationConfig>) => Promise<NotificationConfig>;
  onSendTest: (telegramChatId: string, alertEmail: string) => Promise<AlertRecord>;
}

export function NotificationView({
  config,
  alerts,
  onSaveConfig,
  onSendTest,
}: NotificationViewProps) {
  const [telegramChatId, setTelegramChatId] = useState('');
  const [telegramEnabled, setTelegramEnabled] = useState(true);
  const [alertEmail, setAlertEmail] = useState('');
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [minConfluenceScore, setMinConfluenceScore] = useState(76);
  const [minWinratePct, setMinWinratePct] = useState(80);
  const [signalFilter, setSignalFilter] = useState<'ALL' | 'BUY_ONLY' | 'SELL_ONLY'>('ALL');
  const [cooldownMinutes, setCooldownMinutes] = useState(60);
  const [autoScanSeconds, setAutoScanSeconds] = useState(45);
  const [soundAlertEnabled, setSoundAlertEnabled] = useState(true);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [testResult, setTestResult] = useState<AlertRecord | null>(null);

  useEffect(() => {
    if (!config) return;
    setTelegramChatId(config.telegramChatId);
    setTelegramEnabled(config.telegramEnabled);
    setAlertEmail(config.alertEmail);
    setEmailEnabled(config.emailEnabled);
    setMinConfluenceScore(config.minConfluenceScore);
    setMinWinratePct(config.minWinratePct);
    setSignalFilter(config.signalFilter);
    setCooldownMinutes(config.cooldownMinutes);
    setAutoScanSeconds(config.autoScanSeconds);
    setSoundAlertEnabled(config.soundAlertEnabled);
  }, [config]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveConfig({
        telegramChatId,
        telegramEnabled,
        alertEmail,
        emailEnabled,
        minConfluenceScore,
        minWinratePct,
        signalFilter,
        cooldownMinutes,
        autoScanSeconds,
        soundAlertEnabled,
      });
      setFeedback({ ok: true, text: 'Pengaturan notifikasi dan aturan pemicu berhasil disimpan.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotification = async () => {
    setTesting(true);
    setFeedback(null);
    setTestResult(null);
    try {
      await onSaveConfig({
        telegramChatId,
        telegramEnabled,
        alertEmail,
        emailEnabled,
      });
      const result = await onSendTest(telegramChatId, alertEmail);
      setTestResult(result);
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal mengirim uji notifikasi',
      });
    } finally {
      setTesting(false);
    }
  };

  const requestDesktopPermission = async () => {
    if (!('Notification' in window)) {
      setFeedback({ ok: false, text: 'Browser ini tidak mendukung Desktop Notification API.' });
      return;
    }
    const perm = await Notification.requestPermission();
    setFeedback({
      ok: perm === 'granted',
      text:
        perm === 'granted'
          ? 'Izin notifikasi desktop browser aktif.'
          : 'Izin notifikasi desktop ditolak oleh browser.',
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-100">
          Otomasi Peringatan Telegram & Email
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Konfigurasi tujuan pengiriman sinyal Beli/Jual instan beserta ambang batas konfluensi dan winrate backtest.
        </p>
      </div>

      {/* Server Credentials Status Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Send className="h-4 w-4 text-sky-400" />
              <span>Bot Telegram Server</span>
            </div>
            <span
              className={`text-xs font-medium ${
                config?.telegramBotConfigured ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {config?.telegramBotConfigured ? 'Token Server Aktif' : 'Menunggu Secret Server'}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            {config?.telegramBotConfigured
              ? 'Server telah terhubung dengan TELEGRAM_BOT_TOKEN. Masukkan Chat ID Telegram Anda di bawah untuk menerima sinyal.'
              : 'Tambahkan TELEGRAM_BOT_TOKEN (dari @BotFather) pada panel Secrets / Environment Server agar pengiriman Telegram berjalan otomatis.'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Mail className="h-4 w-4 text-blue-400" />
              <span>SMTP Mailer Server</span>
            </div>
            <span
              className={`text-xs font-medium ${
                config?.smtpConfigured ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {config?.smtpConfigured ? 'SMTP Server Aktif' : 'Menunggu Secret Server'}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            {config?.smtpConfigured
              ? 'Kredensial SMTP server siap mengirim email peringatan lengkap dengan area Entry, TP1, TP2, dan Stop Loss.'
              : 'Tambahkan SMTP_HOST, SMTP_USER, dan SMTP_PASS pada panel Secrets / Environment Server untuk mengaktifkan pengiriman Email.'}
          </p>
        </div>
      </div>

      {/* Main Configuration Form */}
      <form
        onSubmit={handleSave}
        className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-5"
      >
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Telegram Target */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-slate-100" htmlFor="tg-chat-id">
                Telegram Chat ID Penerima
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={telegramEnabled}
                  onChange={(e) => setTelegramEnabled(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0B0F17] text-blue-600"
                />
                <span>Aktifkan Telegram</span>
              </label>
            </div>
            <input
              id="tg-chat-id"
              type="text"
              value={telegramChatId}
              onChange={(e) => setTelegramChatId(e.target.value)}
              placeholder="Contoh: 123456789 atau -1001234567890"
              className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <p className="text-xs text-slate-400">
              Dapatkan Chat ID Anda dengan mengirim pesan ke @userinfobot di Telegram, lalu kirim /start ke bot Anda.
            </p>
          </div>

          {/* Email Target */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-slate-100" htmlFor="alert-email">
                Alamat Email Penerima
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0B0F17] text-blue-600"
                />
                <span>Aktifkan Email</span>
              </label>
            </div>
            <input
              id="alert-email"
              type="email"
              value={alertEmail}
              onChange={(e) => setAlertEmail(e.target.value)}
              placeholder="nama@domain.com"
              className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <p className="text-xs text-slate-400">
              Notifikasi HTML berisi ringkasan 6 pilar, zona entry, TP1/TP2, dan Stop Loss akan dikirim langsung ke alamat ini.
            </p>
          </div>
        </div>

        {/* Strategy Trigger Rules */}
        <div className="border-t border-slate-800 pt-5">
          <h3 className="text-sm font-semibold text-slate-100">Aturan Filter Pemicu Otomatis</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-400">
                Skor Konfluensi Min. ({minConfluenceScore}/100)
              </span>
              <input
                type="range"
                min={55}
                max={92}
                value={minConfluenceScore}
                onChange={(e) => setMinConfluenceScore(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-400">
                Winrate Backtest Min. ({minWinratePct}%)
              </span>
              <input
                type="range"
                min={50}
                max={95}
                step={5}
                value={minWinratePct}
                onChange={(e) => setMinWinratePct(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-400">Jenis Sinyal</span>
              <select
                value={signalFilter}
                onChange={(e) =>
                  setSignalFilter(e.target.value as 'ALL' | 'BUY_ONLY' | 'SELL_ONLY')
                }
                className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Sinyal Beli & Jual</option>
                <option value="BUY_ONLY">Sinyal Beli Saja</option>
                <option value="SELL_ONLY">Sinyal Jual Saja</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-400">Cooldown per Emiten (Menit)</span>
              <input
                type="number"
                min={5}
                max={1440}
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-5">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={soundAlertEnabled}
                  onChange={(e) => setSoundAlertEnabled(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0B0F17] text-blue-600"
                />
                <span>Aktifkan Suara Peringatan di Browser</span>
              </label>

              <button
                type="button"
                onClick={requestDesktopPermission}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Izinkan Notifikasi Desktop Browser</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Interval Scan Otomatis:</span>
              <select
                value={autoScanSeconds}
                onChange={(e) => setAutoScanSeconds(Number(e.target.value))}
                className="rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
              >
                <option value={20}>20 detik</option>
                <option value={45}>45 detik</option>
                <option value={60}>60 detik</option>
                <option value={120}>120 detik</option>
              </select>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
            <button
              type="button"
              onClick={handleTestNotification}
              disabled={testing}
              className="rounded-lg border border-slate-700 bg-[#0B0F17] px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-600 hover:text-white disabled:opacity-50 whitespace-nowrap"
            >
              {testing ? 'Mengirim Uji...' : 'Kirim Uji Telegram & Email'}
            </button>
          </div>

          {feedback && (
            <div
              className={`flex items-center gap-1.5 text-xs ${
                feedback.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>

        {testResult && (
          <div className="rounded-md border border-slate-800 bg-[#0B0F17] p-3.5 text-xs space-y-1.5">
            <div className="font-semibold text-slate-200">Hasil Pengiriman Uji Notifikasi:</div>
            <div className={testResult.channels.telegram.sent ? 'text-emerald-400' : 'text-amber-400'}>
              Telegram: {testResult.channels.telegram.detail}
            </div>
            <div className={testResult.channels.email.sent ? 'text-emerald-400' : 'text-amber-400'}>
              Email: {testResult.channels.email.detail}
            </div>
          </div>
        )}
      </form>

      {/* Alert Delivery History Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#111827]">
        <div className="border-b border-slate-800 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Log Pengiriman Peringatan ({alerts.length})
          </h3>
        </div>
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-[#0E131D] text-slate-400">
              <th className="px-4 py-2.5 font-medium">Waktu (WIB)</th>
              <th className="px-4 py-2.5 font-medium">Emiten</th>
              <th className="px-4 py-2.5 font-medium">Sinyal</th>
              <th className="px-4 py-2.5 text-right font-medium">Harga</th>
              <th className="px-4 py-2.5 text-right font-medium">Skor / WR</th>
              <th className="px-4 py-2.5 font-medium">Status Telegram</th>
              <th className="px-4 py-2.5 font-medium">Status Email</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {alerts.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Belum ada riwayat pengiriman notifikasi.
                </td>
              </tr>
            ) : (
              alerts.map((a) => {
                const sig = getSignalColorClasses(a.action);
                return (
                  <tr key={a.id} className="hover:bg-[#161E2E]">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-300">
                      {formatWibTime(a.triggeredAt, true)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-100">{a.ticker}</td>
                    <td className={`px-4 py-2.5 font-semibold ${sig.text}`}>
                      {getSignalTextLabel(a.action)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                      {formatIdr(a.price)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                      {a.confluenceScore} · {a.winrate.toFixed(0)}%
                    </td>
                    <td
                      className={`px-4 py-2.5 ${
                        a.channels.telegram.sent ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {a.channels.telegram.detail}
                    </td>
                    <td
                      className={`px-4 py-2.5 ${
                        a.channels.email.sent ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {a.channels.email.detail}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
