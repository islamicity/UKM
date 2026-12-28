import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type {
  CurrencyCode,
  LedgerTransaction,
  RecurringInfaqPlan,
} from '../types/islamicity';
import { CURRENCY_RATES_PER_IDR, formatCurrency } from './currency';

export interface ShariaPdfOptions {
  periodLabel?: string;
  filterLabel?: string;
  exporterName?: string;
  recurringPlans?: RecurringInfaqPlan[];
}

interface ChannelSummary {
  channel: string;
  count: number;
  verifiedCount: number;
  totalIdr: number;
}

interface AkadSummary {
  akad: string;
  count: number;
  totalIdr: number;
}

interface FinancialSummary {
  totalZiswafIdr: number;
  totalNiagaIdr: number;
  totalExpenseIdr: number;
  totalBarterNonCashIdr: number;
  barterCount: number;
  netBalanceIdr: number;
  verifiedCount: number;
  pendingCount: number;
  totalGrossIdr: number;
  byAkad: Record<string, number>;
  akadDetails: AkadSummary[];
  byChannel: ChannelSummary[];
  bySdg: Record<string, number>;
}

function formatTxDate(value: unknown): string {
  if (!value) return '-';
  if (typeof value === 'object' && value !== null) {
    const maybeTs = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
    if (typeof maybeTs.seconds === 'number') {
      const d = new Date(maybeTs.seconds * 1000);
      if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return '-';
}

function isBarterOrNonCash(tx: LedgerTransaction): boolean {
  const hay = `${tx.paymentMethod} ${tx.title}`.toLowerCase();
  return /barter|islamicitypay|dirham|voucher|vh /.test(hay);
}

function summarizeLedger(transactions: LedgerTransaction[]): FinancialSummary {
  let totalZiswafIdr = 0;
  let totalNiagaIdr = 0;
  let totalExpenseIdr = 0;
  let totalBarterNonCashIdr = 0;
  let barterCount = 0;
  let verifiedCount = 0;
  let totalGrossIdr = 0;

  const byAkad: Record<string, number> = {};
  const akadCountMap: Record<string, number> = {};
  const channelMap = new Map<string, ChannelSummary>();
  const bySdg: Record<string, number> = { SDG1: 0, SDG8: 0, SDG10: 0, SDG12: 0 };

  for (const tx of transactions) {
    totalGrossIdr += tx.amountIdr;
    if (tx.status === 'verified') verifiedCount += 1;

    if (tx.type === 'expense') {
      totalExpenseIdr += tx.amountIdr;
    } else if (tx.type === 'donation' || tx.type === 'zakat' || tx.type === 'wakaf') {
      totalZiswafIdr += tx.amountIdr;
    } else {
      totalNiagaIdr += tx.amountIdr;
    }

    if (isBarterOrNonCash(tx)) {
      totalBarterNonCashIdr += tx.amountIdr;
      barterCount += 1;
    }

    byAkad[tx.akad] = (byAkad[tx.akad] || 0) + tx.amountIdr;
    akadCountMap[tx.akad] = (akadCountMap[tx.akad] || 0) + 1;

    const chKey = tx.paymentMethod.trim() || 'Lainnya';
    const existingCh = channelMap.get(chKey) ?? {
      channel: chKey,
      count: 0,
      verifiedCount: 0,
      totalIdr: 0,
    };
    existingCh.count += 1;
    if (tx.status === 'verified') existingCh.verifiedCount += 1;
    existingCh.totalIdr += tx.amountIdr;
    channelMap.set(chKey, existingCh);

    if (tx.sdgGoal in bySdg) {
      bySdg[tx.sdgGoal] += tx.amountIdr;
    }
  }

  const akadDetails: AkadSummary[] = Object.entries(byAkad)
    .map(([akad, totalIdr]) => ({
      akad,
      count: akadCountMap[akad] || 0,
      totalIdr,
    }))
    .sort((a, b) => b.totalIdr - a.totalIdr);

  const byChannel = Array.from(channelMap.values()).sort((a, b) => b.totalIdr - a.totalIdr);

  return {
    totalZiswafIdr,
    totalNiagaIdr,
    totalExpenseIdr,
    totalBarterNonCashIdr,
    barterCount,
    netBalanceIdr: totalZiswafIdr + totalNiagaIdr - totalExpenseIdr,
    verifiedCount,
    pendingCount: transactions.length - verifiedCount,
    totalGrossIdr,
    byAkad,
    akadDetails,
    byChannel,
    bySdg,
  };
}

function getLastAutoTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? fallback;
}

function drawSignOffBlock(doc: jsPDF, startY: number, exporterName?: string): void {
  const safeY = startY > 168 ? (doc.addPage(), 24) : startY + 10;
  const leftX = 32;
  const rightX = 205;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Disiapkan & Diverifikasi Oleh,', leftX, safeY);
  doc.text('Mengetahui & Menyetujui,', rightX, safeY);

  doc.setDrawColor(148, 163, 184);
  doc.line(leftX, safeY + 18, leftX + 62, safeY + 18);
  doc.line(rightX, safeY + 18, rightX + 62, safeY + 18);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(exporterName?.trim() || 'Bendahara Baitul Maal', leftX, safeY + 23);
  doc.text('Ketua Takmir / Dewan Syariah', rightX, safeY + 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('UKM Islamicity 4B · Keuangan Syariah', leftX, safeY + 27);
  doc.text('Pengawas Amanah & Transparansi', rightX, safeY + 27);
}

function applyPageFooters(doc: jsPDF, footerPrefix: string): void {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`${footerPrefix} · Halaman ${i} dari ${pageCount}`, 14, 203);
  }
}

