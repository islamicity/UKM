import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type { CurrencyCode } from '../types/islamicity';
import { formatCurrency } from '../utils/currency';

export interface GatewaySession {
  paymentId: string;
  purpose: 'donation' | 'checkout';
  title: string;
  akad: string;
  txType: string;
  amountIdr: number;
  currency: string;
  channel: string;
  sdgGoal: string;
  prevHash: string;
  createdBy: string;
  qrisPayload: string;
  merchantLabel?: string;
  storefrontName?: string;
  nmid?: string;
  vaNumber: string;
  status: 'waiting_payment' | 'processing_settlement' | 'settled' | 'cancelled' | 'expired';
  settlementRef: string | null;
  blockHash: string | null;
  createdAt: string;
  expiresAt: string;
}

interface QrisPaymentModalProps {
  open: boolean;
  session: GatewaySession | null;
  currency: CurrencyCode;
  onSwitchChannel: (channel: string) => void;
  onSettled: (session: GatewaySession) => Promise<void>;
  onClose: () => void;
}

const SHARIA_CHANNELS = [
  'QRIS Syariah',
  'BSI Virtual Account',
  'Bank Muamalat',
  'BCA Syariah',
  'Voucher Belanja Haji (VH)',
] as const;

export function QrisPaymentModal({
  open,
  session,
  currency,
  onSwitchChannel,
  onSettled,
  onClose,
}: QrisPaymentModalProps) {
  const [liveSession, setLiveSession] = useState<GatewaySession | null>(session);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(600);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const settledHandledRef = useRef<string | null>(null);

  useEffect(() => {
    setLiveSession(session);
    setErrorMsg(null);
  }, [session]);

  // Generate genuine ISO-18004 QR code from EMVCo QRIS payload
  useEffect(() => {
    if (!liveSession?.qrisPayload) return;
    QRCode.toDataURL(liveSession.qrisPayload, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [liveSession?.qrisPayload]);

  // Real-time Server-Sent Events (SSE) subscription for gateway status
  useEffect(() => {
    if (!open || !session?.paymentId) return;
    const source = new EventSource(`/api/payments/${session.paymentId}/stream`);

    source.onmessage = (event) => {
      try {
        const updated = JSON.parse(event.data) as GatewaySession;
        setLiveSession(updated);
        if (
          updated.status === 'settled' &&
          settledHandledRef.current !== updated.paymentId
        ) {
          settledHandledRef.current = updated.paymentId;
          void onSettled(updated);
        }
      } catch {
        // Ignore malformed SSE frame
      }
    };

    source.onerror = () => {
      source.close();
    };

    return () => {
      source.close();
    };
  }, [open, session?.paymentId, onSettled]);

  // Live countdown timer
  useEffect(() => {
    if (!open || !liveSession?.expiresAt) return;
    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((new Date(liveSession.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [open, liveSession?.expiresAt]);

  if (!open || !liveSession) return null;

  const minutesStr = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secondsStr = String(secondsLeft % 60).padStart(2, '0');
  const isQris = liveSession.channel === 'QRIS Syariah';

  async function handleSimulateScanPay() {
    if (!liveSession) return;
    setConfirming(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/payments/${liveSession.paymentId}/confirm`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memproses pembayaran.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses pembayaran.');
    } finally {
      setConfirming(false);
    }
  }

  async function handleCancelPayment() {
    if (!liveSession) return;
    if (liveSession.status === 'waiting_payment') {
      await fetch(`/api/payments/${liveSession.paymentId}/cancel`, { method: 'POST' });
    }
    onClose();
  }

  function handleCopy(label: string, text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedField(label);
    window.setTimeout(() => setCopiedField(null), 2000);
  }

  function handleDownloadReceipt() {
    if (!liveSession) return;
    const receipt = [
      'BUKTI AKAD & PEMBAYARAN SYARIAH — ISLAMICITY 4B',
      '===============================================',
      `ID Pembayaran : ${liveSession.paymentId}`,
      `Ref Settlement: ${liveSession.settlementRef ?? '-'}`,
      `Kanal         : ${liveSession.channel}`,
      `Akad Syariah  : ${liveSession.akad.toUpperCase()}`,
      `Keterangan    : ${liveSession.title}`,
      `Nominal (IDR) : Rp ${liveSession.amountIdr.toLocaleString('id-ID')}`,
      `Biaya Admin   : Rp 0 (Bebas Riba & Transparan)`,
      `Hash SHA-256  : ${liveSession.blockHash ?? '-'}`,
      `Waktu         : ${new Date().toISOString()}`,
    ].join('\n');

    const blob = new Blob([receipt], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kwitansi-${liveSession.paymentId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {liveSession.purpose === 'donation'
                  ? 'Gateway ZISWAF & Donasi Masjid Syariah'
                  : 'Checkout QRIS & Gateway Syariah UKM'}
              </h2>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {liveSession.paymentId} · Akad {liveSession.akad.replace('_', ' ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup gateway pembayaran"
            onClick={handleCancelPayment}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Amount & Countdown */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{liveSession.title}</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatCurrency(liveSession.amountIdr, currency)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Biaya Admin: Rp 0 · Sesuai Prinsip Syariah
              </p>
            </div>

            {liveSession.status === 'waiting_payment' && (
              <div className="text-right">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Batas Waktu</p>
                <p className="text-base font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {minutesStr}:{secondsStr}
                </p>
              </div>
            )}
          </div>

          {/* Channel Selector (Active while waiting) */}
          {liveSession.status === 'waiting_payment' && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Pilih Kanal Pembayaran Real-Time
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SHARIA_CHANNELS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => onSwitchChannel(ch)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      liveSession.channel === ch
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Gateway Active Body */}
          {liveSession.status === 'waiting_payment' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-950 p-5">
              {isQris ? (
                <div className="flex flex-col sm:flex-row items-center gap-6">
                  <div className="bg-white p-3 rounded-xl border border-slate-200 shrink-0">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QRIS Dinamis ${liveSession.paymentId}`}
                        className="w-44 h-44 object-contain"
                      />
                    ) : (
                      <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                        Membuat QRIS...
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 min-w-0 flex-1">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {liveSession.storefrontName
                          ? `${liveSession.storefrontName} · QRIS Dinamis`
                          : 'QRIS Nasional Standar BI (Dinamis)'}
                      </p>
                      {(liveSession.merchantLabel || liveSession.nmid) && (
                        <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                          {liveSession.merchantLabel || 'MERCHANT UKM'}
                          {liveSession.nmid ? ` · NMID ${liveSession.nmid}` : ''}
                        </p>
                      )}
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        Pindai kode QRIS dengan BSI Mobile, Muamalat DIN, LinkAja Syariah, atau dompet digital mana saja. Nominal terkunci otomatis.
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 truncate">
                        {liveSession.qrisPayload}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('qris', liveSession.qrisPayload)}
                        className="text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0 inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedField === 'qris' ? 'Tersalin' : 'Salin'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Nomor {liveSession.channel}
                  </p>
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-lg font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {liveSession.vaNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('va', liveSession.vaNumber)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedField === 'va' ? 'Tersalin' : 'Salin Nomor'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Transfer tepat sejumlah nominal di atas. Gateway akan memverifikasi mutasi masuk secara real-time melalui aliran SSE.
                  </p>
                </div>
              )}
            </div>
          )}

          {liveSession.status === 'processing_settlement' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Memverifikasi Settlement Bank Syariah & Menyegel Blok SHA-256...
              </p>
            </div>
          )}

          {liveSession.status === 'settled' && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-3">
              <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <div>
                  <h3 className="text-base font-bold">Pembayaran Syariah Terkonfirmasi</h3>
                  <p className="text-xs">
                    Tercatat otomatis pada buku besar blockchain UKM Islamicity 4B
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-900 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Ref Settlement: </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {liveSession.settlementRef}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Kanal: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {liveSession.channel}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 dark:text-slate-400">Block Hash: </span>
                  <span className="font-mono text-slate-700 dark:text-slate-200 break-all">
                    {liveSession.blockHash}
                  </span>
                </div>
              </div>
            </div>
          )}

          {(liveSession.status === 'expired' || liveSession.status === 'cancelled') && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-5 text-sm text-rose-700 dark:text-rose-300">
              Sesi pembayaran telah {liveSession.status === 'expired' ? 'kedaluwarsa' : 'dibatalkan'}.
            </div>
          )}

          {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-stone-50/60 dark:bg-slate-950/40">
          <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Aliran Real-Time Terenkripsi
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {liveSession.status === 'waiting_payment' && (
              <>
                <button
                  type="button"
                  onClick={handleCancelPayment}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={confirming}
                  onClick={handleSimulateScanPay}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Smartphone className="w-4 h-4" />
                  Simulasikan Scan & Bayar
                </button>
              </>
            )}

            {liveSession.status === 'settled' && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadReceipt}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Kwitansi
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
                >
                  Selesai
                </button>
              </>
            )}

            {(liveSession.status === 'expired' || liveSession.status === 'cancelled') && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-xs font-medium"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
