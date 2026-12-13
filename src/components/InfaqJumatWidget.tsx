import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  HeartHandshake,
  Loader2,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { CurrencyCode } from '../types/islamicity';
import { formatCurrency } from '../utils/currency';
import type { GatewaySession } from './QrisPaymentModal';

interface InfaqJumatWidgetProps {
  currency: CurrencyCode;
  onNotify: (category: 'donation', title: string, body: string) => void;
}

const JUMAT_PRESETS = [10000, 25000, 50000, 100000, 500000] as const;
const JUMAT_TARGET_IDR = 25000000;

export function InfaqJumatWidget({ currency, onNotify }: InfaqJumatWidgetProps) {
  const { user, transactions, createTransaction } = useFirebase();

  const [infaqKind, setInfaqKind] = useState<'Infaq Jumat' | 'Sedekah Jumat' | 'Jumat Berkah UKM'>(
    'Infaq Jumat',
  );
  const [amountIdr, setAmountIdr] = useState<number>(50000);
  const [donorName, setDonorName] = useState<string>('Hamba Allah');
  const [session, setSession] = useState<GatewaySession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [creatingQr, setCreatingQr] = useState<boolean>(false);
  const [confirming, setConfirming] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const settledRef = useRef<string | null>(null);

  const jumatSummary = useMemo(() => {
    const matching = transactions.filter(
      (tx) =>
        tx.type === 'donation' &&
        (tx.title.toLowerCase().includes('jumat') || tx.title.toLowerCase().includes('infaq')),
    );
    const totalCollectedIdr = matching.reduce((sum, tx) => sum + tx.amountIdr, 0);
    const progressPct = Math.min(100, Math.round((totalCollectedIdr / JUMAT_TARGET_IDR) * 100));
    return {
      count: matching.length,
      totalCollectedIdr,
      progressPct,
    };
  }, [transactions]);

  const initInstantQris = useCallback(
    async (nominal: number, kindLabel: string, donor: string) => {
      if (!user) return;
      setCreatingQr(true);
      setErrorMsg(null);
      try {
        const prevHash = transactions[0]?.blockHash || '0'.repeat(64);
        const safeDonor = donor.trim() || 'Hamba Allah';
        const title = `${kindLabel} · ${safeDonor}`;
        const res = await fetch('/api/payments/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            purpose: 'donation',
            title,
            akad: 'ziswaf',
            txType: 'donation',
            amountIdr: Math.max(1000, nominal),
            currency,
            channel: 'QRIS Syariah',
            sdgGoal: 'SDG1',
            prevHash,
            createdBy: user.uid,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal membuat kode QRIS Jumat.');
        }
        setSession(data as GatewaySession);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat QRIS Jumat.');
      } finally {
        setCreatingQr(false);
      }
    },
    [currency, transactions, user],
  );

  // Auto-generate live dynamic QRIS on mount and when preset/kind changes (when not settled)
  useEffect(() => {
    if (!user) return;
    if (session?.status === 'settled' || session?.status === 'processing_settlement') return;
    const timer = window.setTimeout(() => {
      void initInstantQris(amountIdr, infaqKind, donorName);
    }, 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountIdr, infaqKind, user?.uid]);

  // Render scannable ISO-18004 QR code from EMVCo QRIS string
  useEffect(() => {
    if (!session?.qrisPayload) return;
    QRCode.toDataURL(session.qrisPayload, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [session?.qrisPayload]);

  // Subscribe to SSE real-time payment confirmation stream
  useEffect(() => {
    if (!session?.paymentId) return;
    const source = new EventSource(`/api/payments/${session.paymentId}/stream`);

    source.onmessage = (event) => {
      try {
        const updated = JSON.parse(event.data) as GatewaySession;
        setSession(updated);

        if (updated.status === 'settled' && settledRef.current !== updated.paymentId) {
          settledRef.current = updated.paymentId;
          void (async () => {
            await createTransaction({
              type: 'donation',
              akad: 'ziswaf',
              title: updated.title,
              amountIdr: updated.amountIdr,
              currency,
              paymentMethod: 'QRIS Syariah (Jumat Instan)',
              sdgGoal: 'SDG1',
              prevHash: updated.prevHash,
              blockHash: updated.blockHash || 'e'.repeat(64),
              status: 'verified',
              encryptedMemo: `Jumat Ref: ${updated.settlementRef ?? updated.paymentId}`.slice(0, 600),
            });
            onNotify(
              'donation',
              'Infaq Jumat Terkonfirmasi',
              `${updated.title} sebesar ${formatCurrency(updated.amountIdr, currency)} masuk ke kas masjid.`,
            );
          })();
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
  }, [session?.paymentId, createTransaction, currency, onNotify]);

  async function handleSimulateSuccess() {
    if (!session) return;
    setConfirming(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/payments/${session.paymentId}/confirm`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengonfirmasi pembayaran.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengonfirmasi pembayaran.');
    } finally {
      setConfirming(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Controls & Jumat Progress */}
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                <HeartHandshake className="w-4 h-4" />
                <span>QRIS Instan Jumat · 0% Potongan Admin</span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Modul Infaq & Sedekah Jumat Real-Time
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pindai QRIS dinamis atau uji konfirmasi pembayaran sukses seketika melalui aliran SSE terenkripsi.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['Infaq Jumat', 'Sedekah Jumat', 'Jumat Berkah UKM'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  disabled={session?.status === 'processing_settlement'}
                  onClick={() => {
                    setInfaqKind(kind);
                    if (session?.status === 'settled') {
                      void initInstantQris(amountIdr, kind, donorName);
                    }
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    infaqKind === kind
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {kind}
                </button>
              ))}
            </div>
          </div>

          {/* Live Jumat Collection Progress */}
          <div className="py-3.5 border-y border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Terkumpul Program Jumat ({jumatSummary.count} transaksi)
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(jumatSummary.totalCollectedIdr, currency)}{' '}
                <span className="text-xs font-normal text-slate-400">
                  / {formatCurrency(JUMAT_TARGET_IDR, currency)}
                </span>
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${Math.max(4, jumatSummary.progressPct)}%` }}
                className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all duration-500"
              />
            </div>
          </div>

          {/* Nominal Presets & Munfiq Name */}
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {JUMAT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setAmountIdr(preset);
                    if (session?.status === 'settled') {
                      void initInstantQris(preset, infaqKind, donorName);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums font-medium transition-colors ${
                    amountIdr === preset
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Rp {(preset / 1000).toLocaleString('id-ID')}rb
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nominal Bebas (IDR)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={amountIdr}
                  onChange={(e) => setAmountIdr(Math.max(1000, Number(e.target.value) || 1000))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nama Munfiq / Doa Singkat
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  onBlur={() => {
                    if (session?.status === 'waiting_payment') {
                      void initInstantQris(amountIdr, infaqKind, donorName);
                    }
                  }}
                  placeholder="Hamba Allah"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Instant QRIS Box & Real-Time Confirmation */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-950 p-6 text-center space-y-4">
          {session?.status === 'settled' ? (
            <div className="space-y-3 py-3 w-full">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Alhamdulillah, Infaq Jumat Sukses
                </h3>
                <p className="text-sm font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(session.amountIdr, currency)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ref {session.settlementRef} · SHA-256 #{session.blockHash?.slice(0, 12)}…
                </p>
              </div>
              <button
                type="button"
                onClick={() => void initInstantQris(amountIdr, infaqKind, donorName)}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Tunaikan Infaq Jumat Lagi
              </button>
            </div>
          ) : session?.status === 'processing_settlement' ? (
            <div className="space-y-3 py-10">
              <Loader2 className="w-10 h-10 animate-spin text-emerald-600 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Memverifikasi Konfirmasi QRIS & Menyegel Ledger...
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between w-full text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                  <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                  QRIS Dinamis Jumat
                </span>
                <span className="font-mono">{session?.paymentId ?? 'Membuat...'}</span>
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200">
                {creatingQr || !qrDataUrl ? (
                  <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                  </div>
                ) : (
                  <img
                    src={qrDataUrl}
                    alt={`QRIS Instan ${infaqKind}`}
                    className="w-44 h-44 object-contain"
                  />
                )}
              </div>

              <div className="space-y-1">
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrency(amountIdr, currency)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Siap dipindai atau uji konfirmasi instan
                </p>
              </div>

              {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}

              <button
                type="button"
                disabled={!session || confirming || creatingQr}
                onClick={handleSimulateSuccess}
                className="w-full px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Smartphone className="w-4 h-4" />
                Simulasikan Pembayaran Sukses Real-Time
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
