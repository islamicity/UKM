import { useState, type FormEvent } from 'react';
import { Download, Eye, Plus, Users } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { TRANSLATIONS } from '../i18n/translations';
import type {
  CurrencyCode,
  JamaahPrivateContact,
  JamaahSegment,
  LanguageCode,
} from '../types/islamicity';
import { downloadCsvFile } from '../utils/csvExport';
import { formatCurrency } from '../utils/currency';
import { MasjidScheduleSection } from './MasjidScheduleSection';

interface CommunityViewProps {
  language: LanguageCode;
  currency: CurrencyCode;
  onNotify: (category: 'event', title: string, body: string) => void;
}

export function CommunityView({ language, currency, onNotify }: CommunityViewProps) {
  const {
    jamaahList,
    createJamaah,
    fetchJamaahPrivateContact,
  } = useFirebase();

  const t = TRANSLATIONS[language];
  const [showAddJamaah, setShowAddJamaah] = useState(false);
  const [revealedContacts, setRevealedContacts] = useState<Record<string, JamaahPrivateContact>>({});

  // Jamaah Form
  const [fullName, setFullName] = useState('');
  const [segment, setSegment] = useState<JamaahSegment>('jamaah');
  const [masjidZone, setMasjidZone] = useState('Zona Masjid Pusat');
  const [totalContributionIdr, setTotalContributionIdr] = useState('500000');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');

  async function handleAddJamaah(e: FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) return;
    await createJamaah(
      {
        fullName,
        segment,
        masjidZone,
        totalContributionIdr: Number(totalContributionIdr) || 0,
      },
      { phone, email, address },
    );
    setFullName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setShowAddJamaah(false);
  }

  async function handleRevealContact(memberId: string) {
    if (revealedContacts[memberId]) return;
    const contact = await fetchJamaahPrivateContact(memberId);
    setRevealedContacts((prev) => ({
      ...prev,
      [memberId]: contact ?? { phone: '-', email: '-', address: '-' },
    }));
  }

  function handleExportJamaahCsv() {
    if (jamaahList.length === 0) return;
    const headers = [
      'ID_Jamaah',
      'Nama_Lengkap',
      'Segmen',
      'Zona_Masjid',
      'Total_Kontribusi_IDR',
      `Kontribusi_${currency}`,
    ];
    const rows = jamaahList.map((member) => [
      member.id,
      member.fullName,
      member.segment,
      member.masjidZone,
      member.totalContributionIdr,
      formatCurrency(member.totalContributionIdr, currency),
    ]);
    downloadCsvFile(
      `islamicity-data-jamaah-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows,
    );
  }

  return (
    <div className="space-y-6">
      {/* Routine Kajian & Mosque Social Activities + Live Jamaah Registration */}
      <MasjidScheduleSection language={language} onNotify={onNotify} />

      {/* Jamaah & CRM Directory */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Direktori Jamaah, Muzakki & Pelanggan UKM
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kontak PII terisolasi aman pada subkoleksi privat · Terhubung langsung dengan registrasi kegiatan masjid
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={jamaahList.length === 0}
              onClick={handleExportJamaahCsv}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Ekspor Jamaah CSV
            </button>
            <button
              type="button"
              onClick={() => setShowAddJamaah((p) => !p)}
              className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Jamaah
            </button>
          </div>
        </div>

        {showAddJamaah && (
          <form
            onSubmit={handleAddJamaah}
            className="p-5 border-b border-slate-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-950/60 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                required
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nama Lengkap Jamaah / Pelanggan"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value as JamaahSegment)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                <option value="jamaah">Jamaah Aktif</option>
                <option value="muzakki">Muzakki / Wakif</option>
                <option value="mustahik">Mustahik Penerima</option>
                <option value="pelanggan_ukm">Pelanggan Loyal UKM</option>
              </select>
              <input
                required
                maxLength={60}
                value={masjidZone}
                onChange={(e) => setMasjidZone(e.target.value)}
                placeholder="Zona Masjid / Wilayah"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="number"
                min={0}
                value={totalContributionIdr}
                onChange={(e) => setTotalContributionIdr(e.target.value)}
                placeholder="Total Kontribusi (IDR)"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums"
              />
              <input
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="No. Telepon / WhatsApp (Privat)"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                maxLength={120}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email (Privat)"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                maxLength={200}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Alamat Lengkap (Privat)"
                className="sm:col-span-2 lg:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddJamaah(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        )}

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {jamaahList.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">{t.common.noData}</p>
          ) : (
            jamaahList.map((member) => {
              const contact = revealedContacts[member.id];
              return (
                <div
                  key={member.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {member.fullName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize">{member.segment.replace('_', ' ')}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{member.masjidZone}</span>
                    </div>
                    {contact && (
                      <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 pt-1">
                        {contact.phone || '-'} · {contact.email || '-'} · {contact.address || '-'}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {formatCurrency(member.totalContributionIdr, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRevealContact(member.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Kontak PII
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
