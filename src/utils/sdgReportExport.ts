import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type {
  CommunityEvent,
  CurrencyCode,
  JamaahMember,
  LedgerTransaction,
  ProductItem,
} from '../types/islamicity';
import { downloadCsvFile } from './csvExport';
import { CURRENCY_RATES_PER_IDR, formatCurrency } from './currency';

export interface SdgPillarExportRow {
  sdgCode: string;
  pillar4B: string;
  programTitle: string;
  primaryMetricIdr: number | null;
  primaryMetricDisplay: string;
  verificationSummary: string;
  secondaryMetrics: string;
}

export interface SdgReportBundle {
  today: string;
  pillars: SdgPillarExportRow[];
  sdgAllocation: Array<{
    goal: 'SDG1' | 'SDG8' | 'SDG10' | 'SDG12';
    description: string;
    totalIdr: number;
    txCount: number;
    verifiedCount: number;
  }>;
  verifiedSocialTx: LedgerTransaction[];
  totalVerifiedCount: number;
  totalEcosystemVolumeIdr: number;
}

export function buildSdgReportBundle(
  transactions: LedgerTransaction[],
  products: ProductItem[],
  jamaahList: JamaahMember[],
  events: CommunityEvent[],
  currency: CurrencyCode,
): SdgReportBundle {
  const today = new Date().toISOString().slice(0, 10);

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

  const pillars: SdgPillarExportRow[] = [
    {
      sdgCode: 'SDG 8 & SDG 10',
      pillar4B: 'Bermuamalah',
      programTitle: 'Pemberdayaan Ekonomi Umat & UKM Halal',
      primaryMetricIdr: econVolumeIdr,
      primaryMetricDisplay: formatCurrency(econVolumeIdr, currency),
      verificationSummary: `${econVerifiedCount}/${econTx.length} transaksi terverifikasi SHA-256`,
      secondaryMetrics: `${ukmPartnersCount} Mitra UKM Aktif · ${products.length} SKU Halal`,
    },
    {
      sdgCode: 'SDG 4',
      pillar4B: 'Berdakwah',
      programTitle: 'Pendidikan Masjid & Pelatihan UKM',
      primaryMetricIdr: null,
      primaryMetricDisplay: `${eduEvents.length} Agenda Aktif`,
      verificationSummary: `${activeReminders}/${events.length} pengingat agenda aktif`,
      secondaryMetrics: `${jamaahList.length} Jamaah Terdaftar · ${eduEvents[0]?.title ?? 'Jadwal Dakwah'}`,
    },
    {
      sdgCode: 'SDG 1',
      pillar4B: 'Berjamaah',
      programTitle: 'Jaring Pengaman Sosial & Penyaluran ZISWAF',
      primaryMetricIdr: ziswafVolumeIdr,
      primaryMetricDisplay: formatCurrency(ziswafVolumeIdr, currency),
      verificationSummary: `${ziswafVerifiedCount}/${ziswafTx.length} blok dana sosial terverifikasi`,
      secondaryMetrics: `${muzakkiCount} Muzakki · ${mustahikCount} Mustahik Penerima`,
    },
    {
      sdgCode: 'SDG 12',
      pillar4B: 'Bersyariah',
      programTitle: 'Produksi & Rantai Pasok Halal Berkah',
      primaryMetricIdr: sdg12VolumeIdr > 0 ? sdg12VolumeIdr : null,
      primaryMetricDisplay:
        sdg12VolumeIdr > 0
          ? formatCurrency(sdg12VolumeIdr, currency)
          : `${totalHalalUnits.toLocaleString('id-ID')} unit stok`,
      verificationSummary: `${syncedProductsCount}/${products.length} SKU tersinkron lintas kanal`,
      secondaryMetrics: `${totalHalalUnits} Unit Stok Halal · ${sdg12Tx.length} Transaksi SDG 12`,
    },
  ];

  const goalDescriptions: Record<'SDG1' | 'SDG8' | 'SDG10' | 'SDG12', string> = {
    SDG1: 'SDG 1 · Pengentasan Kemiskinan (Zakat, Infaq, Wakaf)',
    SDG8: 'SDG 8 · Pertumbuhan Ekonomi & Pekerjaan Layak UMKM Halal',
    SDG10: 'SDG 10 · Berkurangnya Kesenjangan (Pembiayaan Amanah Inklusif)',
    SDG12: 'SDG 12 · Konsumsi & Produksi Halal Berkelanjutan',
  };

  const sdgAllocation = (['SDG1', 'SDG8', 'SDG10', 'SDG12'] as const).map((goal) => {
    const matching = transactions.filter((tx) => tx.sdgGoal === goal);
    return {
      goal,
      description: goalDescriptions[goal],
      totalIdr: matching.reduce((s, tx) => s + tx.amountIdr, 0),
      txCount: matching.length,
      verifiedCount: matching.filter((tx) => tx.status === 'verified').length,
    };
  });

  const verifiedSocialTx = transactions.filter((tx) => tx.status === 'verified');
  const totalEcosystemVolumeIdr = transactions.reduce(
    (sum, tx) => (tx.type === 'expense' ? sum : sum + tx.amountIdr),
    0,
  );

  return {
    today,
    pillars,
    sdgAllocation,
    verifiedSocialTx,
    totalVerifiedCount: verifiedSocialTx.length,
    totalEcosystemVolumeIdr,
  };
}

