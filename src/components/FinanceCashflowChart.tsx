import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Calendar, TrendingUp, X } from 'lucide-react';
import type { CurrencyCode, LanguageCode, LedgerTransaction } from '../types/islamicity';
import { CURRENCY_RATES_PER_IDR, formatCurrency } from '../utils/currency';

interface FinanceCashflowChartProps {
  transactions: LedgerTransaction[];
  currency: CurrencyCode;
  language: LanguageCode;
  selectedMonthKey: string | null;
  onSelectMonth: (monthKey: string | null) => void;
}

interface MonthlyBucket {
  monthKey: string;
  label: string;
  fullLabel: string;
  infaqIdr: number;
  infaqOnlyIdr: number;
  zakatWakafIdr: number;
  omsetIdr: number;
  saleOnlyIdr: number;
  pembiayaanIdr: number;
  expenseIdr: number;
  netIdr: number;
  txCount: number;
  // Converted to active currency for chart plotting
  infaq: number;
  omset: number;
  expense: number;
  net: number;
}

const CHART_COPY: Record<
  LanguageCode,
  {
    title: string;
    subtitle: string;
    months6: string;
    months12: string;
    barMode: string;
    areaMode: string;
    infaqSeries: string;
    omsetSeries: string;
    expenseSeries: string;
    netSeries: string;
    totalInfaq: string;
    totalOmset: string;
    totalExpense: string;
    netCashflow: string;
    selectedMonth: string;
    clearMonth: string;
    infaqBreakdown: string;
    zakatWakafBreakdown: string;
    saleBreakdown: string;
    amanahBreakdown: string;
    txUnit: string;
    emptyMsg: string;
    clickHint: string;
  }
> = {
  id: {
    title: 'Analisis Arus Kas Bulanan Infaq & Omset UMKM',
    subtitle: 'Perbandingan arus masuk dana sosial ZISWAF, omset niaga halal UMKM, dan pengeluaran operasional',
    months6: '6 Bulan',
    months12: '12 Bulan',
    barMode: 'Batang',
    areaMode: 'Tren Area',
    infaqSeries: 'Infaq & ZISWAF',
    omsetSeries: 'Omset UMKM',
    expenseSeries: 'Pengeluaran',
    netSeries: 'Surplus Bersih',
    totalInfaq: 'Total Infaq & ZISWAF',
    totalOmset: 'Total Omset UMKM',
    totalExpense: 'Total Pengeluaran',
    netCashflow: 'Arus Kas Bersih',
    selectedMonth: 'Rincian Bulan Terpilih',
    clearMonth: 'Tampilkan Semua Bulan',
    infaqBreakdown: 'Infaq / Sedekah',
    zakatWakafBreakdown: 'Zakat & Wakaf',
    saleBreakdown: 'Penjualan UMKM',
    amanahBreakdown: 'Pembiayaan Amanah',
    txUnit: 'transaksi',
    emptyMsg: 'Belum ada transaksi tercatat untuk memetakan arus kas bulanan.',
    clickHint: 'Klik batang atau titik bulan pada grafik untuk memfilter tabel buku besar.',
  },
  en: {
    title: 'Monthly Infaq & MSME Turnover Cashflow Analysis',
    subtitle: 'Interactive monthly comparison of ZISWAF social inflows, halal MSME revenue, and operational expenses',
    months6: '6 Months',
    months12: '12 Months',
    barMode: 'Bar Chart',
    areaMode: 'Area Trend',
    infaqSeries: 'Infaq & ZISWAF',
    omsetSeries: 'MSME Turnover',
    expenseSeries: 'Expenses',
    netSeries: 'Net Surplus',
    totalInfaq: 'Total Infaq & ZISWAF',
    totalOmset: 'Total MSME Turnover',
    totalExpense: 'Total Expenses',
    netCashflow: 'Net Cashflow',
    selectedMonth: 'Selected Month Breakdown',
    clearMonth: 'Show All Months',
    infaqBreakdown: 'Infaq / Charity',
    zakatWakafBreakdown: 'Zakat & Waqf',
    saleBreakdown: 'MSME Sales',
    amanahBreakdown: 'Amanah Financing',
    txUnit: 'transactions',
    emptyMsg: 'No transactions recorded yet to plot monthly cashflow.',
    clickHint: 'Click any month bar or point on the chart to filter the ledger table below.',
  },
  ar: {
    title: 'تحليل التدفق النقدي الشهري للإنفاق ومبيعات المشاريع',
    subtitle: 'مقارنة شهرية تفاعلية لتدفقات الزكاة والإنفاق وإيرادات المشاريع الحلال والمصروفات',
    months6: '6 أشهر',
    months12: '12 شهراً',
    barMode: 'أعمدة',
    areaMode: 'اتجاه مساحي',
    infaqSeries: 'الإنفاق والزكاة',
    omsetSeries: 'مبيعات المشاريع',
    expenseSeries: 'المصروفات',
    netSeries: 'صافي الفائض',
    totalInfaq: 'إجمالي الإنفاق والزكاة',
    totalOmset: 'إجمالي مبيعات المشاريع',
    totalExpense: 'إجمالي المصروفات',
    netCashflow: 'صافي التدفق النقدي',
    selectedMonth: 'تفاصيل الشهر المحدد',
    clearMonth: 'عرض كل الأشهر',
    infaqBreakdown: 'إنفاق وصدقة',
    zakatWakafBreakdown: 'زكاة ووقف',
    saleBreakdown: 'مبيعات حلال',
    amanahBreakdown: 'تمويل أمانة',
    txUnit: 'معاملات',
    emptyMsg: 'لا توجد معاملات مسجلة بعد لعرض التدفق النقدي الشهري.',
    clickHint: 'انقر على أي شهر في الرسم البياني لتصفية سجل الأستاذ أدناه.',
  },
};

