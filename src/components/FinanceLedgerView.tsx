import { useCallback, useMemo, useState, type FormEvent } from 'react';
import {
  Calculator,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { TRANSLATIONS } from '../i18n/translations';
import type {
  AkadType,
  CurrencyCode,
  LanguageCode,
  SdgGoal,
  TransactionType,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';
import { encryptAesGcm } from '../utils/crypto';
import {
  exportMuamalahRecapPdf,
  exportShariaReportExcel,
  exportShariaReportPdf,
} from '../utils/reportExport';
import {
  FinanceCashflowChart,
  resolveTransactionDate,
  toMonthKey,
} from './FinanceCashflowChart';
import { IslamicityPayBarterSection } from './IslamicityPayBarterSection';
import { QrisPaymentModal, type GatewaySession } from './QrisPaymentModal';
import { RecurringInfaqSection } from './RecurringInfaqSection';
import { ZakatCalculatorSection } from './ZakatCalculatorSection';

interface FinanceLedgerViewProps {
  language: LanguageCode;
  currency: CurrencyCode;
  onNotify: (category: 'donation' | 'sale', title: string, body: string) => void;
}

export function FinanceLedgerView({ language, currency, onNotify }: FinanceLedgerViewProps) {
  const {
    user,
    userProfile,
    transactions,
    recurringPlans,
    isStaffOrManager,
    createTransaction,
    verifyTransactionStatus,
  } = useFirebase();

  const t = TRANSLATIONS[language];
  const [showNewTx, setShowNewTx] = useState(false);
  const [showQrisDonate, setShowQrisDonate] = useState(true);
  const [filterType, setFilterType] = useState<'all' | TransactionType>('all');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [chainStatus, setChainStatus] = useState<string | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [brochureFailed, setBrochureFailed] = useState(false);

  // Live QRIS & Gateway ZISWAF Donation State
  const [donateType, setDonateType] = useState<'donation' | 'zakat' | 'wakaf'>('donation');
  const [donateAmountIdr, setDonateAmountIdr] = useState(100000);
  const [donateChannel, setDonateChannel] = useState('QRIS Syariah');
  const [donateSdg, setDonateSdg] = useState<SdgGoal>('SDG1');
  const [donateNote, setDonateNote] = useState('Infaq Operasional & Pemberdayaan UKM Masjid');
  const [gatewaySession, setGatewaySession] = useState<GatewaySession | null>(null);
  const [gatewayOpen, setGatewayOpen] = useState(false);

  // Transaction Form
  const [txType, setTxType] = useState<TransactionType>('donation');
  const [akad, setAkad] = useState<AkadType>('ziswaf');
  const [title, setTitle] = useState('');
  const [amountIdr, setAmountIdr] = useState('500000');
  const [paymentMethod, setPaymentMethod] = useState('BSI Virtual Account');
  const [sdgGoal, setSdgGoal] = useState<SdgGoal>('SDG1');
  const [secretNote, setSecretNote] = useState('');
  const [notePassphrase, setNotePassphrase] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Pegadaian Syariah Amanah & Voucher Haji Calculator (based on attached Islamicity brochure)
  const [taksiranJaminanIdr, setTaksiranJaminanIdr] = useState(25000000);
  const [tenorBulan, setTenorBulan] = useState<12 | 18 | 24 | 36 | 48 | 60>(24);
  const [voucherHajiCount, setVoucherHajiCount] = useState(2); // 1 VH = Rp 500.000

  const amanahCalc = useMemo(() => {
    const maksPinjaman = Math.min(450000000, Math.max(5000000, Math.round(taksiranJaminanIdr * 0.8)));
    const munahBulanan = Math.round(taksiranJaminanIdr * 0.008); // 0.8% x taksiran per Islamicity Amanah brochure
    const pokokBulanan = Math.round(maksPinjaman / tenorBulan);
    const totalAngsuran = pokokBulanan + munahBulanan;
    const nilaiVoucherHaji = voucherHajiCount * 500000;
    return { maksPinjaman, munahBulanan, pokokBulanan, totalAngsuran, nilaiVoucherHaji };
  }, [taksiranJaminanIdr, tenorBulan, voucherHajiCount]);

  const filteredTx = useMemo(() => {
    return transactions.filter((tx) => {
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (selectedMonthKey) {
        const txMonthKey = toMonthKey(resolveTransactionDate(tx.createdAt));
        if (txMonthKey !== selectedMonthKey) return false;
      }
      return true;
    });
  }, [transactions, filterType, selectedMonthKey]);

  async function handleCreateTransaction(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const prevHash = transactions[0]?.blockHash || '0'.repeat(64);
      const amountNum = Math.max(1000, Number(amountIdr) || 1000);

      let encryptedMemo = '';
      if (secretNote.trim() && notePassphrase.trim()) {
        encryptedMemo = await encryptAesGcm(secretNote.trim(), notePassphrase.trim());
      }

      const sealRes = await fetch('/api/ledger/seal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prevHash,
          type: txType,
          akad,
          title: title.trim(),
          amountIdr: amountNum,
          currency,
          paymentMethod,
          sdgGoal,
          createdBy: user?.uid || 'system',
        }),
      });
      const sealed = await sealRes.json();

      await createTransaction({
        type: txType,
        akad,
        title: title.trim(),
        amountIdr: amountNum,
        currency,
        paymentMethod,
        sdgGoal,
        prevHash: sealed.prevHash || prevHash,
        blockHash: sealed.blockHash || 'c'.repeat(64),
        status: 'verified',
        encryptedMemo: encryptedMemo.slice(0, 600),
      });

      onNotify(
        txType === 'sale' || txType === 'pembiayaan' ? 'sale' : 'donation',
        'Blok Ledger Syariah Disegel',
        `${title.trim()} (${formatCurrency(amountNum, currency)}) tercatat ke rantai SHA-256.`,
      );
      setTitle('');
      setSecretNote('');
      setShowNewTx(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAmanahToLedger() {
    const prevHash = transactions[0]?.blockHash || '0'.repeat(64);
    const titleStr = `Pengajuan Pegadaian Syariah Amanah + ${voucherHajiCount}x VH (Tenor ${tenorBulan} bln)`;
    const sealRes = await fetch('/api/ledger/seal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prevHash,
        type: 'pembiayaan',
        akad: 'rahn_amanah',
        title: titleStr,
        amountIdr: amanahCalc.maksPinjaman,
        currency,
        paymentMethod: 'Islamicity Pegadaian Syariah',
        sdgGoal: 'SDG8',
        createdBy: user?.uid || 'system',
      }),
    });
    const sealed = await sealRes.json();
    await createTransaction({
      type: 'pembiayaan',
      akad: 'rahn_amanah',
      title: titleStr,
      amountIdr: amanahCalc.maksPinjaman,
      currency,
      paymentMethod: 'Islamicity Pegadaian Syariah',
      sdgGoal: 'SDG8',
      prevHash: sealed.prevHash || prevHash,
      blockHash: sealed.blockHash || 'd'.repeat(64),
      status: 'pending',
      encryptedMemo: '',
    });
    onNotify(
      'sale',
      'Pengajuan Pembiayaan Syariah Amanah',
      `Simulasi ${formatCurrency(amanahCalc.maksPinjaman, currency)} tercatat untuk verifikasi analis.`,
    );
  }

  async function startZiswafGateway(
    channelOverride?: string,
    payloadOverride?: {
      txType: 'zakat' | 'donation' | 'wakaf';
      amountIdr: number;
      title: string;
      sdgGoal: SdgGoal;
    },
  ) {
    const chosenChannel = channelOverride ?? donateChannel;
    const prevHash = transactions[0]?.blockHash || '0'.repeat(64);
    const activeType = payloadOverride?.txType ?? donateType;
    const activeAmount = payloadOverride?.amountIdr ?? donateAmountIdr;
    const activeSdg = payloadOverride?.sdgGoal ?? donateSdg;
    const labelPrefix =
      activeType === 'zakat'
        ? 'Zakat Mal'
        : activeType === 'wakaf'
          ? 'Wakaf Produktif'
          : 'Infaq & Sedekah Masjid';
    const fullTitle =
      payloadOverride?.title ?? `${labelPrefix} · ${donateNote.trim() || 'Masjid Islamicity'}`;

    const res = await fetch('/api/payments/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'donation',
        title: fullTitle.slice(0, 140),
        akad: 'ziswaf',
        txType: activeType,
        amountIdr: Math.max(1000, activeAmount),
        currency,
        channel: chosenChannel,
        sdgGoal: activeSdg,
        prevHash,
        createdBy: user?.uid || 'system',
      }),
    });
    const session = (await res.json()) as GatewaySession;
    if (res.ok) {
      setGatewaySession(session);
      setGatewayOpen(true);
    }
  }

  const handleZiswafSettled = useCallback(
    async (session: GatewaySession) => {
      await createTransaction({
        type: (session.txType as TransactionType) || 'donation',
        akad: 'ziswaf',
        title: session.title,
        amountIdr: session.amountIdr,
        currency,
        paymentMethod: session.channel,
        sdgGoal: (session.sdgGoal as SdgGoal) || 'SDG1',
        prevHash: session.prevHash,
        blockHash: session.blockHash || 'a'.repeat(64),
        status: 'verified',
        encryptedMemo: `Ref: ${session.settlementRef ?? session.paymentId}`.slice(0, 600),
      });

      onNotify(
        'donation',
        'Donasi ZISWAF Terverifikasi',
        `${session.title} (${formatCurrency(session.amountIdr, currency)}) via ${session.channel}.`,
      );
    },
    [createTransaction, currency, onNotify],
  );

  async function handleVerifyBlockchain() {
    setVerifyingChain(true);
    try {
      const ordered = [...transactions].reverse().map((tx) => ({
        id: tx.id,
        prevHash: tx.prevHash,
        blockHash: tx.blockHash,
      }));
      const res = await fetch('/api/ledger/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocks: ordered }),
      });
      const data = await res.json();
      if (data.valid) {
        setChainStatus(`Rantai Valid · ${data.totalBlocks} blok terverifikasi SHA-256`);
      } else {
        setChainStatus(`Terdeteksi ${data.brokenLinks?.length ?? 0} tautan tidak sinkron`);
      }
    } finally {
      setVerifyingChain(false);
    }
  }

  function handleExportCsv() {
    const headers = ['ID', 'Tipe', 'Akad', 'Keterangan', 'Nominal_IDR', 'Kanal', 'SDG', 'Status', 'BlockHash'];
    const rows = filteredTx.map((tx) => [
      tx.id,
      tx.type,
      tx.akad,
      `"${tx.title.replace(/"/g, '""')}"`,
      tx.amountIdr,
      `"${tx.paymentMethod}"`,
      tx.sdgGoal,
      tx.status,
      tx.blockHash,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `islamicity-4b-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Keuangan Digital, Donasi Transparan & Buku Besar Blockchain
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Audit real-time berantai blok SHA-256 · Mendukung ZISWAF, Murabahah, Rahn Amanah, dan pencatatan terenkripsi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={verifyingChain}
            onClick={handleVerifyBlockchain}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Verifikasi Rantai SHA-256
          </button>

          <button
            type="button"
            onClick={() => {
              const filterLabels: Record<'all' | TransactionType, string> = {
                all: 'Semua Transaksi',
                donation: 'Infaq / Sedekah',
                zakat: 'Zakat',
                wakaf: 'Wakaf',
                sale: 'Niaga UMKM',
                pembiayaan: 'Pembiayaan Amanah',
                expense: 'Pengeluaran Operasional',
              };
              exportShariaReportPdf(filteredTx, currency, {
                periodLabel: selectedMonthKey ? `Bulan ${selectedMonthKey}` : 'Seluruh Periode',
                filterLabel: filterLabels[filterType],
                exporterName: userProfile?.displayName || user?.displayName || undefined,
                recurringPlans,
              });
              onNotify(
                'sale',
                'Laporan Keuangan PDF Diunduh',
                `${filteredTx.length} transaksi syariah & ringkasan autodebit telah diekspor ke PDF.`,
              );
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            Laporan Keuangan PDF
          </button>

          <button
            type="button"
            onClick={() => {
              const filterLabels: Record<'all' | TransactionType, string> = {
                all: 'Semua Transaksi Muamalah',
                donation: 'Infaq / Sedekah',
                zakat: 'Zakat',
                wakaf: 'Wakaf',
                sale: 'Niaga UMKM',
                pembiayaan: 'Pembiayaan Amanah',
                expense: 'Pengeluaran Operasional',
              };
              exportMuamalahRecapPdf(filteredTx, currency, {
                periodLabel: selectedMonthKey ? `Bulan ${selectedMonthKey}` : 'Seluruh Periode',
                filterLabel: filterLabels[filterType],
                exporterName: userProfile?.displayName || user?.displayName || undefined,
              });
              onNotify(
                'sale',
                'Rekap Transaksi Muamalah PDF Diunduh',
                `Rekapitulasi ${filteredTx.length} transaksi per akad & kanal (termasuk Barter/Non-Tunai) siap dicetak.`,
              );
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Rekap Muamalah PDF
          </button>

          <button
            type="button"
            disabled={exportingExcel}
            onClick={async () => {
              setExportingExcel(true);
              try {
                await exportShariaReportExcel(filteredTx, currency);
              } finally {
                setExportingExcel(false);
              }
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {exportingExcel ? 'Menyiapkan Excel...' : 'Ekspor Excel (.xlsx)'}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {t.common.exportCsv}
          </button>

          <button
            type="button"
            onClick={() => setShowQrisDonate((p) => !p)}
            className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <QrCode className="w-4 h-4" />
            Donasi QRIS Real-Time
          </button>

          <button
            type="button"
            onClick={() => setShowNewTx((p) => !p)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Catat Manual
          </button>
        </div>
      </div>

      {chainStatus && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{chainStatus}</span>
        </div>
      )}

      {/* Real-Time QRIS & Sharia Gateway ZISWAF Donation Panel */}
      {showQrisDonate && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Tunaikan Zakat, Infaq & Wakaf via QRIS & Virtual Account Syariah
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                0% potongan biaya admin · Terverifikasi otomatis melalui aliran SSE dan langsung masuk ke buku besar SHA-256
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
              {(
                [
                  { id: 'donation', label: 'Infaq Masjid' },
                  { id: 'zakat', label: 'Zakat Mal' },
                  { id: 'wakaf', label: 'Wakaf UKM' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDonateType(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    donateType === tab.id
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4 space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Nominal ZISWAF (IDR)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[50000, 100000, 250000, 1000000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDonateAmountIdr(preset)}
                    className={`px-2.5 py-1 rounded border text-xs font-mono tabular-nums transition-colors ${
                      donateAmountIdr === preset
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {(preset / 1000).toLocaleString('id-ID')}rb
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1000}
                step={5000}
                value={donateAmountIdr}
                onChange={(e) => setDonateAmountIdr(Math.max(1000, Number(e.target.value) || 1000))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Kanal Gateway Syariah
              </label>
              <select
                value={donateChannel}
                onChange={(e) => setDonateChannel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="QRIS Syariah">QRIS Syariah (Instan)</option>
                <option value="BSI Virtual Account">BSI Virtual Account</option>
                <option value="Bank Muamalat">Bank Muamalat VA</option>
                <option value="BCA Syariah">BCA Syariah VA</option>
              </select>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Peruntukan / SDGs
              </label>
              <div className="grid grid-cols-1 gap-2">
                <input
                  value={donateNote}
                  maxLength={100}
                  onChange={(e) => setDonateNote(e.target.value)}
                  placeholder="Niat / Peruntukan"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <button
                type="button"
                onClick={() => void startZiswafGateway()}
                className="w-full px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <QrCode className="w-4 h-4" />
                Bayar Sekarang
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>Sasaran SDGs:</span>
            {(['SDG1', 'SDG8', 'SDG10', 'SDG12'] as const).map((goal) => (
              <button
                key={goal}
                type="button"
                onClick={() => setDonateSdg(goal)}
                className={`px-2 py-0.5 rounded font-mono ${
                  donateSdg === goal
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {goal}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Digital Zakat Penghasilan & Zakat Fitrah Calculator */}
      <ZakatCalculatorSection
        currency={currency}
        language={language}
        onPayZakat={(payload) => {
          setDonateType(payload.txType);
          setDonateAmountIdr(payload.amountIdr);
          setDonateNote(payload.title);
          setDonateSdg(payload.sdgGoal);
          void startZiswafGateway(donateChannel, payload);
        }}
      />

      {/* Automated Monthly Recurring Infaq Autodebit Settings */}
      <RecurringInfaqSection
        currency={currency}
        latestBlockHash={transactions[0]?.blockHash || '0'.repeat(64)}
        onNotify={onNotify}
      />

      {/* Smart IslamicityPay Barter Calculator & Non-Cash Muamalah Ledger */}
      <IslamicityPayBarterSection
        currency={currency}
        language={language}
        onNotify={onNotify}
      />

      {/* New Transaction / Donation Form */}
      {showNewTx && (
        <form
          onSubmit={handleCreateTransaction}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Pencatatan Transaksi & Donasi Terverifikasi Blockchain
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Jenis Transaksi
              </label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as TransactionType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="donation">Infaq / Sedekah Masjid</option>
                <option value="zakat">Zakat Mal / Profesi</option>
                <option value="wakaf">Wakaf Produktif UKM</option>
                <option value="sale">Penjualan Usaha UKM</option>
                <option value="pembiayaan">Pembiayaan Syariah</option>
                <option value="expense">Pengeluaran Operasional</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Akad Syariah
              </label>
              <select
                value={akad}
                onChange={(e) => setAkad(e.target.value as AkadType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="ziswaf">ZISWAF</option>
                <option value="murabahah">Murabahah (Jual Beli)</option>
                <option value="mudharabah">Mudharabah (Bagi Hasil)</option>
                <option value="qardhul_hasan">Qardhul Hasan (Kebajikan)</option>
                <option value="rahn_amanah">Rahn Amanah</option>
                <option value="wakalah">Wakalah</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nominal (IDR)
              </label>
              <input
                type="number"
                min={1000}
                required
                value={amountIdr}
                onChange={(e) => setAmountIdr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Keterangan Transaksi
              </label>
              <input
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Wakaf Modal Warung Kuliner Halal Jamaah"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Kanal Bank / Pembayaran
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="BSI Virtual Account">BSI Virtual Account</option>
                <option value="Bank Muamalat">Bank Muamalat</option>
                <option value="BCA Syariah">BCA Syariah</option>
                <option value="QRIS Syariah">QRIS Syariah</option>
                <option value="Saldo Dirham">Saldo Dirham (2.975g)</option>
                <option value="IslamicityPay Barter">IslamicityPay Barter (Non-Tunai)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Sasaran SDGs
              </label>
              <select
                value={sdgGoal}
                onChange={(e) => setSdgGoal(e.target.value as SdgGoal)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="SDG1">SDG 1 · Tanpa Kemiskinan</option>
                <option value="SDG8">SDG 8 · Pekerjaan Layak & UKM</option>
                <option value="SDG10">SDG 10 · Berkurangnya Kesenjangan</option>
                <option value="SDG12">SDG 12 · Produksi Berkelanjutan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Memo Rahasia AES-256 (Opsional)
              </label>
              <input
                value={secretNote}
                onChange={(e) => setSecretNote(e.target.value)}
                placeholder="Catatan internal muzakki/penerima"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Frasa Sandi Enkripsi Memo
              </label>
              <input
                type="password"
                value={notePassphrase}
                onChange={(e) => setNotePassphrase(e.target.value)}
                placeholder="Kunci rahasia (tidak dikirim ke server)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewTx(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium"
            >
              Segel & Simpan ke Ledger
            </button>
          </div>
        </form>
      )}

      {/* Interactive Monthly Cashflow Analytics (Recharts) */}
      <FinanceCashflowChart
        transactions={transactions}
        currency={currency}
        language={language}
        selectedMonthKey={selectedMonthKey}
        onSelectMonth={setSelectedMonthKey}
      />

      {/* Filter & Ledger Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'donation', label: 'Infaq' },
                { id: 'zakat', label: 'Zakat' },
                { id: 'wakaf', label: 'Wakaf' },
                { id: 'sale', label: 'Niaga UKM' },
                { id: 'pembiayaan', label: 'Amanah' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterType === tab.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            {selectedMonthKey && (
              <button
                type="button"
                onClick={() => setSelectedMonthKey(null)}
                className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium whitespace-nowrap"
              >
                Bulan: {selectedMonthKey} · Reset
              </button>
            )}
            <span className="font-mono tabular-nums">
              {filteredTx.length} entri buku besar
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Keterangan & Akad</th>
                <th className="py-3 px-4">Kanal & SDG</th>
                <th className="py-3 px-4">Hash Blok SHA-256</th>
                <th className="py-3 px-4 text-right">Nominal</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                    {t.common.noData}
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-stone-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {tx.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span className="uppercase">{tx.type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{tx.akad.replace('_', ' ')}</span>
                        {tx.encryptedMemo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <Lock className="w-3 h-3" /> AES-256
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      <div>{tx.paymentMethod}</div>
                      <div className="text-slate-400">{tx.sdgGoal}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                      <div>#{tx.blockHash.slice(0, 14)}…</div>
                      <div className="text-[11px] text-slate-400">
                        prev: {tx.prevHash.slice(0, 10)}…
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {tx.type === 'expense' ? '-' : '+'}
                      {formatCurrency(tx.amountIdr, currency)}
                    </td>
                    <td className="py-3 px-4 text-right text-xs">
                      {tx.status === 'verified' ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          {t.common.verified}
                        </span>
                      ) : isStaffOrManager ? (
                        <button
                          type="button"
                          onClick={() => verifyTransactionStatus(tx.id)}
                          className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium"
                        >
                          Verifikasi
                        </button>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                          {t.common.pending}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Islamicity Pegadaian Syariah Amanah & Voucher Belanja Haji (Embedded User Attachment) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-stone-100 dark:bg-slate-800">
              {!brochureFailed ? (
                <img
                  src="/assets/aistudio/Voucher_Belanja_Haji_photo_2026-12-11_09-16-03_4cf350cb.jpg"
                  alt="Brosur Resmi Islamicity IBO Network, Voucher Belanja Haji & Pegadaian Syariah Amanah"
                  referrerPolicy="no-referrer"
                  onError={() => setBrochureFailed(true)}
                  className="w-full h-auto object-contain"
                />
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  Brosur Program Islamicity Pegadaian Syariah Amanah & Voucher Haji
                </div>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Referensi Program Resmi: Islamicity Global 313 · 10 Dirham = 29.75 gr · Fatwa DSN-MUI No. 68/DSN.MUI/III/2008
            </p>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                <Calculator className="w-4 h-4" />
                <span>Simulasi Pembiayaan Syariah & Voucher Belanja Haji (VH)</span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Model Bisnis Pegadaian AMANAH & IBO HalalMart
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Pembiayaan modal usaha UKM halal dan perjalanan ibadah dengan biaya pengelolaan (mu’nah) kompetitif 0.8% × taksiran, tenor fleksibel 12–60 bulan.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nilai Taksiran Agunan (IDR)
                </label>
                <input
                  type="number"
                  min={6250000}
                  max={562500000}
                  step={1000000}
                  value={taksiranJaminanIdr}
                  onChange={(e) => setTaksiranJaminanIdr(Number(e.target.value) || 6250000)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Tenor Pembiayaan
                </label>
                <select
                  value={tenorBulan}
                  onChange={(e) =>
                    setTenorBulan(Number(e.target.value) as 12 | 18 | 24 | 36 | 48 | 60)
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                >
                  {[12, 18, 24, 36, 48, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} Bulan
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Jumlah Voucher Haji (VH 500rb)
                </label>
                <input
                  type="number"
                  min={1}
                  max={400}
                  value={voucherHajiCount}
                  onChange={(e) => setVoucherHajiCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Plafon Pembiayaan</p>
                <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(amanahCalc.maksPinjaman, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Mu’nah (0.8%)</p>
                <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(amanahCalc.munahBulanan, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Angsuran / Bulan</p>
                <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(amanahCalc.totalAngsuran, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Nilai Voucher VH</p>
                <p className="text-base font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                  {formatCurrency(amanahCalc.nilaiVoucherHaji, currency)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uang muka mulai 20% · Estimasi pencairan 3 hari kerja di outlet Pegadaian Syariah
              </p>
              <button
                type="button"
                onClick={handleSubmitAmanahToLedger}
                className="px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap shrink-0"
              >
                Ajukan & Catat ke Ledger
              </button>
            </div>
          </div>
        </div>
      </section>

      <QrisPaymentModal
        open={gatewayOpen}
        session={gatewaySession}
        currency={currency}
        onSwitchChannel={(ch) => {
          setDonateChannel(ch);
          void startZiswafGateway(ch);
        }}
        onSettled={handleZiswafSettled}
        onClose={() => setGatewayOpen(false)}
      />
    </div>
  );
}