export function exportSdgImpactCsv(
  transactions: LedgerTransaction[],
  products: ProductItem[],
  jamaahList: JamaahMember[],
  events: CommunityEvent[],
  currency: CurrencyCode,
): void {
  const bundle = buildSdgReportBundle(transactions, products, jamaahList, events, currency);

  const headers = [
    'Bagian',
    'Kode_SDGs',
    'Pilar_4B',
    'Program_Dampak',
    'Nilai_IDR',
    `Nilai_${currency}`,
    'Verifikasi_Transparansi',
    'Rincian_Tambahan',
  ];

  const rows: Array<Array<unknown>> = [
    ...bundle.pillars.map((p) => [
      'Ringkasan Pilar Dampak',
      p.sdgCode,
      p.pillar4B,
      p.programTitle,
      p.primaryMetricIdr ?? 0,
      p.primaryMetricDisplay,
      p.verificationSummary,
      p.secondaryMetrics,
    ]),
    ...bundle.sdgAllocation.map((g) => [
      'Alokasi Per Tujuan SDGs',
      g.goal,
      '-',
      g.description,
      g.totalIdr,
      formatCurrency(g.totalIdr, currency),
      `${g.verifiedCount}/${g.txCount} transaksi terverifikasi`,
      `${g.txCount} total entri`,
    ]),
  ];

  downloadCsvFile(
    `islamicity-4b-ringkasan-sdgs-${bundle.today}.csv`,
    headers,
    rows,
  );
}

export function exportSdgImpactPdf(
  transactions: LedgerTransaction[],
  products: ProductItem[],
  jamaahList: JamaahMember[],
  events: CommunityEvent[],
  currency: CurrencyCode,
): void {
  const bundle = buildSdgReportBundle(transactions, products, jamaahList, events, currency);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // Clean Executive Donor Report Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.setFont('helvetica', 'bold');
  doc.text('UKM ISLAMICITY 4B — LAPORAN TRANSPARANSI DAMPAK SOSIAL & SDGs DONATUR', 14, 12);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Berdakwah · Bersyariah · Berjamaah · Bermuamalah  |  Tanggal: ${bundle.today}  |  Mata Uang: ${currency}  |  Total Terverifikasi: ${bundle.totalVerifiedCount}/${transactions.length} Transaksi`,
    14,
    20,
  );

  // Table 1: 4 Pillars Social Transparency Summary
  autoTable(doc, {
    startY: 32,
    head: [
      [
        'Kode SDGs',
        'Pilar 4B',
        'Program Dampak Sosial & Pemberdayaan',
        `Capaian (${currency})`,
        'Audit Transparansi',
        'Indikator Komunitas',
      ],
    ],
    body: bundle.pillars.map((p) => [
      p.sdgCode,
      p.pillar4B,
      p.programTitle,
      p.primaryMetricDisplay,
      p.verificationSummary,
      p.secondaryMetrics,
    ]),
    styles: { fontSize: 8.5, cellPadding: 3, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      2: { cellWidth: 64 },
      3: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  const afterPillarsY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 88;

  // Table 2: Allocation by UN SDG Goal
  autoTable(doc, {
    startY: afterPillarsY + 6,
    head: [['Tujuan SDGs', 'Total Alokasi (IDR)', `Total (${currency})`, 'Entri Terverifikasi']],
    body: bundle.sdgAllocation.map((g) => [
      g.description,
      `Rp ${g.totalIdr.toLocaleString('id-ID')}`,
      formatCurrency(g.totalIdr, currency),
      `${g.verifiedCount} / ${g.txCount} transaksi SHA-256`,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  const afterSdgY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 138;

  // Table 3: Auditable Donor Ledger Proof
  if (bundle.verifiedSocialTx.length > 0) {
    autoTable(doc, {
      startY: afterSdgY + 6,
      head: [['SDG', 'Jenis & Akad', 'Program / Keterangan Donasi & Niaga', 'Kanal', `Nominal (${currency})`, 'Hash Bukti SHA-256']],
      body: bundle.verifiedSocialTx.slice(0, 20).map((tx) => [
        tx.sdgGoal,
        `${tx.type.toUpperCase()} · ${tx.akad.replace('_', ' ')}`,
        tx.title,
        tx.paymentMethod,
        formatCurrency(tx.amountIdr, currency),
        `${tx.blockHash.slice(0, 20)}...`,
      ]),
      styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak' },
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { cellWidth: 85 },
        4: { halign: 'right' },
        5: { font: 'courier', cellWidth: 40 },
      },
      margin: { left: 14, right: 14 },
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Laporan Transparansi Sosial Donatur · Masjid & UMKM Halal UKM Islamicity 4B · Halaman ${i} dari ${pageCount}`,
      14,
      203,
    );
  }

  doc.save(`ukm-islamicity-4b-laporan-dampak-sdgs-${bundle.today}.pdf`);
}