export function resolveTransactionDate(createdAt: unknown): Date {
  if (!createdAt) return new Date();
  if (createdAt instanceof Date) return Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;
  if (typeof createdAt === 'object' && createdAt !== null) {
    const maybeTs = createdAt as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      return Number.isNaN(d.getTime()) ? new Date() : d;
    }
    if (typeof maybeTs.seconds === 'number') {
      return new Date(maybeTs.seconds * 1000);
    }
  }
  if (typeof createdAt === 'string' || typeof createdAt === 'number') {
    const d = new Date(createdAt);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }
  return new Date();
}

export function toMonthKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function formatAxisTick(value: number, currency: CurrencyCode): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (currency === 'IDR') {
    if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}M`;
    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}jt`;
    if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`;
    return `${sign}${Math.round(abs)}`;
  }

  const prefix = currency === 'USD' ? '$' : currency === 'SAR' ? 'SAR ' : '';
  const suffix = currency === 'DIRHAM' ? ' DRH' : '';

  if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(1)}M${suffix}`;
  if (abs >= 1_000) return `${sign}${prefix}${(abs / 1_000).toFixed(1)}k${suffix}`;
  return `${sign}${prefix}${abs >= 10 ? Math.round(abs) : abs.toFixed(1)}${suffix}`;
}

