import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Database,
  Loader2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { TRANSLATIONS } from '../i18n/translations';
import type {
  AiInsightResult,
  CurrencyCode,
  LanguageCode,
  WorkspaceTab,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';
import { InfaqJumatWidget } from './InfaqJumatWidget';
import { SdgImpactCards } from './SdgImpactCards';
import { ShariaAssistantPanel } from './ShariaAssistantPanel';

interface OverviewViewProps {
  language: LanguageCode;
  currency: CurrencyCode;
  onNavigate: (tab: WorkspaceTab) => void;
  onNotify: (category: 'donation', title: string, body: string) => void;
}

export function OverviewView({ language, currency, onNavigate, onNotify }: OverviewViewProps) {
  const {
    products,
    transactions,
    jamaahList,
    events,
    dataLoading,
    seedEcosystemData,
  } = useFirebase();

  const t = TRANSLATIONS[language];
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiInsight, setAiInsight] = useState<AiInsightResult | null>(null);
  const [seeding, setSeeding] = useState(false);

  const stats = useMemo(() => {
    let totalKasIdr = 0;
    let totalOmzetIdr = 0;
    let totalZiswafIdr = 0;
    const sdgTotals = { SDG1: 0, SDG8: 0, SDG10: 0, SDG12: 0 };

    for (const tx of transactions) {
      if (tx.type === 'expense') {
        totalKasIdr -= tx.amountIdr;
      } else {
        totalKasIdr += tx.amountIdr;
      }
      if (tx.type === 'sale' || tx.type === 'pembiayaan') {
        totalOmzetIdr += tx.amountIdr;
      }
      if (tx.type === 'donation' || tx.type === 'zakat' || tx.type === 'wakaf') {
        totalZiswafIdr += tx.amountIdr;
      }
      if (tx.sdgGoal in sdgTotals) {
        sdgTotals[tx.sdgGoal] += tx.amountIdr;
      }
    }

    const lowStockCount = products.filter((p) => p.stock <= p.minStock).length;
    return {
      totalKasIdr,
      totalOmzetIdr,
      totalZiswafIdr,
      lowStockCount,
      sdgTotals,
      maxSdg: Math.max(1, ...Object.values(sdgTotals)),
    };
  }, [transactions, products]);

  const chartBars = useMemo(() => {
    const recent = [...transactions].slice(0, 6).reverse();
    const maxVal = Math.max(1, ...recent.map((tx) => tx.amountIdr));
    return recent.map((tx) => ({
      id: tx.id,
      label: tx.akad.replace('_', ' '),
      amount: tx.amountIdr,
      heightPct: Math.max(14, Math.round((tx.amountIdr / maxVal) * 100)),
      isZiswaf: tx.type === 'donation' || tx.type === 'zakat' || tx.type === 'wakaf',
    }));
  }, [transactions]);

  async function handleRequestAiInsight() {
    setAiLoading(true);
    setAiError(null);
    try {
      const response = await fetch('/api/ai/insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          focusArea: 'masjid_ukm_sdgs',
          metrics: {
            totalKasIdr: stats.totalKasIdr,
            totalOmzetIdr: stats.totalOmzetIdr,
            totalZiswafIdr: stats.totalZiswafIdr,
            productCount: products.length,
            lowStockCount: stats.lowStockCount,
            jamaahCount: jamaahList.length,
            eventCount: events.length,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal memuat analisis AI.');
      }
      setAiInsight(data as AiInsightResult);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal memuat analisis AI.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSeed() {
    setSeeding(true);
    try {
      await seedEcosystemData();
    } finally {
      setSeeding(false);
    }
  }

  const isEmpty = !dataLoading && products.length === 0 && transactions.length === 0;

  return (
    <div className="space-y-8">
      {/* Architectural Hero Split */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-white min-h-[260px] flex items-end">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/hero_masjid_islamicity_1797135248438.jpg"
            alt="Komunitas Masjid & Pasar Halal UKM Islamicity 4B"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/55 to-black/25" />

        <div className="relative z-10 w-full p-6 md:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-medium text-emerald-300 tracking-wide">
              {t.pillarsSubtitle}
            </p>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
              {t.hero.title}
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed max-w-xl">
              {t.hero.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              {t.hero.ctaDonate}
              <ArrowUpRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('marketplace')}
              className="px-4 py-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {t.hero.ctaPos}
            </button>
          </div>
        </div>
      </section>

      {isEmpty && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Mulai Ekosistem UKM Islamicity 4B Anda
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Basis data masih kosong. Muat contoh produk HalalMart, transaksi ZISWAF berantai blok SHA-256, dan jadwal kajian untuk langsung mencoba seluruh fitur.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors"
          >
            {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
            {t.seedDemoData}
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpis.kasMasjid}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {formatCurrency(stats.totalKasIdr, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {transactions.length} transaksi tercatat
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpis.omzetUkm}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {formatCurrency(stats.totalOmzetIdr, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {products.length} SKU aktif · {stats.lowStockCount} stok menipis
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpis.donasiBlockchain}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(stats.totalZiswafIdr, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Teraudit SHA-256 · Bebas Riba
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpis.indeksSdgs}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {jamaahList.length} / {events.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Jamaah Terdaftar · Agenda Dakwah
          </p>
        </div>
      </section>

      {/* Main Analytics + SDGs Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Cashflow & Blockchain Activity Chart */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Arus Transaksi Syariah & ZISWAF Real-Time
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Distribusi 6 blok transaksi terbaru · Hijau: Dana Sosial ZISWAF · Slate: Niaga UMKM
              </p>
            </div>
            <TrendingUp className="w-5 h-5 text-emerald-600 shrink-0" />
          </div>

          {chartBars.length === 0 ? (
            <div className="h-44 flex items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-500">
              {t.common.noData}
            </div>
          ) : (
            <div className="h-48 flex items-end gap-3 pt-4 border-b border-slate-200 dark:border-slate-800 pb-2">
              {chartBars.map((bar) => (
                <div key={bar.id} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate max-w-full">
                    {formatCurrency(bar.amount, currency)}
                  </span>
                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                    <div
                      style={{ height: `${bar.heightPct}%` }}
                      className={`w-full rounded-t-md transition-all duration-300 ${
                        bar.isZiswaf
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-slate-700 dark:bg-slate-500'
                      }`}
                    />
                  </div>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 capitalize truncate max-w-full">
                    {bar.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* UN SDGs Impact Allocation */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Kontribusi SDGs Pemberdayaan Ekonomi Umat
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Pemetaan alokasi modal produktif, ZISWAF, dan niaga halal
            </p>
          </div>

          <div className="space-y-4">
            {[
              { code: 'SDG1' as const, label: 'SDG 1 · Pengentasan Kemiskinan (ZISWAF)' },
              { code: 'SDG8' as const, label: 'SDG 8 · Pertumbuhan Ekonomi & UMKM Halal' },
              { code: 'SDG10' as const, label: 'SDG 10 · Pembiayaan Inklusif Amanah' },
              { code: 'SDG12' as const, label: 'SDG 12 · Konsumsi & Produksi Berkah' },
            ].map((sdg) => {
              const amount = stats.sdgTotals[sdg.code];
              const widthPct = Math.round((amount / stats.maxSdg) * 100);
              return (
                <div key={sdg.code} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                      {sdg.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      {formatCurrency(amount, currency)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, widthPct)}%` }}
                      className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all duration-300"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* SDGs Social Transparency Impact Summary Cards */}
      <SdgImpactCards
        language={language}
        currency={currency}
        transactions={transactions}
        products={products}
        jamaahList={jamaahList}
        events={events}
        onNavigate={onNavigate}
      />

      {/* Instant Friday Infaq & Sedekah QRIS Module */}
      <InfaqJumatWidget currency={currency} onNotify={onNotify} />

      {/* Gemini AI Strategic Advisor */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.ai.title}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.ai.promptHint}
            </p>
          </div>

          <button
            type="button"
            disabled={aiLoading}
            onClick={handleRequestAiInsight}
            className="px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {aiLoading ? t.ai.generating : t.ai.generateBtn}
          </button>
        </div>

        {aiError && (
          <div className="p-4 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300">
            {aiError}
          </div>
        )}

        {aiInsight && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {aiInsight.headline}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="space-y-1">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Kepatuhan Syariah
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {aiInsight.shariaComplianceNote}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Evaluasi Dampak SDGs
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {aiInsight.sdgImpactSummary}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Proyeksi Arus Kas
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {aiInsight.cashflowOutlook}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Rekomendasi Tindakan Prioritas
              </p>
              <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {aiInsight.recommendations.map((rec, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* Interactive AI Syariah Assistant (Muamalah, Fatwa Halal UMKM, Keuangan Syariah) */}
      <ShariaAssistantPanel
        language={language}
        contextMetrics={{
          kasIdr: stats.totalKasIdr,
          omzetIdr: stats.totalOmzetIdr,
          ziswafIdr: stats.totalZiswafIdr,
          productCount: products.length,
          jamaahCount: jamaahList.length,
        }}
      />
    </div>
  );
}