export async function exportSdgImpactExcel(
  transactions: LedgerTransaction[],
  products: ProductItem[],
  jamaahList: JamaahMember[],
  events: CommunityEvent[],
  currency: CurrencyCode,
): Promise<void> {
  const bundle = buildSdgReportBundle(transactions, products, jamaahList, events, currency);
  const rate = CURRENCY_RATES_PER_IDR[currency];

  const pillarRows: Row[] = [
    [
      { value: 'ISLAMICITY 4B — LAPORAN TRANSPARANSI DAMPAK SOSIAL & SDGs DONATUR', fontWeight: 'bold' },
      null,
      null,
      { value: `Tanggal: ${bundle.today}`, fontWeight: 'bold' },
      { value: `Mata Uang: ${currency}`, fontWeight: 'bold' },
      { value: `Terverifikasi: ${bundle.totalVerifiedCount}/${transactions.length}`, fontWeight: 'bold' },
      null,
    ],
    [null, null, null, null, null, null, null],
    [
      { value: 'Kode SDGs', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Pilar 4B', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Program Dampak Sosial & Pemberdayaan', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Capaian (IDR)', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: `Capaian (${currency})`, fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Audit Transparansi SHA-256', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Indikator Komunitas', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
    ],
    ...bundle.pillars.map((p): Row => [
      { value: p.sdgCode, type: String },
      { value: p.pillar4B, type: String },
      { value: p.programTitle, type: String },
      p.primaryMetricIdr !== null
        ? { value: p.primaryMetricIdr, type: Number, format: '#,##0' }
        : { value: p.primaryMetricDisplay, type: String },
      p.primaryMetricIdr !== null
        ? { value: Number((p.primaryMetricIdr * rate).toFixed(2)), type: Number, format: '#,##0.00' }
        : { value: p.primaryMetricDisplay, type: String },
      { value: p.verificationSummary, type: String },
      { value: p.secondaryMetrics, type: String },
    ]),
  ];

  const allocationRows: Row[] = [
    [
      { value: 'Kode SDGs', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Deskripsi Tujuan SDGs', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Total Alokasi (IDR)', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: `Total Alokasi (${currency})`, fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Entri Terverifikasi', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Total Entri', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
    ],
    ...bundle.sdgAllocation.map((g): Row => [
      { value: g.goal, type: String },
      { value: g.description, type: String },
      { value: g.totalIdr, type: Number, format: '#,##0' },
      { value: Number((g.totalIdr * rate).toFixed(2)), type: Number, format: '#,##0.00' },
      { value: g.verifiedCount, type: Number, format: '#,##0' },
      { value: g.txCount, type: Number, format: '#,##0' },
    ]),
  ];

  const auditRows: Row[] = [
    [
      { value: 'ID Transaksi', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'SDG', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Jenis', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Akad Syariah', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Program / Keterangan Donasi & Niaga', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Kanal Pembayaran', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Nominal (IDR)', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: `Nominal (${currency})`, fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Status', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Hash Bukti SHA-256', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
    ],
    ...bundle.verifiedSocialTx.map((tx): Row => [
      { value: tx.id, type: String },
      { value: tx.sdgGoal, type: String },
      { value: tx.type.toUpperCase(), type: String },
      { value: tx.akad.replace('_', ' '), type: String },
      { value: tx.title, type: String },
      { value: tx.paymentMethod, type: String },
      { value: tx.amountIdr, type: Number, format: '#,##0' },
      { value: Number((tx.amountIdr * rate).toFixed(2)), type: Number, format: '#,##0.00' },
      { value: 'Terverifikasi', type: String },
      { value: tx.blockHash, type: String },
    ]),
  ];

  await writeXlsxFile(
    [
      {
        sheet: 'Ringkasan Pilar SDGs',
        data: pillarRows,
        columns: [
          { width: 16 },
          { width: 16 },
          { width: 42 },
          { width: 20 },
          { width: 20 },
          { width: 34 },
          { width: 38 },
        ],
      },
      {
        sheet: 'Alokasi Tujuan SDGs',
        data: allocationRows,
        columns: [
          { width: 14 },
          { width: 52 },
          { width: 20 },
          { width: 20 },
          { width: 18 },
          { width: 14 },
        ],
      },
      {
        sheet: 'Audit Donatur SHA-256',
        data: auditRows,
        columns: [
          { width: 22 },
          { width: 10 },
          { width: 14 },
          { width: 16 },
          { width: 44 },
          { width: 22 },
          { width: 18 },
          { width: 18 },
          { width: 16 },
          { width: 68 },
        ],
      },
    ],
    { fontFamily: 'Calibri', fontSize: 11 },
  ).toFile(`islamicity-4b-laporan-dampak-sdgs-${bundle.today}.xlsx`);
}