export function FinanceCashflowChart({
  transactions,
  currency,
  language,
  selectedMonthKey,
  onSelectMonth,
}: FinanceCashflowChartProps) {
  const copy = CHART_COPY[language];
  const [monthRange, setMonthRange] = useState<6 | 12>(6);
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [visibleSeries, setVisibleSeries] = useState({
    infaq: true,
    omset: true,
    expense: true,
  });

  const locale = language === 'ar' ? 'ar-SA' : language === 'en' ? 'en-US' : 'id-ID';
  const rate = CURRENCY_RATES_PER_IDR[currency];

  const monthlyData = useMemo<MonthlyBucket[]>(() => {
    const shortFmt = new Intl.DateTimeFormat(locale, { month: 'short', year: '2-digit' });
    const fullFmt = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });

    // Determine anchor end month (latest transaction date or current date)
    let anchor = new Date();
    for (const tx of transactions) {
      const d = resolveTransactionDate(tx.createdAt);
      if (d.getTime() > anchor.getTime()) {
        anchor = d;
      }
    }

    const bucketMap = new Map<string, MonthlyBucket>();
    for (let i = monthRange - 1; i >= 0; i -= 1) {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
      const key = toMonthKey(d);
      bucketMap.set(key, {
        monthKey: key,
        label: shortFmt.format(d),
        fullLabel: fullFmt.format(d),
        infaqIdr: 0,
        infaqOnlyIdr: 0,
        zakatWakafIdr: 0,
        omsetIdr: 0,
        saleOnlyIdr: 0,
        pembiayaanIdr: 0,
        expenseIdr: 0,
        netIdr: 0,
        txCount: 0,
        infaq: 0,
        omset: 0,
        expense: 0,
        net: 0,
      });
    }

    for (const tx of transactions) {
      const d = resolveTransactionDate(tx.createdAt);
      const key = toMonthKey(d);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;

      bucket.txCount += 1;
      if (tx.type === 'donation') {
        bucket.infaqIdr += tx.amountIdr;
        bucket.infaqOnlyIdr += tx.amountIdr;
      } else if (tx.type === 'zakat' || tx.type === 'wakaf') {
        bucket.infaqIdr += tx.amountIdr;
        bucket.zakatWakafIdr += tx.amountIdr;
      } else if (tx.type === 'sale') {
        bucket.omsetIdr += tx.amountIdr;
        bucket.saleOnlyIdr += tx.amountIdr;
      } else if (tx.type === 'pembiayaan') {
        bucket.omsetIdr += tx.amountIdr;
        bucket.pembiayaanIdr += tx.amountIdr;
      } else if (tx.type === 'expense') {
        bucket.expenseIdr += tx.amountIdr;
      }
    }

    return Array.from(bucketMap.values()).map((b) => {
      const netIdr = b.infaqIdr + b.omsetIdr - b.expenseIdr;
      return {
        ...b,
        netIdr,
        infaq: Number((b.infaqIdr * rate).toFixed(2)),
        omset: Number((b.omsetIdr * rate).toFixed(2)),
        expense: Number((b.expenseIdr * rate).toFixed(2)),
        net: Number((netIdr * rate).toFixed(2)),
      };
    });
  }, [transactions, monthRange, locale, rate]);

  const periodTotals = useMemo(() => {
    return monthlyData.reduce(
      (acc, b) => ({
        infaqIdr: acc.infaqIdr + b.infaqIdr,
        omsetIdr: acc.omsetIdr + b.omsetIdr,
        expenseIdr: acc.expenseIdr + b.expenseIdr,
        netIdr: acc.netIdr + b.netIdr,
      }),
      { infaqIdr: 0, omsetIdr: 0, expenseIdr: 0, netIdr: 0 },
    );
  }, [monthlyData]);

  const activeBucket = useMemo(
    () => monthlyData.find((b) => b.monthKey === selectedMonthKey) ?? null,
    [monthlyData, selectedMonthKey],
  );

  function toggleSeries(key: 'infaq' | 'omset' | 'expense') {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.infaq && !next.omset && !next.expense) {
        return prev;
      }
      return next;
    });
  }

  function handleChartPointClick(state: unknown) {
    if (!state || typeof state !== 'object') return;
    const payload = (
      state as { activePayload?: Array<{ payload?: MonthlyBucket }> }
    ).activePayload?.[0]?.payload;
    if (!payload) return;
    onSelectMonth(selectedMonthKey === payload.monthKey ? null : payload.monthKey);
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {copy.title}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Month Window Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {([6, 12] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setMonthRange(r)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  monthRange === r
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                {r === 6 ? copy.months6 : copy.months12}
              </button>
            ))}
          </div>

          {/* Chart Mode Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setChartType('bar')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                chartType === 'bar'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              {copy.barMode}
            </button>
            <button
              type="button"
              onClick={() => setChartType('area')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                chartType === 'area'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              {copy.areaMode}
            </button>
          </div>
        </div>
      </div>

      {/* Period KPI Strip with Hairline Dividers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.totalInfaq}</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
            {formatCurrency(periodTotals.infaqIdr, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.totalOmset}</p>
          <p className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
            {formatCurrency(periodTotals.omsetIdr, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.totalExpense}</p>
          <p className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
            {formatCurrency(periodTotals.expenseIdr, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.netCashflow}</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {formatCurrency(periodTotals.netIdr, currency)}
          </p>
        </div>
      </div>

      {/* Interactive Series Filter Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleSeries('infaq')}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              visibleSeries.infaq
                ? 'border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 dark:bg-emerald-500" />
            {copy.infaqSeries}
          </button>

          <button
            type="button"
            onClick={() => toggleSeries('omset')}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              visibleSeries.omset
                ? 'border-amber-600/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 dark:bg-amber-400" />
            {copy.omsetSeries}
          </button>

          <button
            type="button"
            onClick={() => toggleSeries('expense')}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              visibleSeries.expense
                ? 'border-rose-600/40 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 dark:bg-rose-400" />
            {copy.expenseSeries}
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">{copy.clickHint}</p>
      </div>

      {/* Recharts Canvas */}
      {transactions.length === 0 ? (
        <div className="h-[280px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 px-4 text-center">
          {copy.emptyMsg}
        </div>
      ) : (
        <div className="h-[320px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'bar' ? (
              <BarChart
                data={monthlyData}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                onClick={handleChartPointClick}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  axisLine={{ stroke: '#cbd5e1', strokeOpacity: 0.4 }}
                  tickLine={false}
                />
                <YAxis
                  width={68}
                  tickFormatter={(v) => formatAxisTick(Number(v), currency)}
                  tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, monospace' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const datum = payload[0]?.payload as MonthlyBucket | undefined;
                    if (!datum) return null;
                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 shadow-lg text-xs space-y-2 min-w-[230px]">
                        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {datum.fullLabel}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {datum.txCount} {copy.txUnit}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {visibleSeries.infaq && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-emerald-700 dark:text-emerald-400">{copy.infaqSeries}</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatCurrency(datum.infaqIdr, currency)}
                              </span>
                            </div>
                          )}
                          {visibleSeries.omset && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-amber-600 dark:text-amber-400">{copy.omsetSeries}</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatCurrency(datum.omsetIdr, currency)}
                              </span>
                            </div>
                          )}
                          {visibleSeries.expense && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-rose-600 dark:text-rose-400">{copy.expenseSeries}</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatCurrency(datum.expenseIdr, currency)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                            <span className="font-medium text-slate-600 dark:text-slate-300">{copy.netSeries}</span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              {formatCurrency(datum.netIdr, currency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                {visibleSeries.infaq && (
                  <Bar
                    dataKey="infaq"
                    name={copy.infaqSeries}
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                    className="cursor-pointer"
                  />
                )}
                {visibleSeries.omset && (
                  <Bar
                    dataKey="omset"
                    name={copy.omsetSeries}
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                    className="cursor-pointer"
                  />
                )}
                {visibleSeries.expense && (
                  <Bar
                    dataKey="expense"
                    name={copy.expenseSeries}
                    fill="#e11d48"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                    className="cursor-pointer"
                  />
                )}
              </BarChart>
            ) : (
              <ComposedChart
                data={monthlyData}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                onClick={handleChartPointClick}
              >
                <defs>
                  <linearGradient id="infaqAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="omsetAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d97706" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  axisLine={{ stroke: '#cbd5e1', strokeOpacity: 0.4 }}
                  tickLine={false}
                />
                <YAxis
                  width={68}
                  tickFormatter={(v) => formatAxisTick(Number(v), currency)}
                  tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, monospace' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const datum = payload[0]?.payload as MonthlyBucket | undefined;
                    if (!datum) return null;
                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 shadow-lg text-xs space-y-2 min-w-[230px]">
                        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {datum.fullLabel}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {datum.txCount} {copy.txUnit}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {visibleSeries.infaq && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-emerald-700 dark:text-emerald-400">{copy.infaqSeries}</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatCurrency(datum.infaqIdr, currency)}
                              </span>
                            </div>
                          )}
                          {visibleSeries.omset && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-amber-600 dark:text-amber-400">{copy.omsetSeries}</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatCurrency(datum.omsetIdr, currency)}
                              </span>
                            </div>
                          )}
                          {visibleSeries.expense && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-rose-600 dark:text-rose-400">{copy.expenseSeries}</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatCurrency(datum.expenseIdr, currency)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                            <span className="font-medium text-slate-600 dark:text-slate-300">{copy.netSeries}</span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              {formatCurrency(datum.netIdr, currency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                {visibleSeries.infaq && (
                  <Area
                    type="monotone"
                    dataKey="infaq"
                    name={copy.infaqSeries}
                    stroke="#059669"
                    strokeWidth={2}
                    fill="url(#infaqAreaGrad)"
                    activeDot={{ r: 5 }}
                  />
                )}
                {visibleSeries.omset && (
                  <Area
                    type="monotone"
                    dataKey="omset"
                    name={copy.omsetSeries}
                    stroke="#d97706"
                    strokeWidth={2}
                    fill="url(#omsetAreaGrad)"
                    activeDot={{ r: 5 }}
                  />
                )}
                {visibleSeries.expense && (
                  <Line
                    type="monotone"
                    dataKey="expense"
                    name={copy.expenseSeries}
                    stroke="#e11d48"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="net"
                  name={copy.netSeries}
                  stroke="#0ea5e9"
                  strokeDasharray="4 4"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      {/* Interactive Selected Month Breakdown Bar */}
      {activeBucket && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {copy.selectedMonth}: {activeBucket.fullLabel}
              </span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {activeBucket.txCount} {copy.txUnit}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onSelectMonth(null)}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              {copy.clearMonth}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{copy.infaqBreakdown}</p>
              <p className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatCurrency(activeBucket.infaqOnlyIdr, currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{copy.zakatWakafBreakdown}</p>
              <p className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatCurrency(activeBucket.zakatWakafIdr, currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{copy.saleBreakdown}</p>
              <p className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                {formatCurrency(activeBucket.saleOnlyIdr, currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{copy.amanahBreakdown}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {formatCurrency(activeBucket.pembiayaanIdr, currency)}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
