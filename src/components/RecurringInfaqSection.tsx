import { useMemo, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Edit3,
  Loader2,
  Pause,
  Play,
  Plus,
  Repeat,
  XCircle,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type {
  CurrencyCode,
  RecurringInfaqPlan,
  SdgGoal,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';

interface RecurringInfaqSectionProps {
  currency: CurrencyCode;
  latestBlockHash: string;
  onNotify: (category: 'donation', title: string, body: string) => void;
}

const FLEXIBLE_PRESETS_IDR = [
  { label: 'Rp 25 rb', value: 25000 },
  { label: 'Rp 50 rb', value: 50000 },
  { label: 'Rp 100 rb', value: 100000 },
  { label: 'Rp 250 rb', value: 250000 },
  { label: 'Rp 500 rb', value: 500000 },
  { label: 'Rp 1 jt', value: 1000000 },
];

const PROGRAM_OPTIONS = [
  { title: 'Infaq Operasional Masjid & Anak Yatim', sdg: 'SDG1' as SdgGoal },
  { title: 'Pemberdayaan Modal UKM Halal Jamaah', sdg: 'SDG8' as SdgGoal },
  { title: 'Santunan Pangan Dhuafa & Pendidikan', sdg: 'SDG10' as SdgGoal },
  { title: 'Program Lingkungan & Rantai Pasok Berkah', sdg: 'SDG12' as SdgGoal },
];

const AUTODEBIT_CHANNELS = [
  'BSI Autodebit Syariah',
  'Bank Muamalat Autodebit',
  'BCA Syariah Auto-Transfer',
  'Saldo Dirham',
];

export function RecurringInfaqSection({
  currency,
  latestBlockHash,
  onNotify,
}: RecurringInfaqSectionProps) {
  const {
    user,
    userProfile,
    isAdmin,
    recurringPlans,
    createRecurringPlan,
    updateRecurringPlan,
    recordRecurringExecution,
  } = useFirebase();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [donorName, setDonorName] = useState(userProfile?.displayName || 'Hamba Allah');
  const [programTitle, setProgramTitle] = useState(PROGRAM_OPTIONS[0].title);
  const [sdgGoal, setSdgGoal] = useState<SdgGoal>('SDG1');
  const [akad, setAkad] = useState<'ziswaf' | 'wakalah'>('ziswaf');
  const [amountIdr, setAmountIdr] = useState(100000);
  const [debitDay, setDebitDay] = useState(5);
  const [paymentChannel, setPaymentChannel] = useState(AUTODEBIT_CHANNELS[0]);
  const [savingPlan, setSavingPlan] = useState(false);

  // Inline flexible nominal editing state
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editAmountIdr, setEditAmountIdr] = useState(100000);
  const [savingEdit, setSavingEdit] = useState(false);

  // Execution state
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const summary = useMemo(() => {
    const activePlans = recurringPlans.filter((p) => p.status === 'active');
    const activeMonthlyTotalIdr = activePlans.reduce((sum, p) => sum + p.amountIdr, 0);
    const totalExecutions = recurringPlans.reduce((sum, p) => sum + (p.executionCount || 0), 0);
    return {
      activeCount: activePlans.length,
      activeMonthlyTotalIdr,
      totalExecutions,
    };
  }, [recurringPlans]);

  async function handleCreatePlan(e: FormEvent) {
    e.preventDefault();
    if (!programTitle.trim() || amountIdr < 10000) return;
    setSavingPlan(true);
    setStatusNotice(null);
    try {
      await createRecurringPlan({
        donorName: donorName.trim() || userProfile?.displayName || 'Hamba Allah',
        programTitle: programTitle.trim(),
        akad,
        sdgGoal,
        amountIdr,
        debitDay,
        paymentChannel,
      });
      setStatusNotice(
        `Jadwal autodebit infaq bulanan sebesar ${formatCurrency(amountIdr, currency)} setiap tanggal ${debitDay} berhasil diaktifkan.`,
      );
      onNotify(
        'donation',
        'Autodebit Infaq Bulanan Aktif',
        `${programTitle.trim()} · ${formatCurrency(amountIdr, currency)} setiap tanggal ${debitDay}.`,
      );
      setShowCreateForm(false);
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleSaveFlexibleNominal(plan: RecurringInfaqPlan) {
    const safeAmount = Math.max(10000, Math.round(Number(editAmountIdr) || 10000));
    setSavingEdit(true);
    setStatusNotice(null);
    try {
      await updateRecurringPlan(plan.id, { amountIdr: safeAmount });
      setEditingPlanId(null);
      setStatusNotice(
        `Nominal autodebit "${plan.programTitle}" diperbarui menjadi ${formatCurrency(safeAmount, currency)}/bulan.`,
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleExecuteAutodebit(plan: RecurringInfaqPlan) {
    if (executingId || plan.status !== 'active') return;
    setExecutingId(plan.id);
    setStatusNotice(null);
    try {
      const sealRes = await fetch('/api/ledger/seal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prevHash: latestBlockHash || '0'.repeat(64),
          type: 'donation',
          akad: plan.akad,
          title: `Autodebit Bulanan: ${plan.programTitle} (${plan.donorName})`,
          amountIdr: plan.amountIdr,
          currency,
          paymentMethod: plan.paymentChannel,
          sdgGoal: plan.sdgGoal,
          createdBy: user?.uid || 'system',
        }),
      });
      const sealed = await sealRes.json();

      await recordRecurringExecution({
        plan,
        prevHash: sealed.prevHash || latestBlockHash || '0'.repeat(64),
        blockHash: sealed.blockHash || 'b'.repeat(64),
        currency,
      });

      setStatusNotice(
        `Autodebit "${plan.programTitle}" sebesar ${formatCurrency(plan.amountIdr, currency)} berhasil diproses dan disegel ke Buku Besar SHA-256.`,
      );
      onNotify(
        'donation',
        'Autodebit Infaq Bulanan Berhasil',
        `${formatCurrency(plan.amountIdr, currency)} untuk ${plan.programTitle} masuk ke ledger syariah.`,
      );
    } finally {
      setExecutingId(null);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Header Toolbar */}
      <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <Repeat className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Donasi Rutin Otomatis (Autodebit Infaq Bulanan)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pengaturan infaq bulanan terjadwal dengan nominal fleksibel, ubah/jeda kapan saja, dan audit otomatis ke ledger SHA-256
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((p) => !p)}
          className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start lg:self-auto transition-colors"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Tutup Formulir' : 'Atur Autodebit Baru'}
        </button>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-950/40">
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Komitmen Infaq Aktif / Bulan</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
            {formatCurrency(summary.activeMonthlyTotalIdr, currency)}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Paket Autodebit Aktif</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {summary.activeCount}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              dari {recurringPlans.length} rencana
            </span>
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Siklus Terdebet</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {summary.totalExecutions} kali
          </p>
        </div>
      </div>

      {statusNotice && (
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-xs font-medium hover:underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* New Recurring Plan Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreatePlan}
          className="p-5 border-b border-slate-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-950/60 space-y-4"
        >
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Pilih Nominal Fleksibel / Bulan (IDR · min. Rp 10.000)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {FLEXIBLE_PRESETS_IDR.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setAmountIdr(preset.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    amountIdr === preset.value
                      ? 'bg-emerald-700 border-emerald-700 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={10000}
                  max={500000000}
                  step={5000}
                  required
                  value={amountIdr}
                  onChange={(e) => setAmountIdr(Math.max(10000, Number(e.target.value) || 10000))}
                  placeholder="Nominal kustom (IDR)"
                  className="w-44 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                />
                {currency !== 'IDR' && (
                  <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    ≈ {formatCurrency(amountIdr, currency)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Program Penyaluran Infaq
              </label>
              <select
                value={
                  PROGRAM_OPTIONS.some((o) => o.title === programTitle) ? programTitle : 'custom'
                }
                onChange={(e) => {
                  const found = PROGRAM_OPTIONS.find((o) => o.title === e.target.value);
                  if (found) {
                    setProgramTitle(found.title);
                    setSdgGoal(found.sdg);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                {PROGRAM_OPTIONS.map((opt) => (
                  <option key={opt.title} value={opt.title}>
                    {opt.title}
                  </option>
                ))}
                <option value="custom">Kustom (Tulis Sendiri)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Judul / Peruntukan Infaq
              </label>
              <input
                required
                maxLength={140}
                value={programTitle}
                onChange={(e) => setProgramTitle(e.target.value)}
                placeholder="Nama program infaq rutin"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Atas Nama Donatur / Muzakki
              </label>
              <input
                required
                maxLength={100}
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder="Nama donatur"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Tanggal Autodebit Setiap Bulan
              </label>
              <select
                value={debitDay}
                onChange={(e) => setDebitDay(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums"
              >
                {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={day}>
                    Setiap Tanggal {day}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Sumber Dana Autodebit Syariah
              </label>
              <select
                value={paymentChannel}
                onChange={(e) => setPaymentChannel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                {AUTODEBIT_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Akad
                </label>
                <select
                  value={akad}
                  onChange={(e) => setAkad(e.target.value as 'ziswaf' | 'wakalah')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                >
                  <option value="ziswaf">ZISWAF</option>
                  <option value="wakalah">Wakalah</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Target SDG
                </label>
                <select
                  value={sdgGoal}
                  onChange={(e) => setSdgGoal(e.target.value as SdgGoal)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                >
                  <option value="SDG1">SDG 1 · Sosial</option>
                  <option value="SDG8">SDG 8 · UMKM</option>
                  <option value="SDG10">SDG 10 · Inklusif</option>
                  <option value="SDG12">SDG 12 · Halal</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              0% biaya admin platform · Nominal atau tanggal autodebit dapat diubah atau dijeda kapan saja.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPlan}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {savingPlan && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {savingPlan ? 'Menyimpan...' : 'Aktifkan Autodebit Bulanan'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Recurring Plans List */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {recurringPlans.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Belum ada jadwal autodebit infaq bulanan yang aktif.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Klik <strong>Atur Autodebit Baru</strong> untuk menyisihkan infaq otomatis setiap bulan dengan nominal fleksibel.
            </p>
          </div>
        ) : (
          recurringPlans.map((plan) => {
            const canManage = isAdmin || plan.ownerId === user?.uid;
            const isEditing = editingPlanId === plan.id;
            const isExecuting = executingId === plan.id;

            return (
              <div
                key={plan.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        plan.status === 'active'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : plan.status === 'paused'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {plan.status === 'active'
                        ? 'Autodebit Aktif'
                        : plan.status === 'paused'
                          ? 'Dijeda Sementara'
                          : 'Dibatalkan'}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      {plan.sdgGoal} · {plan.akad.toUpperCase()}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-slate-500 dark:text-slate-400">{plan.paymentChannel}</span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {plan.programTitle}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>Donatur: {plan.donorName}</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <CalendarClock className="w-3.5 h-3.5" />
                      Setiap tgl {plan.debitDay} · Berikutnya: {plan.nextBillingDate}
                    </span>
                    <span className="font-mono tabular-nums">
                      Terdebet {plan.executionCount}×
                      {plan.lastExecutedAt ? ` (Terakhir ${plan.lastExecutedAt})` : ''}
                    </span>
                  </div>

                  {isEditing && (
                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      {FLEXIBLE_PRESETS_IDR.slice(0, 4).map((p) => (
                        <button
                          key={p.value}
                          type="button"
                          onClick={() => setEditAmountIdr(p.value)}
                          className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums border ${
                            editAmountIdr === p.value
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                      <input
                        type="number"
                        min={10000}
                        max={500000000}
                        step={5000}
                        value={editAmountIdr}
                        onChange={(e) =>
                          setEditAmountIdr(Math.max(10000, Number(e.target.value) || 10000))
                        }
                        className="w-36 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleSaveFlexibleNominal(plan)}
                        className="px-3 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap"
                      >
                        {savingEdit ? 'Menyimpan...' : 'Simpan Nominal'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPlanId(null)}
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="text-left lg:text-right mr-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Nominal / Bulan</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(plan.amountIdr, currency)}
                    </p>
                  </div>

                  {canManage && plan.status !== 'cancelled' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPlanId(plan.id);
                          setEditAmountIdr(plan.amountIdr);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Ubah Nominal
                      </button>

                      {plan.status === 'active' && (
                        <button
                          type="button"
                          disabled={isExecuting}
                          onClick={() => void handleExecuteAutodebit(plan)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          {isExecuting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          {isExecuting ? 'Memproses...' : 'Proses Siklus Bulan Ini'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          void updateRecurringPlan(plan.id, {
                            status: plan.status === 'active' ? 'paused' : 'active',
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        {plan.status === 'active' ? (
                          <>
                            <Pause className="w-3.5 h-3.5 text-amber-600" />
                            Jeda
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 text-emerald-600" />
                            Aktifkan
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void updateRecurringPlan(plan.id, { status: 'cancelled' })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-700 dark:text-rose-400 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Batalkan
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
