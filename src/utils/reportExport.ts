import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type { CurrencyCode, LedgerTransaction } from '../types/islamicity';
import { CURRENCY_RATES_PER_IDR, formatCurrency } from './currency';

interface FinancialSummary {
  totalZiswafIdr: number;
  totalNiagaIdr: number;
  totalExpenseIdr: number;
  netBalanceIdr: number;
  verifiedCount: number;
  byAkad: Record<string, number>;
  bySdg: Record<string, number>;
}

function summarizeLedger(transactions: LedgerTransaction[]): FinancialSummary {
  let totalZiswafIdr = 0;
  let totalNiagaIdr = 0;
  let totalExpenseIdr = 0;
  let verifiedCount = 0;
  const byAkad: Record<string, number> = {};
  const bySdg: Record<string, number> = { SDG1: 0, SDG8: 0, SDG10: 0, SDG12: 0 };

  for (const tx of transactions) {
    if (tx.status === 'verified') verifiedCount += 1;
    if (tx.type === 'expense') {
      totalExpenseIdr += tx.amountIdr;
    } else if (tx.type === 'donation' || tx.type === 'zakat' || tx.type === 'wakaf') {
      totalZiswafIdr += tx.amountIdr;
    } else {
      totalNiagaIdr += tx.amountIdr;
    }

    byAkad[tx.akad] = (byAkad[tx.akad] || 0) + tx.amountIdr;
    if (tx.sdgGoal in bySdg) {
      bySdg[tx.sdgGoal] += tx.amountIdr;
    }
  }

  return {
    totalZiswafIdr,
    totalNiagaIdr,
    totalExpenseIdr,
    netBalanceIdr: totalZiswafIdr + totalNiagaIdr - totalExpenseIdr,
    verifiedCount,
    byAkad,
    bySdg,
  };
}

export function exportShariaReportPdf(
  transactions: LedgerTransaction[],
  currency: CurrencyCode,
): void {
  const today = new Date().toISOString().slice(0, 10);
  const summary = summarizeLedger(transactions);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // Clean Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('UKM ISLAMICITY 4B — LAPORAN KEUANGAN SYARIAH & AUDIT BLOCKCHAIN', 14, 12);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Berdakwah · Bersyariah · Berjamaah · Bermuamalah  |  Tanggal: ${today}  |  Mata Uang Tampilan: ${currency}  |  Total Entri: ${transactions.length}`,
    14,
    20,
  );

  // Executive Summary Table
  autoTable(doc, {
    startY: 32,
    head: [['Ringkasan Posisi Keuangan Syariah', 'Nilai (IDR)', `Nilai (${currency})`, 'Keterangan Audit']],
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
        'Pengeluaran Operasional Masjid & UKM',
        `Rp ${summary.totalExpenseIdr.toLocaleString('id-ID')}`,
        formatCurrency(summary.totalExpenseIdr, currency),
        'Beban Terverifikasi',
      ],
      [
        'Saldo Bersih Ekosistem',
        `Rp ${summary.netBalanceIdr.toLocaleString('id-ID')}`,
        formatCurrency(summary.netBalanceIdr, currency),
        `${summary.verifiedCount}/${transactions.length} Blok Terverifikasi SHA-256`,
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 78;

  // Akad & SDGs Breakdown Table
  const akadEntries = Object.entries(summary.byAkad).map(([akad, amount]) => [
    `Akad ${akad.replace('_', ' ').toUpperCase()}`,
    `Rp ${amount.toLocaleString('id-ID')}`,
    formatCurrency(amount, currency),
  ]);

  const sdgEntries = Object.entries(summary.bySdg).map(([sdg, amount]) => [
    `Dampak ${sdg}`,
    `Rp ${amount.toLocaleString('id-ID')}`,
    formatCurrency(amount, currency),
  ]);

  autoTable(doc, {
    startY: afterSummaryY + 6,
    head: [['Alokasi Akad Syariah & Sasaran SDGs', 'Total (IDR)', `Total (${currency})`]],
    body: [...akadEntries, ...sdgEntries],
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  const afterBreakdownY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 125;

  // Full Blockchain Ledger Table
  autoTable(doc, {
    startY: afterBreakdownY + 6,
    head: [['ID', 'Tipe', 'Akad', 'Keterangan Transaksi', 'Kanal', 'SDG', 'Nominal (IDR)', 'Status', 'Block Hash SHA-256']],
    body: transactions.map((tx) => [
      tx.id.slice(0, 12),
      tx.type.toUpperCase(),
      tx.akad.replace('_', ' '),
      tx.title,
      tx.paymentMethod,
      tx.sdgGoal,
      `${tx.type === 'expense' ? '-' : ''}Rp ${tx.amountIdr.toLocaleString('id-ID')}`,
      tx.status === 'verified' ? 'Terverifikasi' : 'Menunggu',
      `${tx.blockHash.slice(0, 18)}...`,
    ]),
    styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      3: { cellWidth: 62 },
      6: { halign: 'right' },
      8: { font: 'courier', cellWidth: 36 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `UKM Islamicity 4B Superapp · Audit Keuangan Syariah Transparan · Halaman ${i} dari ${pageCount}`,
      14,
      203,
    );
  }

  doc.save(`ukm-islamicity-4b-laporan-keuangan-${today}.pdf`);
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
