import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Coins,
  Info,
  QrCode,
  RefreshCw,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { CurrencyCode, LanguageCode, SdgGoal } from '../types/islamicity';
import { formatCurrency } from '../utils/currency';

interface MetalsPriceResponse {
  source: 'live_spot' | 'referensi_pasar';
  updatedAt: string;
  usdIdrRate: number;
  goldUsdPerOz: number;
  silverUsdPerOz: number;
  goldIdrPerGram: number;
  silverIdrPerGram: number;
  dirhamIdr: number;
  dinarIdr: number;
  nisabGoldAnnualIdr: number;
  nisabGoldMonthlyIdr: number;
  nisabSilverAnnualIdr: number;
  nisabSilverMonthlyIdr: number;
}

interface ZakatCalculatorSectionProps {
  currency: CurrencyCode;
  language: LanguageCode;
  onPayZakat: (payload: {
    txType: 'zakat' | 'donation';
    amountIdr: number;
    title: string;
    sdgGoal: SdgGoal;
  }) => void;
}

const DEFAULT_METALS: MetalsPriceResponse = {
  source: 'referensi_pasar',
  updatedAt: new Date().toISOString(),
  usdIdrRate: 16050,
  goldUsdPerOz: 2665.0,
  silverUsdPerOz: 31.4,
  goldIdrPerGram: 1375167,
  silverIdrPerGram: 16202,
  dirhamIdr: 48201,
  dinarIdr: 5844460,
  nisabGoldAnnualIdr: 116889195,
  nisabGoldMonthlyIdr: 9740766,
  nisabSilverAnnualIdr: 9640190,
  nisabSilverMonthlyIdr: 803349,
};

