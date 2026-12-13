import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Briefcase,
  Download,
  FileSpreadsheet,
  FileText,
  HeartHandshake,
  Leaf,
  ShieldCheck,
} from 'lucide-react';
import {
  exportSdgImpactCsv,
  exportSdgImpactExcel,
  exportSdgImpactPdf,
} from '../utils/sdgReportExport';
import type {
  CommunityEvent,
  CurrencyCode,
  JamaahMember,
  LanguageCode,
  LedgerTransaction,
  ProductItem,
  WorkspaceTab,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';

interface SdgImpactCardsProps {
  language: LanguageCode;
  currency: CurrencyCode;
  transactions: LedgerTransaction[];
  products: ProductItem[];
  jamaahList: JamaahMember[];
  events: CommunityEvent[];
  onNavigate: (tab: WorkspaceTab) => void;
}

type FocusFilter = 'all' | 'economy' | 'social';

const SECTION_COPY: Record<
  LanguageCode,
  {
    sectionTitle: string;
    sectionSubtitle: string;
    filterAll: string;
    filterEconomy: string;
    filterSocial: string;
    auditLabel: string;
    exportPdf: string;
    exportExcel: string;
    exportingExcel: string;
    exportCsv: string;
  }
> = {
  id: {
    sectionTitle: 'Transparansi Dampak Sosial & SDGs Masjid',
    sectionSubtitle:
      'Ringkasan terukur pemberdayaan ekonomi umat, pendidikan masjid, jaring sosial ZISWAF, dan produksi halal berkelanjutan',
    filterAll: 'Semua Dampak',
    filterEconomy: 'Ekonomi & UKM',
    filterSocial: 'Pendidikan & ZISWAF',
    auditLabel: 'Terverifikasi SHA-256',
    exportPdf: 'Ekspor PDF',
    exportExcel: 'Ekspor Excel (.xlsx)',
    exportingExcel: 'Menyiapkan Excel...',
    exportCsv: 'Ekspor CSV',
  },
  en: {
    sectionTitle: 'Mosque Social Transparency & SDGs Impact',
    sectionSubtitle:
      'Auditable summary of community economic empowerment, mosque education, ZISWAF safety nets, and sustainable halal commerce',
    filterAll: 'All Impact',
    filterEconomy: 'Economy & MSME',
    filterSocial: 'Education & ZISWAF',
    auditLabel: 'SHA-256 Verified',
    exportPdf: 'Export PDF',
    exportExcel: 'Export Excel (.xlsx)',
    exportingExcel: 'Preparing Excel...',
    exportCsv: 'Export CSV',
  },
  ar: {
    sectionTitle: 'الشفافية الاجتماعية وأثر أهداف التنمية المستدامة',
    sectionSubtitle:
      'ملخص موثق لتمكين الاقتصاد المجتمعي والتعليم المسجدي وشبكة التكافل الاجتماعي والإنتاج الحلال المستدام',
    filterAll: 'كل الأثر',
    filterEconomy: 'الاقتصاد والمشاريع',
    filterSocial: 'التعليم والزكاة',
    auditLabel: 'موثق بتقنية SHA-256',
    exportPdf: 'تصدير PDF',
    exportExcel: 'تصدير Excel',
    exportingExcel: 'جاري تجهيز Excel...',
    exportCsv: 'تصدير CSV',
  },
};

export function SdgImpactCards({
  language,
  currency,
  transactions,
  products,
  jamaahList,
  events,
  onNavigate,
}: SdgImpactCardsProps) {
  const [focus, setFocus] = useState<FocusFilter>('all');
  const [exportingExcel, setExportingExcel] = useState(false);
  const copy = SECTION_COPY[language];

  const metrics = useMemo(() => {
    const econTx = transactions.filter(
      (tx) =>
        tx.sdgGoal === 'SDG8' ||
        tx.sdgGoal === 'SDG10' ||
        tx.type === 'sale' ||
        tx.type === 'pembiayaan',
    );
    const econVolumeIdr = econTx.reduce((sum, tx) => sum + tx.amountIdr, 0);
    const econVerifiedCount = econTx.filter((tx) => tx.status === 'verified').length;
    const ukmPartnersCount = jamaahList.filter((j) => j.segment === 'pelanggan_ukm').length;

    const eduEvents = events.filter(
      (ev) => ev.category === 'kajian' || ev.category === 'pelatihan_ukm',
    );
    const activeReminders = eduEvents.filter((ev) => ev.reminderEnabled).length;
    const nextEduEvent = eduEvents[0] ?? events[0] ?? null;

    const ziswafTx = transactions.filter(
      (tx) =>
        tx.sdgGoal === 'SDG1' ||
        tx.type === 'donation' ||
        tx.type === 'zakat' ||
        tx.type === 'wakaf',
    );
    const ziswafVolumeIdr = ziswafTx.reduce((sum, tx) => sum + tx.amountIdr, 0);
    const ziswafVerifiedCount = ziswafTx.filter((tx) => tx.status === 'verified').length;
    const muzakkiCount = jamaahList.filter((j) => j.segment === 'muzakki').length;
    const mustahikCount = jamaahList.filter((j) => j.segment === 'mustahik').length;

    const sdg12Tx = transactions.filter((tx) => tx.sdgGoal === 'SDG12');
    const sdg12VolumeIdr = sdg12Tx.reduce((sum, tx) => sum + tx.amountIdr, 0);
    const totalHalalUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const syncedProductsCount = products.filter((p) => p.syncChannels.length > 0).length;

    return {
      econVolumeIdr,
      econCount: econTx.length,
      econVerifiedCount,
      ukmPartnersCount,
      eduEventsCount: eduEvents.length,
      totalEventsCount: events.length,
      activeReminders,
      nextEduTitle: nextEduEvent?.title ?? null,
      nextEduSchedule: nextEduEvent?.scheduledAt ?? null,
      jamaahTotal: jamaahList.length,
      ziswafVolumeIdr,
      ziswafCount: ziswafTx.length,
      ziswafVerifiedCount,
      muzakkiCount,
      mustahikCount,
      sdg12VolumeIdr,
      sdg12Count: sdg12Tx.length,
      totalHalalUnits,
      syncedProductsCount,
      productsCount: products.length,
    };
  }, [transactions, products, jamaahList, events]);

  const cards = useMemo(() => {
    const allCards = [
      {
        id: 'economy',
        group: 'economy' as const,
        kicker:
          language === 'ar'
            ? 'الهدف 8 و 10 · المعاملة'
            : language === 'en'
              ? 'SDG 8 & SDG 10 · Bermuamalah'
              : 'SDG 8 & SDG 10 · Bermuamalah',
        title:
          language === 'ar'
            ? 'التمكين الاقتصادي للأمة والمشاريع'
            : language === 'en'
              ? 'Community Economic & MSME Empowerment'
              : 'Pemberdayaan Ekonomi Umat & UKM',
        primaryMetric: formatCurrency(metrics.econVolumeIdr, currency),
        primaryCaption:
          language === 'ar'
            ? `${metrics.econVerifiedCount} من ${metrics.econCount} معاملة موثقة`
            : language === 'en'
              ? `${metrics.econVerifiedCount} of ${metrics.econCount} transactions verified`
              : `${metrics.econVerifiedCount} dari ${metrics.econCount} transaksi modal & niaga terverifikasi`,
        statLeftLabel:
          language === 'ar' ? 'شركاء المشاريع' : language === 'en' ? 'MSME Partners' : 'Mitra UKM Aktif',
        statLeftValue: `${metrics.ukmPartnersCount}`,
        statRightLabel:
          language === 'ar' ? 'المنتجات الحلال' : language === 'en' ? 'Halal SKUs' : 'SKU Halal Terdaftar',
        statRightValue: `${metrics.productsCount}`,
        actionLabel:
          language === 'ar'
            ? 'عرض سجل التمويل'
            : language === 'en'
              ? 'Open Ledger & Financing'
              : 'Lihat Pembiayaan & Ledger',
        targetTab: 'finance' as WorkspaceTab,
        Icon: Briefcase,
        accentClass: 'text-amber-600 dark:text-amber-400',
      },
      {
        id: 'education',
        group: 'social' as const,
        kicker:
          language === 'ar'
            ? 'الهدف 4 · الدعوة والتعليم'
            : language === 'en'
              ? 'SDG 4 · Berdakwah'
              : 'SDG 4 · Berdakwah & Literasi',
        title:
          language === 'ar'
            ? 'التعليم المسجدي وتدريب رواد الأعمال'
            : language === 'en'
              ? 'Mosque Education & MSME Academy'
              : 'Pendidikan Masjid & Pelatihan UKM',
        primaryMetric:
          language === 'ar'
            ? `${metrics.eduEventsCount} برامج`
            : language === 'en'
              ? `${metrics.eduEventsCount} Programs`
              : `${metrics.eduEventsCount} Agenda Aktif`,
        primaryCaption: metrics.nextEduTitle
          ? `${metrics.nextEduTitle}${metrics.nextEduSchedule ? ` · ${metrics.nextEduSchedule}` : ''}`
          : language === 'ar'
            ? 'لا توجد برامج مجدولة حالياً'
            : language === 'en'
              ? 'Schedule sermons and MSME workshops in Community tab'
              : 'Jadwalkan kajian & pelatihan bisnis halal di menu Jamaah',
        statLeftLabel:
          language === 'ar' ? 'إجمالي الجماعة' : language === 'en' ? 'Registered Jamaah' : 'Jamaah Terdaftar',
        statLeftValue: `${metrics.jamaahTotal}`,
        statRightLabel:
          language === 'ar' ? 'تذكير مفعل' : language === 'en' ? 'Active Reminders' : 'Pengingat Aktif',
        statRightValue: `${metrics.activeReminders}/${metrics.totalEventsCount}`,
        actionLabel:
          language === 'ar'
            ? 'إدارة الأنشطة'
            : language === 'en'
              ? 'Manage Education Agenda'
              : 'Kelola Agenda Pendidikan',
        targetTab: 'community' as WorkspaceTab,
        Icon: BookOpen,
        accentClass: 'text-sky-600 dark:text-sky-400',
      },
      {
        id: 'ziswaf',
        group: 'social' as const,
        kicker:
          language === 'ar'
            ? 'الهدف 1 و 2 · الجماعة'
            : language === 'en'
              ? 'SDG 1 · Berjamaah'
              : 'SDG 1 · Berjamaah & ZISWAF',
        title:
          language === 'ar'
            ? 'شبكة الأمان الاجتماعي والزكاة الشفافة'
            : language === 'en'
              ? 'Social Safety Net & Transparent ZISWAF'
              : 'Jaring Sosial & Penyaluran ZISWAF',
        primaryMetric: formatCurrency(metrics.ziswafVolumeIdr, currency),
        primaryCaption:
          language === 'ar'
            ? `${metrics.ziswafVerifiedCount}/${metrics.ziswafCount} ${copy.auditLabel}`
            : language === 'en'
              ? `${metrics.ziswafVerifiedCount} of ${metrics.ziswafCount} blocks ${copy.auditLabel}`
              : `${metrics.ziswafVerifiedCount} dari ${metrics.ziswafCount} blok dana sosial terverifikasi`,
        statLeftLabel:
          language === 'ar' ? 'المزكون' : language === 'en' ? 'Muzakki' : 'Muzakki Tercatat',
        statLeftValue: `${metrics.muzakkiCount}`,
        statRightLabel:
          language === 'ar' ? 'المستحقون' : language === 'en' ? 'Mustahik' : 'Mustahik Penerima',
        statRightValue: `${metrics.mustahikCount}`,
        actionLabel:
          language === 'ar'
            ? 'تدقيق الزكاة والوقف'
            : language === 'en'
              ? 'Audit ZISWAF Ledger'
              : 'Audit ZISWAF Transparan',
        targetTab: 'finance' as WorkspaceTab,
        Icon: HeartHandshake,
        accentClass: 'text-emerald-700 dark:text-emerald-400',
      },
      {
        id: 'halal-production',
        group: 'economy' as const,
        kicker:
          language === 'ar'
            ? 'الهدف 12 · الشريعة'
            : language === 'en'
              ? 'SDG 12 · Bersyariah'
              : 'SDG 12 · Bersyariah & Halal',
        title:
          language === 'ar'
            ? 'الإنتاج والاستهلاك الحلال المستدام'
            : language === 'en'
              ? 'Sustainable Halal Supply & Commerce'
              : 'Produksi & Rantai Pasok Halal Berkah',
        primaryMetric:
          metrics.sdg12VolumeIdr > 0
            ? formatCurrency(metrics.sdg12VolumeIdr, currency)
            : `${metrics.totalHalalUnits.toLocaleString('id-ID')} unit`,
        primaryCaption:
          language === 'ar'
            ? `${metrics.syncedProductsCount} منتجات متزامنة عبر المنصات`
            : language === 'en'
              ? `${metrics.syncedProductsCount} of ${metrics.productsCount} halal SKUs synced cross-channel`
              : `${metrics.syncedProductsCount} dari ${metrics.productsCount} produk halal tersinkronisasi`,
        statLeftLabel:
          language === 'ar' ? 'إجمالي المخزون' : language === 'en' ? 'Halal Stock Units' : 'Total Stok Halal',
        statLeftValue: `${metrics.totalHalalUnits}`,
        statRightLabel:
          language === 'ar' ? 'معاملات SDG12' : language === 'en' ? 'SDG 12 Entries' : 'Transaksi SDG 12',
        statRightValue: `${metrics.sdg12Count}`,
        actionLabel:
          language === 'ar'
            ? 'مراقبة السوق الحلال'
            : language === 'en'
              ? 'Inspect Halal Inventory'
              : 'Pantau Stok & Marketplace',
        targetTab: 'marketplace' as WorkspaceTab,
        Icon: Leaf,
        accentClass: 'text-emerald-600 dark:text-emerald-400',
      },
    ];

    if (focus === 'all') return allCards;
    return allCards.filter((card) => card.group === focus);
  }, [metrics, currency, language, focus, copy.auditLabel]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {copy.sectionTitle}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.sectionSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
            {(
              [
                { id: 'all', label: copy.filterAll },
                { id: 'economy', label: copy.filterEconomy },
                { id: 'social', label: copy.filterSocial },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFocus(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  focus === tab.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => exportSdgImpactPdf(transactions, products, jamaahList, events, currency)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>{copy.exportPdf}</span>
          </button>

          <button
            type="button"
            disabled={exportingExcel}
            onClick={async () => {
              setExportingExcel(true);
              try {
                await exportSdgImpactExcel(transactions, products, jamaahList, events, currency);
              } finally {
                setExportingExcel(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{exportingExcel ? copy.exportingExcel : copy.exportExcel}</span>
          </button>

          <button
            type="button"
            onClick={() => exportSdgImpactCsv(transactions, products, jamaahList, events, currency)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{copy.exportCsv}</span>
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-4 ${
          focus === 'all' ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-2'
        }`}
      >
        {cards.map((card) => {
          const Icon = card.Icon;
          return (
            <article
              key={card.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                    {card.kicker}
                  </span>
                  <Icon className={`w-4 h-4 shrink-0 ${card.accentClass}`} />
                </div>

                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {card.title}
                </h3>

                <div>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                    {card.primaryMetric}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                    {card.primaryCaption}
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 truncate">
                      {card.statLeftLabel}
                    </p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {card.statLeftValue}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 truncate">
                      {card.statRightLabel}
                    </p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {card.statRightValue}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(card.targetTab)}
                  className="w-full pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors"
                >
                  <span className="truncate">{card.actionLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
