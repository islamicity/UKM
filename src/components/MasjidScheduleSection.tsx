import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bell,
  BellOff,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  MapPin,
  Plus,
  Repeat,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { TRANSLATIONS } from '../i18n/translations';
import type {
  AttendanceMode,
  CommunityEvent,
  EventCategory,
  EventRecurrence,
  EventRegistration,
  LanguageCode,
  RegistrationStatus,
} from '../types/islamicity';
import {
  exportAllKajianAttendanceRecapExcel,
  exportSingleEventAttendanceExcel,
  type EventAttendanceBundle,
} from '../utils/attendanceExcelExport';
import { downloadCsvFile } from '../utils/csvExport';

interface MasjidScheduleSectionProps {
  language: LanguageCode;
  onNotify: (category: 'event', title: string, body: string) => void;
}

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

export function MasjidScheduleSection({ language, onNotify }: MasjidScheduleSectionProps) {
  const {
    user,
    userProfile,
    isStaffOrManager,
    events,
    jamaahList,
    createEvent,
    updateEvent,
    deleteEvent,
    toggleEventReminder,
    registerForEvent,
    updateRegistrationStatus,
  } = useFirebase();

  const t = TRANSLATIONS[language];

  // Filter & Selection
  const [categoryFilter, setCategoryFilter] = useState<'all' | EventCategory>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Create / Edit Event Form
  const [showEventForm, setShowEventForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState('');
  const [eventCategory, setEventCategory] = useState<EventCategory>('kajian');
  const [recurrence, setRecurrence] = useState<EventRecurrence>('mingguan');
  const [scheduledAt, setScheduledAt] = useState('Setiap Ahad, 05:30 WIB');
  const [location, setLocation] = useState('Aula Utama Masjid Islamicity');
  const [speaker, setSpeaker] = useState('Ust. Pengurus Takmir');
  const [capacity, setCapacity] = useState('150');
  const [description, setDescription] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);

  // Live Registrations for Selected Event
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regStatusFilter, setRegStatusFilter] = useState<'all' | RegistrationStatus>('all');
  const [exportingAllReg, setExportingAllReg] = useState(false);
  const [exportingRecapExcel, setExportingRecapExcel] = useState(false);
  const [exportingSingleExcel, setExportingSingleExcel] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  // Registration Form State
  const [regTargetMode, setRegTargetMode] = useState<'self' | 'jamaah'>('self');
  const [selectedJamaahId, setSelectedJamaahId] = useState('');
  const [attendeeName, setAttendeeName] = useState('');
  const [masjidZone, setMasjidZone] = useState('Zona Masjid Pusat');
  const [attendanceMode, setAttendanceMode] = useState<AttendanceMode>('hadir_langsung');
  const [regNotes, setRegNotes] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return events.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.speaker.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        (ev.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [events, categoryFilter, searchTerm]);

  const activeEvent = useMemo(() => {
    if (selectedEventId) {
      const found = events.find((e) => e.id === selectedEventId);
      if (found) return found;
    }
    return filteredEvents[0] ?? events[0] ?? null;
  }, [events, filteredEvents, selectedEventId]);

  useEffect(() => {
    if (!activeEvent && events.length > 0) {
      setSelectedEventId(events[0].id);
    }
  }, [activeEvent, events]);

  // Pre-fill attendee name from logged-in profile when switching to self registration
  useEffect(() => {
    if (regTargetMode === 'self' && userProfile?.displayName) {
      setAttendeeName(userProfile.displayName);
      setMasjidZone(userProfile.department || 'Zona Masjid Pusat');
    }
  }, [regTargetMode, userProfile?.displayName, userProfile?.department]);

  // Listen to registrations for ONLY the currently selected event (1 bounded listener)
  useEffect(() => {
    if (!user || !activeEvent?.id) {
      setRegistrations([]);
      return;
    }

    const eventId = activeEvent.id;
    setRegLoading(true);

    if (isStaffOrManager) {
      const q = query(
        collection(db, 'events', eventId, 'registrations'),
        orderBy('createdAt', 'desc'),
        limit(50),
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          setRegistrations(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<EventRegistration, 'id'>),
            })),
          );
          setRegLoading(false);
        },
        (err) => {
          setRegLoading(false);
          handleFirestoreError(err, OperationType.LIST, `events/${eventId}/registrations`);
        },
      );
      return unsub;
    }

    // Basic jamaah reads only their own deterministic registration document
    const selfRef = doc(db, 'events', eventId, 'registrations', user.uid);
    const unsubSelf = onSnapshot(
      selfRef,
      (snap) => {
        if (snap.exists()) {
          setRegistrations([
            { id: snap.id, ...(snap.data() as Omit<EventRegistration, 'id'>) },
          ]);
        } else {
          setRegistrations([]);
        }
        setRegLoading(false);
      },
      (err) => {
        setRegLoading(false);
        handleFirestoreError(err, OperationType.GET, `events/${eventId}/registrations/${user.uid}`);
      },
    );
    return unsubSelf;
  }, [user, activeEvent?.id, isStaffOrManager]);

  const selfRegistration = useMemo(
    () => registrations.find((r) => r.id === user?.uid || r.userId === user?.uid) ?? null,
    [registrations, user?.uid],
  );

  const visibleRegistrations = useMemo(() => {
    if (regStatusFilter === 'all') return registrations;
    return registrations.filter((r) => r.status === regStatusFilter);
  }, [registrations, regStatusFilter]);

  function openNewEventForm() {
    setEditingEventId(null);
    setEventTitle('');
    setEventCategory('kajian');
    setRecurrence('mingguan');
    setScheduledAt('Setiap Ahad, 05:30 WIB');
    setLocation('Aula Utama Masjid Islamicity');
    setSpeaker('Ust. Pengurus Takmir');
    setCapacity('150');
    setDescription('');
    setShowEventForm(true);
  }

  function openEditEventForm(ev: CommunityEvent) {
    setEditingEventId(ev.id);
    setEventTitle(ev.title);
    setEventCategory(ev.category);
    setRecurrence(ev.recurrence || 'mingguan');
    setScheduledAt(ev.scheduledAt);
    setLocation(ev.location);
    setSpeaker(ev.speaker);
    setCapacity(String(ev.capacity ?? 150));
    setDescription(ev.description ?? '');
    setShowEventForm(true);
  }

  async function handleSaveEvent(e: FormEvent) {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    setSavingEvent(true);
    try {
      const capNum = Math.max(1, Math.min(10000, Number(capacity) || 100));
      if (editingEventId) {
        await updateEvent(editingEventId, {
          title: eventTitle.trim(),
          category: eventCategory,
          recurrence,
          scheduledAt: scheduledAt.trim(),
          location: location.trim(),
          speaker: speaker.trim(),
          capacity: capNum,
          description: description.trim(),
        });
        onNotify(
          'event',
          'Jadwal Agenda Diperbarui',
          `${eventTitle.trim()} · ${scheduledAt.trim()}`,
        );
      } else {
        await createEvent({
          title: eventTitle.trim(),
          category: eventCategory,
          recurrence,
          scheduledAt: scheduledAt.trim(),
          location: location.trim(),
          speaker: speaker.trim(),
          capacity: capNum,
          description: description.trim(),
          reminderEnabled: true,
        });
        onNotify(
          'event',
          'Agenda Kajian / Sosial Dijadwalkan',
          `${eventTitle.trim()} · ${scheduledAt.trim()} di ${location.trim()}`,
        );
      }
      setShowEventForm(false);
      setEditingEventId(null);
    } finally {
      setSavingEvent(false);
    }
  }

  function handleSelectJamaahFromDirectory(jamaahId: string) {
    setSelectedJamaahId(jamaahId);
    const found = jamaahList.find((j) => j.id === jamaahId);
    if (found) {
      setAttendeeName(found.fullName);
      setMasjidZone(found.masjidZone);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeEvent || !attendeeName.trim()) return;
    setSubmittingReg(true);
    try {
      const isSelf = regTargetMode === 'self';
      await registerForEvent({
        eventId: activeEvent.id,
        jamaahId: !isSelf && selectedJamaahId ? selectedJamaahId : undefined,
        attendeeName: attendeeName.trim(),
        masjidZone: masjidZone.trim() || 'Zona Masjid Pusat',
        attendanceMode,
        notes: regNotes.trim(),
        currentRegisteredCount: activeEvent.registeredCount ?? 0,
        isSelfRegistration: isSelf,
      });
      onNotify(
        'event',
        'Registrasi Jamaah Tercatat',
        `${attendeeName.trim()} terdaftar pada ${activeEvent.title}.`,
      );
      setRegNotes('');
      if (!isSelf) {
        setSelectedJamaahId('');
        setAttendeeName('');
      }
    } finally {
      setSubmittingReg(false);
    }
  }

  function handleExportAttendanceCsv() {
    if (!activeEvent || visibleRegistrations.length === 0) return;
    const headers = [
      'Agenda',
      'Kategori',
      'Jadwal',
      'Lokasi',
      'Nama_Jamaah',
      'Zona_Masjid',
      'Mode_Kehadiran',
      'Status',
      'Catatan',
    ];
    const rows = visibleRegistrations.map((r) => [
      activeEvent.title,
      CATEGORY_LABELS[activeEvent.category],
      activeEvent.scheduledAt,
      activeEvent.location,
      r.attendeeName,
      r.masjidZone,
      MODE_LABELS[r.attendanceMode],
      r.status,
      r.notes || '',
    ]);
    downloadCsvFile(
      `islamicity-registrasi-${activeEvent.id}-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows,
    );
  }

  async function handleExportAllRegistrationsCsv() {
    if (!user || filteredEvents.length === 0) return;
    setExportingAllReg(true);
    setExportNotice(null);
    try {
      const headers = [
        'ID_Agenda',
        'Judul_Kegiatan',
        'Kategori',
        'Frekuensi',
        'Jadwal',
        'Lokasi',
        'Nama_Jamaah',
        'Zona_Masjid',
        'Mode_Kehadiran',
        'Status',
        'Catatan',
      ];
      const rows: Array<Array<unknown>> = [];

      for (const ev of filteredEvents.slice(0, 25)) {
        if (isStaffOrManager) {
          const snap = await getDocs(
            query(
              collection(db, 'events', ev.id, 'registrations'),
              orderBy('createdAt', 'desc'),
              limit(100),
            ),
          );
          for (const d of snap.docs) {
            const r = d.data() as Omit<EventRegistration, 'id'>;
            rows.push([
              ev.id,
              ev.title,
              CATEGORY_LABELS[ev.category],
              RECURRENCE_LABELS[ev.recurrence || 'mingguan'],
              ev.scheduledAt,
              ev.location,
              r.attendeeName,
              r.masjidZone,
              MODE_LABELS[r.attendanceMode],
              r.status,
              r.notes || '',
            ]);
          }
        } else {
          const snap = await getDoc(doc(db, 'events', ev.id, 'registrations', user.uid));
          if (snap.exists()) {
            const r = snap.data() as Omit<EventRegistration, 'id'>;
            rows.push([
              ev.id,
              ev.title,
              CATEGORY_LABELS[ev.category],
              RECURRENCE_LABELS[ev.recurrence || 'mingguan'],
              ev.scheduledAt,
              ev.location,
              r.attendeeName,
              r.masjidZone,
              MODE_LABELS[r.attendanceMode],
              r.status,
              r.notes || '',
            ]);
          }
        }
      }

      if (rows.length === 0) {
        setExportNotice('Belum ada data registrasi peserta pada agenda yang difilter.');
        return;
      }

      downloadCsvFile(
        `islamicity-registrasi-kegiatan-${new Date().toISOString().slice(0, 10)}.csv`,
        headers,
        rows,
      );
      setExportNotice(`${rows.length} baris registrasi kegiatan berhasil diekspor ke CSV.`);
    } finally {
      setExportingAllReg(false);
    }
  }

  async function handleExportAttendanceExcel() {
    if (!activeEvent || visibleRegistrations.length === 0) return;
    setExportingSingleExcel(true);
    try {
      await exportSingleEventAttendanceExcel(activeEvent, visibleRegistrations);
    } finally {
      setExportingSingleExcel(false);
    }
  }

  async function handleExportAllRecapExcel() {
    if (!user || filteredEvents.length === 0) return;
    setExportingRecapExcel(true);
    setExportNotice(null);
    try {
      const bundles: EventAttendanceBundle[] = [];

      for (const ev of filteredEvents.slice(0, 25)) {
        const eventRegs: EventRegistration[] = [];
        if (isStaffOrManager) {
          const snap = await getDocs(
            query(
              collection(db, 'events', ev.id, 'registrations'),
              orderBy('createdAt', 'desc'),
              limit(100),
            ),
          );
          for (const d of snap.docs) {
            eventRegs.push({
              id: d.id,
              ...(d.data() as Omit<EventRegistration, 'id'>),
            });
          }
        } else {
          const snap = await getDoc(doc(db, 'events', ev.id, 'registrations', user.uid));
          if (snap.exists()) {
            eventRegs.push({
              id: snap.id,
              ...(snap.data() as Omit<EventRegistration, 'id'>),
            });
          }
        }
        bundles.push({ event: ev, registrations: eventRegs });
      }

      const detailCount = await exportAllKajianAttendanceRecapExcel(bundles);
      setExportNotice(
        `Rekapitulasi daftar hadir ${bundles.length} agenda (${detailCount} entri jamaah) berhasil diekspor ke Excel (.xlsx).`,
      );
    } finally {
      setExportingRecapExcel(false);
    }
  }

  const activeCap = activeEvent?.capacity ?? 150;
  const activeRegCount = activeEvent?.registeredCount ?? 0;
  const isQuotaFull = activeRegCount >= activeCap;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Top Toolbar */}
      <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Calendar className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Manajemen Jadwal Kajian Rutin, Kegiatan Sosial & Registrasi Jamaah
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pengaturan jadwal berkala, kuota peserta, pendaftaran mandiri jamaah, serta presensi kehadiran real-time
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari kajian / ustadz..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-48"
            />
          </div>

          <button
            type="button"
            disabled={exportingRecapExcel || filteredEvents.length === 0}
            onClick={() => void handleExportAllRecapExcel()}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {exportingRecapExcel ? 'Menyiapkan Excel...' : 'Ekspor Rekap Excel (.xlsx)'}
          </button>

          <button
            type="button"
            disabled={exportingAllReg || filteredEvents.length === 0}
            onClick={() => void handleExportAllRegistrationsCsv()}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {exportingAllReg ? 'Menyiapkan CSV...' : 'Ekspor Registrasi CSV'}
          </button>

          <button
            type="button"
            onClick={() => (showEventForm ? setShowEventForm(false) : openNewEventForm())}
            className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Jadwal Baru
          </button>
        </div>
      </div>

      {exportNotice && (
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
          <span>{exportNotice}</span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="text-xs font-medium hover:underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Category Filter Strip */}
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-stone-50/70 dark:bg-slate-950/40">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Semua Agenda' },
              { id: 'kajian', label: 'Kajian Rutin' },
              { id: 'sosial', label: 'Kegiatan Sosial' },
              { id: 'pelatihan_ukm', label: 'Pelatihan UKM' },
              { id: 'rapat_takmir', label: 'Rapat Takmir' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === tab.id
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          {filteredEvents.length} agenda terjadwal
        </span>
      </div>

      {/* Create / Edit Routine Schedule Form */}
      {showEventForm && (
        <form
          onSubmit={handleSaveEvent}
          className="p-5 border-b border-slate-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-950/60 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingEventId ? 'Perbarui Jadwal Kajian / Kegiatan Sosial' : 'Buat Jadwal Kajian Rutin atau Kegiatan Sosial'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              maxLength={120}
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="Judul Kajian atau Kegiatan Sosial Masjid"
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            <select
              value={eventCategory}
              onChange={(e) => setEventCategory(e.target.value as EventCategory)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="kajian">Kajian Rutin Syariah</option>
              <option value="sosial">Kegiatan Sosial / Santunan</option>
              <option value="pelatihan_ukm">Pelatihan UKM Halal</option>
              <option value="rapat_takmir">Rapat Takmir</option>
            </select>

            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as EventRecurrence)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="mingguan">Jadwal Rutin Mingguan</option>
              <option value="bulanan">Jadwal Rutin Bulanan</option>
              <option value="harian">Jadwal Rutin Harian</option>
              <option value="sekali">Insidental (Sekali Pelaksanaan)</option>
            </select>

            <input
              required
              maxLength={40}
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              placeholder="Contoh: Setiap Ahad, 05:30 WIB"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />

            <input
              required
              maxLength={80}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Lokasi Masjid / Aula"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />

            <input
              required
              maxLength={80}
              value={speaker}
              onChange={(e) => setSpeaker(e.target.value)}
              placeholder="Narasumber / Ustadz / Koordinator"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />

            <input
              type="number"
              min={1}
              max={10000}
              required
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              placeholder="Kuota Jamaah"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums"
            />

            <input
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkasan materi kajian / rincian kebutuhan aksi sosial"
              className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowEventForm(false);
                setEditingEventId(null);
              }}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingEvent}
              className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium"
            >
              {savingEvent ? 'Menyimpan...' : editingEventId ? 'Simpan Perubahan' : 'Publikasikan Jadwal'}
            </button>
          </div>
        </form>
      )}

      {/* 2-Column Split: Schedule List + Live Jamaah Registration & Attendance */}
      <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Left: Schedule List */}
        <div className="xl:col-span-6 divide-y divide-slate-100 dark:divide-slate-800">
          {filteredEvents.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm text-slate-500">{t.common.noData}</p>
              <button
                type="button"
                onClick={openNewEventForm}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium"
              >
                Buat Agenda Pertama
              </button>
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const isSelected = activeEvent?.id === ev.id;
              const cap = ev.capacity ?? 150;
              const reg = ev.registeredCount ?? 0;
              const fillPct = Math.min(100, Math.round((reg / Math.max(1, cap)) * 100));
              const canManage = isStaffOrManager || ev.ownerId === user?.uid;

              return (
                <div
                  key={ev.id}
                  onClick={() => setSelectedEventId(ev.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedEventId(ev.id);
                    }
                  }}
                  className={`p-5 space-y-3 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
                      : 'hover:bg-stone-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {CATEGORY_LABELS[ev.category]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Repeat className="w-3 h-3" />
                          {RECURRENCE_LABELS[ev.recurrence || 'mingguan']}
                        </span>
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ev.title}
                      </h3>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title={ev.reminderEnabled ? 'Nonaktifkan pengingat' : 'Aktifkan pengingat'}
                        onClick={() => toggleEventReminder(ev.id, !ev.reminderEnabled)}
                        className={`p-1.5 rounded-lg border text-xs transition-colors ${
                          ev.reminderEnabled
                            ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-400'
                        }`}
                      >
                        {ev.reminderEnabled ? (
                          <Bell className="w-3.5 h-3.5" />
                        ) : (
                          <BellOff className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {canManage && (
                        <>
                          <button
                            type="button"
                            title="Edit jadwal"
                            onClick={() => openEditEventForm(ev)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Hapus jadwal"
                            onClick={() => void deleteEvent(ev.id)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {ev.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {ev.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>{ev.scheduledAt}</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {ev.location}
                    </span>
                    <span>Pemateri: {ev.speaker}</span>
                  </div>

                  {/* Quota Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        Peserta Terdaftar
                      </span>
                      <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                        {reg} / {cap} jamaah
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${Math.max(reg > 0 ? 4 : 0, fillPct)}%` }}
                        className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Active Event Registration & Attendance Panel */}
        <div className="xl:col-span-6 p-5 space-y-5">
          {!activeEvent ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Pilih agenda kajian atau kegiatan sosial untuk membuka formulir registrasi jamaah.
            </div>
          ) : (
            <>
              {/* Active Event Summary */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Registrasi & Presensi Jamaah · {CATEGORY_LABELS[activeEvent.category]}
                  </p>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {activeEvent.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeEvent.scheduledAt} · {activeEvent.location}
                  </p>
                </div>

                <div className="text-left sm:text-right shrink-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Sisa Kuota</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {Math.max(0, activeCap - activeRegCount)} / {activeCap}
                  </p>
                </div>
              </div>

              {/* Self Registration Ticket Status or Registration Form */}
              {selfRegistration && selfRegistration.status !== 'cancelled' && regTargetMode === 'self' && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {selfRegistration.status === 'attended'
                          ? 'Kehadiran Anda Sudah Diverifikasi Takmir'
                          : 'Anda Terdaftar pada Agenda Ini'}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      {selfRegistration.attendeeName} · {MODE_LABELS[selfRegistration.attendanceMode]} ·{' '}
                      {selfRegistration.masjidZone}
                    </p>
                  </div>

                  {selfRegistration.status === 'registered' && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateRegistrationStatus(
                          activeEvent.id,
                          selfRegistration.id,
                          'cancelled',
                          selfRegistration.status,
                          activeRegCount,
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      Batalkan Pendaftaran
                    </button>
                  )}
                </div>
              )}

              {/* Registration Form */}
              {(regTargetMode === 'jamaah' || !selfRegistration || selfRegistration.status === 'cancelled') && (
                <form
                  onSubmit={handleRegisterSubmit}
                  className="rounded-lg bg-stone-50/80 dark:bg-slate-950/50 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                      <UserPlus className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      Formulir Pendaftaran Peserta
                    </span>

                    {isStaffOrManager && (
                      <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                        <button
                          type="button"
                          onClick={() => setRegTargetMode('self')}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                            regTargetMode === 'self'
                              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Daftar Mandiri
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRegTargetMode('jamaah');
                            setSelectedJamaahId('');
                            setAttendeeName('');
                          }}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                            regTargetMode === 'jamaah'
                              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Daftarkan Jamaah
                        </button>
                      </div>
                    )}
                  </div>

                  {isStaffOrManager && regTargetMode === 'jamaah' && (
                    <div>
                      <select
                        value={selectedJamaahId}
                        onChange={(e) => handleSelectJamaahFromDirectory(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value="">-- Pilih dari Direktori Jamaah (atau isi manual) --</option>
                        {jamaahList.map((jm) => (
                          <option key={jm.id} value={jm.id}>
                            {jm.fullName} ({jm.masjidZone})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      required
                      maxLength={100}
                      value={attendeeName}
                      onChange={(e) => setAttendeeName(e.target.value)}
                      placeholder="Nama Lengkap Jamaah"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <input
                      required
                      maxLength={60}
                      value={masjidZone}
                      onChange={(e) => setMasjidZone(e.target.value)}
                      placeholder="Zona / Asal Wilayah"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <select
                      value={attendanceMode}
                      onChange={(e) => setAttendanceMode(e.target.value as AttendanceMode)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="hadir_langsung">Hadir Langsung di Masjid</option>
                      <option value="online_streaming">Streaming Online</option>
                    </select>
                    <input
                      maxLength={200}
                      value={regNotes}
                      onChange={(e) => setRegNotes(e.target.value)}
                      placeholder="Catatan / Pertanyaan / Bantuan Sosial"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    {isStaffOrManager && regTargetMode === 'self' ? (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Beralih ke “Daftarkan Jamaah” untuk mencatat peserta lain.
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Terkonfirmasi instan tanpa biaya pendaftaran
                      </span>
                    )}

                    <button
                      type="submit"
                      disabled={submittingReg || isQuotaFull}
                      className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      {isQuotaFull
                        ? 'Kuota Penuh'
                        : submittingReg
                          ? 'Mendaftarkan...'
                          : 'Daftar Sekarang'}
                    </button>
                  </div>
                </form>
              )}

              {/* Staff Toggle to Register Another Jamaah Even If Already Registered Self */}
              {isStaffOrManager && selfRegistration && selfRegistration.status !== 'cancelled' && regTargetMode === 'self' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setRegTargetMode('jamaah');
                      setSelectedJamaahId('');
                      setAttendeeName('');
                    }}
                    className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Daftarkan Jamaah Lainnya
                  </button>
                </div>
              )}

              {/* Registered Participants & Attendance List */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    {(
                      [
                        { id: 'all', label: 'Semua' },
                        { id: 'registered', label: 'Terdaftar' },
                        { id: 'attended', label: 'Hadir' },
                        { id: 'cancelled', label: 'Batal' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setRegStatusFilter(st.id)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                          regStatusFilter === st.id
                            ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {visibleRegistrations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={exportingSingleExcel}
                        onClick={() => void handleExportAttendanceExcel()}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        {exportingSingleExcel ? 'Menyiapkan...' : 'Absensi Excel'}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportAttendanceCsv}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh Absensi CSV
                      </button>
                    </div>
                  )}
                </div>

                {regLoading ? (
                  <p className="py-6 text-center text-xs text-slate-500">{t.common.loading}</p>
                ) : visibleRegistrations.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    {isStaffOrManager
                      ? 'Belum ada jamaah terdaftar pada filter status ini.'
                      : 'Anda belum mendaftar pada agenda ini.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {visibleRegistrations.map((reg) => (
                      <div
                        key={reg.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-medium text-xs text-slate-900 dark:text-slate-100 truncate">
                            {reg.attendeeName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {reg.masjidZone} · {MODE_LABELS[reg.attendanceMode]}
                            {reg.notes ? ` · ${reg.notes}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-medium ${
                              reg.status === 'attended'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : reg.status === 'cancelled'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {reg.status === 'attended'
                              ? 'Hadir'
                              : reg.status === 'cancelled'
                                ? 'Dibatalkan'
                                : 'Terdaftar'}
                          </span>

                          {isStaffOrManager && reg.status === 'registered' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void updateRegistrationStatus(
                                    activeEvent.id,
                                    reg.id,
                                    'attended',
                                    reg.status,
                                    activeRegCount,
                                  )
                                }
                                className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <UserCheck className="w-3 h-3" />
                                Hadir
                              </button>
                              <button
                                type="button"
                                title="Batalkan"
                                onClick={() =>
                                  void updateRegistrationStatus(
                                    activeEvent.id,
                                    reg.id,
                                    'cancelled',
                                    reg.status,
                                    activeRegCount,
                                  )
                                }
                                className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