export function ZakatCalculatorSection({
  currency,
  language,
  onPayZakat,
}: ZakatCalculatorSectionProps) {
  const [mode, setMode] = useState<'penghasilan' | 'fitrah'>('penghasilan');
  const [metals, setMetals] = useState<MetalsPriceResponse>(DEFAULT_METALS);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [showCustomRates, setShowCustomRates] = useState(false);
  const [customGoldPerGram, setCustomGoldPerGram] = useState<number | null>(null);
  const [customSilverPerGram, setCustomSilverPerGram] = useState<number | null>(null);

  // Zakat Penghasilan State
  const [period, setPeriod] = useState<'bulanan' | 'tahunan'>('bulanan');
  const [nisabBasis, setNisabBasis] = useState<'emas' | 'perak'>('emas');
  const [calcMethod, setCalcMethod] = useState<'netto' | 'bruto'>('netto');
  const [mainIncomeIdr, setMainIncomeIdr] = useState(12000000);
  const [bonusIncomeIdr, setBonusIncomeIdr] = useState(2500000);
  const [essentialExpenseIdr, setEssentialExpenseIdr] = useState(3500000);

  // Zakat Fitrah State
  const [soulCount, setSoulCount] = useState(4);
  const [fitrahStandard, setFitrahStandard] = useState<'beras_2_5' | 'beras_2_7' | 'dirham'>('beras_2_5');
  const [ricePricePerKg, setRicePricePerKg] = useState(16000);

  const fetchMetalPrices = useCallback(async (forceRefresh = false) => {
    setLoadingPrices(true);
    try {
      const res = await fetch(`/api/metals/prices${forceRefresh ? '?refresh=1' : ''}`);
      if (res.ok) {
        const data = (await res.json()) as MetalsPriceResponse;
        setMetals(data);
      }
    } catch {
      // Keep existing benchmark values if request fails
    } finally {
      setLoadingPrices(false);
    }
  }, []);

  useEffect(() => {
    void fetchMetalPrices(false);
  }, [fetchMetalPrices]);

  const effectiveGoldPerGram = customGoldPerGram ?? metals.goldIdrPerGram;
  const effectiveSilverPerGram = customSilverPerGram ?? metals.silverIdrPerGram;
  const effectiveDirhamIdr = Math.round(effectiveSilverPerGram * 2.975);
  const effectiveDinarIdr = Math.round(effectiveGoldPerGram * 4.25);

  const incomeCalc = useMemo(() => {
    const gross = Math.max(0, mainIncomeIdr) + Math.max(0, bonusIncomeIdr);
    const baseAmount =
      calcMethod === 'netto' ? Math.max(0, gross - Math.max(0, essentialExpenseIdr)) : gross;

    const nisabAnnual =
      nisabBasis === 'emas' ? effectiveGoldPerGram * 85 : effectiveSilverPerGram * 595;
    const nisabThreshold = period === 'bulanan' ? Math.round(nisabAnnual / 12) : nisabAnnual;

    const wajibZakat = baseAmount >= nisabThreshold && baseAmount > 0;
    const zakatAmountIdr = wajibZakat ? Math.round(baseAmount * 0.025) : 0;
    const suggestedInfaqIdr = !wajibZakat && baseAmount > 0 ? Math.round(baseAmount * 0.025) : 0;

    const goldGramEquivalent =
      effectiveGoldPerGram > 0 ? zakatAmountIdr / effectiveGoldPerGram : 0;
    const dirhamEquivalent = effectiveDirhamIdr > 0 ? zakatAmountIdr / effectiveDirhamIdr : 0;

    return {
      gross,
      baseAmount,
      nisabThreshold,
      wajibZakat,
      zakatAmountIdr,
      suggestedInfaqIdr,
      goldGramEquivalent,
      dirhamEquivalent,
    };
  }, [
    mainIncomeIdr,
    bonusIncomeIdr,
    essentialExpenseIdr,
    calcMethod,
    nisabBasis,
    period,
    effectiveGoldPerGram,
    effectiveSilverPerGram,
    effectiveDirhamIdr,
  ]);

  const fitrahCalc = useMemo(() => {
    const souls = Math.max(1, Math.min(50, soulCount));
    const kgPerSoul = fitrahStandard === 'beras_2_7' ? 2.7 : 2.5;
    const totalKg = Number((souls * kgPerSoul).toFixed(1));

    const perSoulIdr =
      fitrahStandard === 'dirham'
        ? effectiveDirhamIdr
        : Math.round(kgPerSoul * Math.max(5000, ricePricePerKg));
    const totalIdr = perSoulIdr * souls;
    const silverGramEquivalent =
      effectiveSilverPerGram > 0 ? totalIdr / effectiveSilverPerGram : 0;
    const dirhamEquivalent = effectiveDirhamIdr > 0 ? totalIdr / effectiveDirhamIdr : 0;

    return {
      souls,
      kgPerSoul,
      totalKg,
      perSoulIdr,
      totalIdr,
      silverGramEquivalent,
      dirhamEquivalent,
    };
  }, [soulCount, fitrahStandard, ricePricePerKg, effectiveDirhamIdr, effectiveSilverPerGram]);

  const locale = language === 'ar' ? 'ar-SA' : language === 'en' ? 'en-US' : 'id-ID';
  const updatedTimeLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(metals.updatedAt));
    } catch {
      return '-';
    }
  }, [metals.updatedAt, locale]);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      {/* Header & Mode Switch */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Kalkulator Zakat Penghasilan & Zakat Fitrah Digital
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Perhitungan nisab otomatis mengikuti estimasi harga emas (85g), perak (595g / 200 Dirham), dan konversi QRIS instan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('penghasilan')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'penghasilan'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Zakat Penghasilan
            </button>
            <button
              type="button"
              onClick={() => setMode('fitrah')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'fitrah'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Zakat Fitrah
            </button>
          </div>

          <button
            type="button"
            disabled={loadingPrices}
            onClick={() => void fetchMetalPrices(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPrices ? 'animate-spin' : ''}`} />
            Perbarui Kurs Logam
          </button>
        </div>
      </div>

      {/* Real-Time Gold, Silver & Dirham Market Ticker Strip */}
      <div className="py-4 border-y border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {metals.source === 'live_spot'
                ? 'Spot Pasar Real-Time (XAU/XAG · USD/IDR)'
                : 'Referensi Kurs Pasar Emas & Perak'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              1 USD = Rp {metals.usdIdrRate.toLocaleString('id-ID')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Diperbarui {updatedTimeLabel}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowCustomRates((p) => !p)}
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showCustomRates ? 'Tutup Penyesuaian Lokal' : 'Sesuaikan Harga Lokal'}
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Emas Murni (1 gr)</p>
            <p className="text-base font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {formatCurrency(effectiveGoldPerGram, currency)}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              1 Dinar (4.25g): {formatCurrency(effectiveDinarIdr, currency)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Perak Murni (1 gr)</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCurrency(effectiveSilverPerGram, currency)}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              1 Dirham (2.975g): {formatCurrency(effectiveDirhamIdr, currency)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Nisab Emas (85 gr / thn)</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCurrency(effectiveGoldPerGram * 85, currency)}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Bulanan: {formatCurrency(Math.round((effectiveGoldPerGram * 85) / 12), currency)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Nisab Perak (595 gr / thn)</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {formatCurrency(effectiveSilverPerGram * 595, currency)}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Bulanan: {formatCurrency(Math.round((effectiveSilverPerGram * 595) / 12), currency)}
            </p>
          </div>
        </div>

        {showCustomRates && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Override Harga Emas / gr (IDR)
              </label>
              <input
                type="number"
                min={100000}
                step={5000}
                value={effectiveGoldPerGram}
                onChange={(e) => setCustomGoldPerGram(Math.max(100000, Number(e.target.value) || 100000))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Override Harga Perak / gr (IDR)
              </label>
              <input
                type="number"
                min={1000}
                step={500}
                value={effectiveSilverPerGram}
                onChange={(e) => setCustomSilverPerGram(Math.max(1000, Number(e.target.value) || 1000))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setCustomGoldPerGram(null);
                setCustomSilverPerGram(null);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
            >
              Kembalikan ke Kurs Spot
            </button>
          </div>
        )}
      </div>

      {/* Mode 1: Zakat Penghasilan */}
      {mode === 'penghasilan' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['bulanan', 'tahunan'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1 rounded text-xs font-medium capitalize transition-colors ${
                      period === p
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Per {p === 'bulanan' ? 'Bulan' : 'Tahun'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setNisabBasis('emas')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    nisabBasis === 'emas'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Nisab Emas (85g)
                </button>
                <button
                  type="button"
                  onClick={() => setNisabBasis('perak')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    nisabBasis === 'perak'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Nisab Perak (595g)
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCalcMethod('netto')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    calcMethod === 'netto'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Netto
                </button>
                <button
                  type="button"
                  onClick={() => setCalcMethod('bruto')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    calcMethod === 'bruto'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Bruto
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Penghasilan Utama / Omset UMKM (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  value={mainIncomeIdr}
                  onChange={(e) => setMainIncomeIdr(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Pendapatan Lain / Bagi Hasil (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  value={bonusIncomeIdr}
                  onChange={(e) => setBonusIncomeIdr(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>

              {calcMethod === 'netto' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Pengeluaran Kebutuhan Pokok & Utang Jatuh Tempo (IDR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100000}
                    value={essentialExpenseIdr}
                    onChange={(e) => setEssentialExpenseIdr(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Calculation Result Panel */}
          <div className="lg:col-span-5 rounded-lg bg-stone-50/80 dark:bg-slate-950/50 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Penghasilan Kena Zakat ({calcMethod === 'netto' ? 'Netto' : 'Bruto'})
                </p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(incomeCalc.baseAmount, currency)}
                </p>
              </div>

              <div className="text-right">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ambang Nisab ({nisabBasis === 'emas' ? 'Emas' : 'Perak'})
                </p>
                <p className="text-sm font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                  {formatCurrency(incomeCalc.nisabThreshold, currency)}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div
                className={`flex items-center gap-2 text-xs font-semibold ${
                  incomeCalc.wajibZakat
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {incomeCalc.wajibZakat ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Mencapai Nisab · Wajib Zakat Profesi (2.5%)</span>
                  </>
                ) : (
                  <>
                    <Info className="w-4 h-4 shrink-0" />
                    <span>Belum Mencapai Nisab · Dianjurkan Infaq / Sedekah (2.5%)</span>
                  </>
                )}
              </div>

              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {formatCurrency(
                  incomeCalc.wajibZakat ? incomeCalc.zakatAmountIdr : incomeCalc.suggestedInfaqIdr,
                  currency,
                )}
              </p>

              {incomeCalc.wajibZakat && (
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Setara {incomeCalc.goldGramEquivalent.toFixed(3)} gr Emas ·{' '}
                  {incomeCalc.dirhamEquivalent.toFixed(2)} Dirham (2.975g)
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={(incomeCalc.wajibZakat ? incomeCalc.zakatAmountIdr : incomeCalc.suggestedInfaqIdr) < 1000}
              onClick={() => {
                const nominal = incomeCalc.wajibZakat
                  ? incomeCalc.zakatAmountIdr
                  : incomeCalc.suggestedInfaqIdr;
                onPayZakat({
                  txType: incomeCalc.wajibZakat ? 'zakat' : 'donation',
                  amountIdr: Math.max(1000, nominal),
                  title: incomeCalc.wajibZakat
                    ? `Zakat Penghasilan ${period === 'bulanan' ? 'Bulanan' : 'Tahunan'} (Nisab ${nisabBasis === 'emas' ? 'Emas 85g' : 'Perak 595g'})`
                    : `Infaq Penghasilan ${period === 'bulanan' ? 'Bulanan' : 'Tahunan'}`,
                  sdgGoal: 'SDG1',
                });
              }}
              className="w-full px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <QrCode className="w-4 h-4" />
              {incomeCalc.wajibZakat
                ? 'Tunaikan Zakat Penghasilan via QRIS'
                : 'Tunaikan Infaq Syariah via QRIS'}
            </button>
          </div>
        </div>
      ) : (
        /* Mode 2: Zakat Fitrah Digital */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Jumlah Jiwa (Muzakki & Tanggungan)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSoulCount((c) => Math.max(1, c - 1))}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-mono"
                  >
                    -
                  </button>
                  <div className="flex-1 relative">
                    <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={soulCount}
                      onChange={(e) => setSoulCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSoulCount((c) => Math.min(50, c + 1))}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-mono"
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Standar Takaran Zakat Fitrah
                </label>
                <select
                  value={fitrahStandard}
                  onChange={(e) =>
                    setFitrahStandard(e.target.value as 'beras_2_5' | 'beras_2_7' | 'dirham')
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="beras_2_5">2.5 kg Beras / Jiwa (1 Sha&apos; Standar)</option>
                  <option value="beras_2_7">2.7 kg Beras / Jiwa (Referensi BAZNAS)</option>
                  <option value="dirham">1 Dirham Perak (2.975g) / Jiwa</option>
                </select>
              </div>
            </div>

            {fitrahStandard !== 'dirham' && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Harga Beras Harian / kg (IDR)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[14000, 16000, 18000, 20000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRicePricePerKg(preset)}
                      className={`px-3 py-1 rounded border text-xs font-mono tabular-nums transition-colors ${
                        ricePricePerKg === preset
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Rp {preset.toLocaleString('id-ID')}/kg
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={5000}
                  step={500}
                  value={ricePricePerKg}
                  onChange={(e) => setRicePricePerKg(Math.max(5000, Number(e.target.value) || 5000))}
                  className="w-full sm:w-64 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-lg bg-stone-50/80 dark:bg-slate-950/50 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kewajiban per Jiwa ({fitrahStandard === 'dirham' ? '1 Dirham' : `${fitrahCalc.kgPerSoul} kg Beras`})
                </p>
                <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(fitrahCalc.perSoulIdr, currency)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total Takaran</p>
                <p className="text-sm font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                  {fitrahStandard === 'dirham'
                    ? `${fitrahCalc.souls} Dirham (${(fitrahCalc.souls * 2.975).toFixed(2)}g Perak)`
                    : `${fitrahCalc.totalKg} kg Beras`}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Coins className="w-4 h-4 shrink-0" />
                <span>Total Zakat Fitrah ({fitrahCalc.souls} Jiwa)</span>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {formatCurrency(fitrahCalc.totalIdr, currency)}
              </p>
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Estimasi nilai perak: {fitrahCalc.silverGramEquivalent.toFixed(2)} gr (
                {fitrahCalc.dirhamEquivalent.toFixed(2)} Dirham)
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                const desc =
                  fitrahStandard === 'dirham'
                    ? `Zakat Fitrah Digital · ${fitrahCalc.souls} Jiwa (${fitrahCalc.souls} Dirham Perak)`
                    : `Zakat Fitrah Digital · ${fitrahCalc.souls} Jiwa (${fitrahCalc.totalKg} kg Beras)`;
                onPayZakat({
                  txType: 'zakat',
                  amountIdr: Math.max(1000, fitrahCalc.totalIdr),
                  title: desc,
                  sdgGoal: 'SDG1',
                });
              }}
              className="w-full px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <QrCode className="w-4 h-4" />
              Bayar Zakat Fitrah via QRIS
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
