import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type {
  AttendanceMode,
  CommunityEvent,
  EventCategory,
  EventRecurrence,
  EventRegistration,
  RegistrationStatus,
} from '../types/islamicity';

const CATEGORY_LABELS: Record<EventCategory, string> = {
  kajian: 'Kajian Rutin',
  sosial: 'Kegiatan Sosial',
  pelatihan_ukm: 'Pelatihan UKM',
  rapat_takmir: 'Rapat Takmir',
};

const RECURRENCE_LABELS: Record<EventRecurrence, string> = {
  sekali: 'Insidental (Sekali)',
  harian: 'Rutin Harian',
  mingguan: 'Rutin Mingguan',
  bulanan: 'Rutin Bulanan',
};

const MODE_LABELS: Record<AttendanceMode, string> = {
  hadir_langsung: 'Hadir Langsung',
  online_streaming: 'Streaming Online',
};

const STATUS_LABELS: Record<RegistrationStatus, string> = {
  registered: 'Terdaftar',
  attended: 'Hadir',
  cancelled: 'Dibatalkan',
};

export interface EventAttendanceBundle {
  event: CommunityEvent;
  registrations: EventRegistration[];
}

export async function exportSingleEventAttendanceExcel(
  event: CommunityEvent,
  registrations: EventRegistration[],
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const attendedCount = registrations.filter((r) => r.status === 'attended').length;
  const registeredCount = registrations.filter((r) => r.status === 'registered').length;
  const cancelledCount = registrations.filter((r) => r.status === 'cancelled').length;
  const onsiteCount = registrations.filter(
    (r) => r.status !== 'cancelled' && r.attendanceMode === 'hadir_langsung',
  ).length;
  const onlineCount = registrations.filter(
    (r) => r.status !== 'cancelled' && r.attendanceMode === 'online_streaming',
  ).length;

  const summaryRows: Row[] = [
    [
      { value: 'ISLAMICITY 4B — REKAPITULASI DAFTAR HADIR KAJIAN & KEGIATAN', fontWeight: 'bold' },
      { value: `Tanggal Ekspor: ${today}`, fontWeight: 'bold' },
    ],
    [null, null],
    [
      { value: 'Informasi Agenda', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Keterangan', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
    ],
    [{ value: 'Judul Agenda', type: String }, { value: event.title, type: String }],
    [{ value: 'Kategori', type: String }, { value: CATEGORY_LABELS[event.category], type: String }],
    [
      { value: 'Frekuensi', type: String },
      { value: RECURRENCE_LABELS[event.recurrence || 'mingguan'], type: String },
    ],
    [{ value: 'Jadwal', type: String }, { value: event.scheduledAt, type: String }],
    [{ value: 'Lokasi', type: String }, { value: event.location, type: String }],
    [{ value: 'Pemateri / Koordinator', type: String }, { value: event.speaker, type: String }],
    [{ value: 'Kuota Peserta', type: String }, { value: event.capacity ?? 150, type: Number, format: '#,##0' }],
    [null, null],
    [
      { value: 'Ringkasan Kehadiran', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Jumlah Jamaah', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
    ],
    [{ value: 'Hadir Terverifikasi Takmir', type: String }, { value: attendedCount, type: Number, format: '#,##0' }],
    [{ value: 'Terdaftar (Menunggu Hadir)', type: String }, { value: registeredCount, type: Number, format: '#,##0' }],
    [{ value: 'Dibatalkan', type: String }, { value: cancelledCount, type: Number, format: '#,##0' }],
    [{ value: 'Mode Hadir Langsung (Offline)', type: String }, { value: onsiteCount, type: Number, format: '#,##0' }],
    [{ value: 'Mode Streaming Online', type: String }, { value: onlineCount, type: Number, format: '#,##0' }],
    [
      { value: 'Total Baris Terekam', type: String, fontWeight: 'bold' },
      { value: registrations.length, type: Number, format: '#,##0', fontWeight: 'bold' },
    ],
  ];

  const attendeeRows: Row[] = [
    [
      { value: 'No', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Nama Jamaah', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Zona Masjid', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Mode Kehadiran', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Status Kehadiran', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Catatan', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
    ],
    ...registrations.map((r, idx): Row => [
      { value: idx + 1, type: Number, format: '#,##0' },
      { value: r.attendeeName, type: String },
      { value: r.masjidZone, type: String },
      { value: MODE_LABELS[r.attendanceMode], type: String },
      { value: STATUS_LABELS[r.status], type: String },
      { value: r.notes || '-', type: String },
    ]),
  ];

  await writeXlsxFile(
    [
      {
        sheet: 'Rekap Kehadiran',
        data: summaryRows,
        columns: [{ width: 36 }, { width: 44 }],
      },
      {
        sheet: 'Daftar Hadir Jamaah',
        data: attendeeRows,
        columns: [
          { width: 8 },
          { width: 32 },
          { width: 26 },
          { width: 20 },
          { width: 18 },
          { width: 36 },
        ],
      },
    ],
    { fontFamily: 'Calibri', fontSize: 11 },
  ).toFile(`islamicity-daftar-hadir-${event.id}-${today}.xlsx`);
}

export async function exportAllKajianAttendanceRecapExcel(
  bundles: EventAttendanceBundle[],
): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const totalDetailCount = bundles.reduce((sum, b) => sum + b.registrations.length, 0);

  const recapRows: Row[] = [
    [
      { value: 'ISLAMICITY 4B — REKAPITULASI DAFTAR HADIR KAJIAN & KEGIATAN MASJID', fontWeight: 'bold' },
      null,
      null,
      null,
      null,
      null,
      { value: `Tanggal: ${today}`, fontWeight: 'bold' },
      null,
      null,
      null,
      null,
      null,
    ],
    [null, null, null, null, null, null, null, null, null, null, null, null],
    [
      { value: 'Judul Kajian / Kegiatan', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Kategori', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Frekuensi', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Jadwal', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Lokasi', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Pemateri', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Kuota', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Total Pendaftar', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Hadir', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Terdaftar', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Dibatalkan', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
      { value: 'Rasio Hadir (%)', fontWeight: 'bold', backgroundColor: '#047857', textColor: '#FFFFFF' },
    ],
    ...bundles.map(({ event, registrations }): Row => {
      const attended = registrations.filter((r) => r.status === 'attended').length;
      const registered = registrations.filter((r) => r.status === 'registered').length;
      const cancelled = registrations.filter((r) => r.status === 'cancelled').length;
      const activeTotal = attended + registered;
      const attendanceRate = activeTotal > 0 ? Math.round((attended / activeTotal) * 100) : 0;

      return [
        { value: event.title, type: String },
        { value: CATEGORY_LABELS[event.category], type: String },
        { value: RECURRENCE_LABELS[event.recurrence || 'mingguan'], type: String },
        { value: event.scheduledAt, type: String },
        { value: event.location, type: String },
        { value: event.speaker, type: String },
        { value: event.capacity ?? 150, type: Number, format: '#,##0' },
        { value: activeTotal, type: Number, format: '#,##0' },
        { value: attended, type: Number, format: '#,##0' },
        { value: registered, type: Number, format: '#,##0' },
        { value: cancelled, type: Number, format: '#,##0' },
        { value: attendanceRate, type: Number, format: '0"%"' },
      ];
    }),
  ];

  const detailRows: Row[] = [
    [
      { value: 'Judul Kajian / Kegiatan', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Kategori', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Jadwal', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Lokasi', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Nama Jamaah', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Zona Masjid', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Mode Kehadiran', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Status Kehadiran', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
      { value: 'Catatan', fontWeight: 'bold', backgroundColor: '#1E293B', textColor: '#FFFFFF' },
    ],
    ...bundles.flatMap(({ event, registrations }) =>
      registrations.map((r): Row => [
        { value: event.title, type: String },
        { value: CATEGORY_LABELS[event.category], type: String },
        { value: event.scheduledAt, type: String },
        { value: event.location, type: String },
        { value: r.attendeeName, type: String },
        { value: r.masjidZone, type: String },
        { value: MODE_LABELS[r.attendanceMode], type: String },
        { value: STATUS_LABELS[r.status], type: String },
        { value: r.notes || '-', type: String },
      ]),
    ),
  ];

  await writeXlsxFile(
    [
      {
        sheet: 'Rekapitulasi Per Kajian',
        data: recapRows,
        columns: [
          { width: 38 },
          { width: 16 },
          { width: 18 },
          { width: 24 },
          { width: 26 },
          { width: 24 },
          { width: 10 },
          { width: 16 },
          { width: 10 },
          { width: 12 },
          { width: 12 },
          { width: 16 },
        ],
      },
      {
        sheet: 'Detail Daftar Hadir',
        data: detailRows,
        columns: [
          { width: 38 },
          { width: 16 },
          { width: 24 },
          { width: 26 },
          { width: 28 },
          { width: 24 },
          { width: 18 },
          { width: 18 },
          { width: 32 },
        ],
      },
    ],
    { fontFamily: 'Calibri', fontSize: 11 },
  ).toFile(`islamicity-rekap-daftar-hadir-kajian-${today}.xlsx`);

  return totalDetailCount;
}