export function exportShariaReportPdf(
  transactions: LedgerTransaction[],
  currency: CurrencyCode,
  options?: ShariaPdfOptions,
): void {
  const today = new Date().toISOString().slice(0, 10);
  const summary = summarizeLedger(transactions);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const periodLabel = options?.periodLabel || 'Seluruh Periode Tercatat';
  const filterLabel = options?.filterLabel || 'Semua Transaksi';

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.setFont('helvetica', 'bold');
  doc.text('UKM ISLAMICITY 4B — LAPORAN KEUANGAN SYARIAH & REKAP MUAMALAH', 14, 11.5);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Tanggal Cetak: ${today}  |  Periode: ${periodLabel}  |  Filter: ${filterLabel}  |  Mata Uang: ${currency}  |  Total: ${transactions.length} Transaksi`,
    14,
    19.5,
  );

  // Table 1: Executive Financial Summary
  autoTable(doc, {
    startY: 32,
    head: [['Pos Keuangan Syariah & Muamalah', 'Nilai (IDR)', `Nilai (${currency})`, 'Keterangan Audit']],
    body: [
      [
        'Penghimpunan Dana ZISWAF (Zakat, Infaq, Wakaf)',
        `Rp ${summary.totalZiswafIdr.toLocaleString('id-ID')}`,
        formatCurrency(summary.totalZiswafIdr, currency),
        'Dana Sosial Umat (0% Potongan Admin)',
      ],
      [
        'Omzet Niaga UMKM & Pembiayaan Amanah',
        `Rp ${summary.totalNiagaIdr.toLocaleString('id-ID')}`,
        formatCurrency(summary.totalNiagaIdr, currency),
        'Akad Murabahah, Mudharabah & Rahn Amanah',
      ],
      [
        'Volume Muamalah Non-Tunai / Barter / Dirham',
        `Rp ${summary.totalBarterNonCashIdr.toLocaleString('id-ID')}`,
        formatCurrency(summary.totalBarterNonCashIdr, currency),
        `${summary.barterCount} transaksi non-tunai (IslamicityPay / Dirham / VH)`,
      ],
      [
        'Pengeluaran Operasional Masjid & UKM',
        `Rp ${summary.totalExpenseIdr.toLocaleString('id-ID')}`,
        formatCurrency(summary.totalExpenseIdr, currency),
        'Beban Operasional Tercatat',
      ],
      [
        'Saldo Bersih Ekosistem',
        `Rp ${summary.netBalanceIdr.toLocaleString('id-ID')}`,
        formatCurrency(summary.netBalanceIdr, currency),
        `${summary.verifiedCount} Terverifikasi · ${summary.pendingCount} Menunggu SHA-256`,
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 2.7 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  // Table 2: Akad Muamalah & Payment Channel Breakdown
  const afterSummaryY = getLastAutoTableY(doc, 82);
  const akadEntries = summary.akadDetails.map((item) => {
    const share =
      summary.totalGrossIdr > 0
        ? `${((item.totalIdr / summary.totalGrossIdr) * 100).toFixed(1)}%`
        : '0.0%';
    return [
      `Akad ${item.akad.replace('_', ' ').toUpperCase()}`,
      `${item.count} transaksi`,
      share,
      `Rp ${item.totalIdr.toLocaleString('id-ID')}`,
      formatCurrency(item.totalIdr, currency),
    ];
  });

  const sdgEntries = Object.entries(summary.bySdg).map(([sdg, amount]) => {
    const share =
      summary.totalGrossIdr > 0
        ? `${((amount / summary.totalGrossIdr) * 100).toFixed(1)}%`
        : '0.0%';
    return [
      `Sasaran ${sdg}`,
      '-',
      share,
      `Rp ${amount.toLocaleString('id-ID')}`,
      formatCurrency(amount, currency),
    ];
  });

  autoTable(doc, {
    startY: afterSummaryY + 6,
    head: [['Rekapitulasi Akad Syariah & Sasaran SDGs', 'Frekuensi', 'Porsi', 'Total (IDR)', `Total (${currency})`]],
    body: [...akadEntries, ...sdgEntries],
    styles: { fontSize: 8, cellPadding: 2.4 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  // Table 3: Channel Breakdown (including IslamicityPay Barter)
  const afterAkadY = getLastAutoTableY(doc, 130);
  if (summary.byChannel.length > 0) {
    autoTable(doc, {
      startY: afterAkadY + 6,
      head: [['Kanal Pembayaran / Muamalah', 'Jumlah Transaksi', 'Terverifikasi', 'Total (IDR)', `Total (${currency})`]],
      body: summary.byChannel.map((ch) => [
        ch.channel,
        `${ch.count} transaksi`,
        `${ch.verifiedCount}/${ch.count}`,
        `Rp ${ch.totalIdr.toLocaleString('id-ID')}`,
        formatCurrency(ch.totalIdr, currency),
      ]),
      styles: { fontSize: 8, cellPadding: 2.4 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: 'center' },
        2: { halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });
  }

  // Optional Table 4: Active Recurring Infaq Plans
  let currentY = getLastAutoTableY(doc, afterAkadY);
  const activePlans = (options?.recurringPlans ?? []).filter((p) => p.status === 'active');
  if (activePlans.length > 0) {
    autoTable(doc, {
      startY: currentY + 6,
      head: [['Komitmen Autodebit Infaq Bulanan (Aktif)', 'Donatur', 'Tanggal Debit', 'Kanal', 'Nominal / Bulan (IDR)', 'Jadwal Berikutnya']],
      body: activePlans.map((p) => [
        p.programTitle,
        p.donorName,
        `Tgl ${p.debitDay}`,
        p.paymentChannel,
        `Rp ${p.amountIdr.toLocaleString('id-ID')}`,
        p.nextBillingDate || '-',
      ]),
      styles: { fontSize: 7.8, cellPadding: 2.3 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: 'center' },
        4: { halign: 'right' },
        5: { halign: 'center' },
      },
      margin: { left: 14, right: 14 },
    });
    currentY = getLastAutoTableY(doc, currentY + 28);
  }

  // Full Blockchain Ledger Table
  autoTable(doc, {
    startY: currentY + 6,
    head: [['Tanggal', 'Tipe', 'Akad', 'Keterangan Transaksi', 'Kanal', 'SDG', 'Nominal (IDR)', 'Status', 'Block Hash SHA-256']],
    body:
      transactions.length === 0
        ? [['-', '-', '-', 'Belum ada transaksi muamalah tercatat pada filter ini.', '-', '-', '-', '-', '-']]
        : transactions.map((tx) => [
            formatTxDate(tx.createdAt),
            tx.type.toUpperCase(),
            tx.akad.replace('_', ' '),
            tx.title,
            tx.paymentMethod,
            tx.sdgGoal,
            `${tx.type === 'expense' ? '-' : ''}Rp ${tx.amountIdr.toLocaleString('id-ID')}`,
            tx.status === 'verified' ? 'Terverifikasi' : 'Menunggu',
            `${tx.blockHash.slice(0, 16)}...`,
          ]),
    styles: { fontSize: 7.3, cellPadding: 2.1, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 20 },
      3: { cellWidth: 64 },
      6: { halign: 'right' },
      8: { font: 'courier', cellWidth: 34 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  drawSignOffBlock(doc, getLastAutoTableY(doc, 160), options?.exporterName);
  applyPageFooters(doc, 'UKM Islamicity 4B Superapp · Laporan Keuangan Syariah & Audit SHA-256');
  doc.save(`ukm-islamicity-4b-laporan-keuangan-${today}.pdf`);
}

export function exportMuamalahRecapPdf(
  transactions: LedgerTransaction[],
  currency: CurrencyCode,
  options?: ShariaPdfOptions,
): void {
  const today = new Date().toISOString().slice(0, 10);
  const summary = summarizeLedger(transactions);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const periodLabel = options?.periodLabel || 'Seluruh Periode Tercatat';
  const filterLabel = options?.filterLabel || 'Semua Transaksi Muamalah';

  // Header Banner
  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.setFont('helvetica', 'bold');
  doc.text('UKM ISLAMICITY 4B — REKAPITULASI TRANSAKSI MUAMALAH & NON-TUNAI', 14, 11.5);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(209, 250, 229);
  doc.text(
    `Tanggal Cetak: ${today}  |  Periode: ${periodLabel}  |  Filter: ${filterLabel}  |  Total: ${transactions.length} Transaksi (${summary.verifiedCount} Terverifikasi)  |  Mata Uang: ${currency}`,
    14,
    19.5,
  );

  // Table 1: Quick KPI Snapshot
  autoTable(doc, {
    startY: 32,
    head: [['Indikator Rekapitulasi Muamalah', 'Jumlah / Nilai']],
    body: [
      ['Total Nilai Bruto Transaksi Muamalah', `Rp ${summary.totalGrossIdr.toLocaleString('id-ID')}  (${formatCurrency(summary.totalGrossIdr, currency)})`],
      ['Transaksi Niaga UMKM & Pembiayaan Amanah', `Rp ${summary.totalNiagaIdr.toLocaleString('id-ID')}  (${formatCurrency(summary.totalNiagaIdr, currency)})`],
      ['Transaksi Sosial ZISWAF (Infaq, Zakat, Wakaf)', `Rp ${summary.totalZiswafIdr.toLocaleString('id-ID')}  (${formatCurrency(summary.totalZiswafIdr, currency)})`],
      ['Transaksi Barter / Non-Tunai (IslamicityPay, Dirham, VH)', `${summary.barterCount} transaksi · Rp ${summary.totalBarterNonCashIdr.toLocaleString('id-ID')}`],
      ['Saldo Bersih Sesudah Pengeluaran Operasional', `Rp ${summary.netBalanceIdr.toLocaleString('id-ID')}  (${formatCurrency(summary.netBalanceIdr, currency)})`],
    ],
    styles: { fontSize: 8.5, cellPadding: 2.7 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  // Table 2: Grouping by Akad & Payment Method
  const afterKpiY = getLastAutoTableY(doc, 76);
  autoTable(doc, {
    startY: afterKpiY + 6,
    head: [['Akad Syariah', 'Jumlah Transaksi', 'Porsi Nilai', 'Total (IDR)', `Konversi (${currency})`]],
    body:
      summary.akadDetails.length === 0
        ? [['-', '0', '0%', 'Rp 0', formatCurrency(0, currency)]]
        : summary.akadDetails.map((a) => {
            const share =
              summary.totalGrossIdr > 0
                ? `${((a.totalIdr / summary.totalGrossIdr) * 100).toFixed(1)}%`
                : '0.0%';
            return [
              a.akad.replace('_', ' ').toUpperCase(),
              `${a.count} transaksi`,
              share,
              `Rp ${a.totalIdr.toLocaleString('id-ID')}`,
              formatCurrency(a.totalIdr, currency),
            ];
          }),
    styles: { fontSize: 8, cellPadding: 2.4 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  // Table 3: Grouping by Channel
  const afterAkadY = getLastAutoTableY(doc, 114);
  if (summary.byChannel.length > 0) {
    autoTable(doc, {
      startY: afterAkadY + 6,
      head: [['Kanal Pembayaran / Settlement', 'Jumlah Transaksi', 'Terverifikasi', 'Total (IDR)', `Konversi (${currency})`]],
      body: summary.byChannel.map((ch) => [
        ch.channel,
        `${ch.count} transaksi`,
        `${ch.verifiedCount}/${ch.count}`,
        `Rp ${ch.totalIdr.toLocaleString('id-ID')}`,
        formatCurrency(ch.totalIdr, currency),
      ]),
      styles: { fontSize: 8, cellPadding: 2.4 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: 'center' },
        2: { halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });
  }

  // Table 4: Chronological Muamalah Ledger Detail
  const afterChannelY = getLastAutoTableY(doc, afterAkadY + 24);
  autoTable(doc, {
    startY: afterChannelY + 6,
    head: [['No', 'Tanggal', 'Akad & Tipe', 'Keterangan Transaksi Muamalah', 'Kanal', 'Nominal (IDR)', 'Status', 'Bukti Hash SHA-256']],
    body:
      transactions.length === 0
        ? [['-', '-', '-', 'Belum ada transaksi muamalah yang sesuai filter saat ini.', '-', '-', '-', '-']]
        : transactions.map((tx, idx) => [
            String(idx + 1),
            formatTxDate(tx.createdAt),
            `${tx.akad.replace('_', ' ')} (${tx.type})`,
            tx.title,
            tx.paymentMethod,
            `${tx.type === 'expense' ? '-' : ''}Rp ${tx.amountIdr.toLocaleString('id-ID')}`,
            tx.status === 'verified' ? 'Terverifikasi' : 'Menunggu',
            `${tx.blockHash.slice(0, 18)}...`,
          ]),
    styles: { fontSize: 7.4, cellPadding: 2.2, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 20 },
      3: { cellWidth: 72 },
      5: { halign: 'right' },
      7: { font: 'courier', cellWidth: 38 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  drawSignOffBlock(doc, getLastAutoTableY(doc, 160), options?.exporterName);
  applyPageFooters(doc, 'UKM Islamicity 4B Superapp · Rekap Transaksi Muamalah & Non-Tunai SHA-256');
  doc.save(`ukm-islamicity-4b-rekap-muamalah-${today}.pdf`);
}

export async function exportShariaReportExcel(
  transactions: LedgerTransaction[],
  currency: CurrencyCode,
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const summary = summarizeLedger(transactions);
  const rate = CURRENCY_RATES_PER_IDR[currency];

  const summaryRows: Row[] = [
    [
      { value: 'ISLAMICITY 4B — LAPORAN KEUANGAN SYARIAH', fontWeight: 'bold' },
      { value: `Tanggal: ${today}`, fontWeight: 'bold' },
      { value: `Mata Uang: ${currency}`, fontWeight: 'bold' },
    ],
    [null, null, null],
    [
      { value: 'Pos Keuangan Syariah', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Total (IDR)', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: `Nilai (${currency})`, fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
    ],
    [
      { value: 'Penghimpunan Dana ZISWAF (Zakat, Infaq, Wakaf)', type: String },
      { value: summary.totalZiswafIdr, type: Number, format: '#,##0' },
      { value: Number((summary.totalZiswafIdr * rate).toFixed(2)), type: Number, format: '#,##0.00' },
    ],
    [
      { value: 'Omzet Niaga UMKM & Pembiayaan Amanah', type: String },
      { value: summary.totalNiagaIdr, type: Number, format: '#,##0' },
      { value: Number((summary.totalNiagaIdr * rate).toFixed(2)), type: Number, format: '#,##0.00' },
    ],
    [
      { value: 'Pengeluaran Operasional', type: String },
      { value: summary.totalExpenseIdr, type: Number, format: '#,##0' },
      { value: Number((summary.totalExpenseIdr * rate).toFixed(2)), type: Number, format: '#,##0.00' },
    ],
    [
      { value: 'Saldo Bersih Ekosistem', type: String, fontWeight: 'bold' },
      { value: summary.netBalanceIdr, type: Number, format: '#,##0', fontWeight: 'bold' },
      { value: Number((summary.netBalanceIdr * rate).toFixed(2)), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    ],
    [null, null, null],
    [
      { value: 'Alokasi Akad & SDGs', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Total (IDR)', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: `Nilai (${currency})`, fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
    ],
    ...Object.entries(summary.byAkad).map(([akad, amt]): Row => [
      { value: `Akad ${akad.replace('_', ' ').toUpperCase()}`, type: String },
      { value: amt, type: Number, format: '#,##0' },
      { value: Number((amt * rate).toFixed(2)), type: Number, format: '#,##0.00' },
    ]),
    ...Object.entries(summary.bySdg).map(([sdg, amt]): Row => [
      { value: `Kontribusi ${sdg}`, type: String },
      { value: amt, type: Number, format: '#,##0' },
      { value: Number((amt * rate).toFixed(2)), type: Number, format: '#,##0.00' },
    ]),
  ];

  const ledgerRows: Row[] = [
    [
      { value: 'ID Transaksi', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Tipe', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Akad Syariah', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Keterangan Transaksi', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Nominal (IDR)', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: `Konversi (${currency})`, fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Kanal Pembayaran', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'SDG', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Status', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Block Hash SHA-256', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
    ],
    ...transactions.map((tx): Row => [
      { value: tx.id, type: String },
      { value: tx.type.toUpperCase(), type: String },
      { value: tx.akad.replace('_', ' '), type: String },
      { value: tx.title, type: String },
      { value: tx.type === 'expense' ? -tx.amountIdr : tx.amountIdr, type: Number, format: '#,##0' },
      { value: Number(((tx.type === 'expense' ? -tx.amountIdr : tx.amountIdr) * rate).toFixed(2)), type: Number, format: '#,##0.00' },
      { value: tx.paymentMethod, type: String },
      { value: tx.sdgGoal, type: String },
      { value: tx.status === 'verified' ? 'Terverifikasi' : 'Menunggu', type: String },
      { value: tx.blockHash, type: String },
    ]),
  ];

  await writeXlsxFile(
    [
      {
        sheet: 'Ringkasan Syariah',
        data: summaryRows,
        columns: [{ width: 44 }, { width: 20 }, { width: 20 }],
      },
      {
        sheet: 'Buku Besar Blockchain',
        data: ledgerRows,
        columns: [
          { width: 22 },
          { width: 14 },
          { width: 16 },
          { width: 42 },
          { width: 18 },
          { width: 18 },
          { width: 24 },
          { width: 10 },
          { width: 14 },
          { width: 68 },
        ],
      },
    ],
    { fontFamily: 'Calibri', fontSize: 11 },
  ).toFile(`islamicity-4b-laporan-keuangan-${today}.xlsx`);
}
