import { FileText, Shield, UserCheck } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { TRANSLATIONS } from '../i18n/translations';
import type { LanguageCode, UserRole } from '../types/islamicity';
import { exportTeamRbacPdf, type RoleCapabilitySpec } from '../utils/rbacPdfExport';

interface TeamRbacViewProps {
  language: LanguageCode;
}

const ROLE_CAPABILITIES: RoleCapabilitySpec[] = [
  {
    role: 'super_admin',
    title: 'Super Admin Pusat',
    scope: 'Pengurus inti & auditor sistem',
    permissions: ['Kelola RBAC', 'Verifikasi Ledger', 'Hapus Data', 'Ekspor & Cadangan'],
  },
  {
    role: 'takmir',
    title: 'Takmir / Pengurus Masjid',
    scope: 'Baitul Maal, ZISWAF & dakwah',
    permissions: ['Verifikasi ZISWAF', 'Kelola Jamaah', 'Jadwal Kajian', 'Baca Laporan'],
  },
  {
    role: 'ukm_owner',
    title: 'Pemilik Usaha UKM',
    scope: 'Operasional toko & stok halal',
    permissions: ['Kelola Produk SKU', 'Sinkronisasi E-Commerce', 'Catat POS', 'Analitik AI'],
  },
  {
    role: 'staff',
    title: 'Karyawan / Kasir / Kurir',
    scope: 'Pelayanan harian HalalMart',
    permissions: ['Catat Penjualan POS', 'Update Stok SKU', 'Lihat Agenda'],
  },
  {
    role: 'jamaah',
    title: 'Jamaah / Anggota',
    scope: 'Akses publik & donasi pribadi',
    permissions: ['Tunaikan ZISWAF', 'Belanja Marketplace', 'Lihat Riwayat Pribadi'],
  },
];

export function TeamRbacView({ language }: TeamRbacViewProps) {
  const { teamUsers, userProfile, isAdmin, updateUserRole } = useFirebase();
  const t = TRANSLATIONS[language];

  return (
    <div className="space-y-6">
      {/* RBAC Matrix Overview */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Manajemen Karyawan & Kontrol Akses Berbasis Peran (RBAC)
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hak akses divalidasi langsung di aturan keamanan basis data Firestore · Peran Anda saat ini:{' '}
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {userProfile?.role ?? 'jamaah'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              exportTeamRbacPdf(
                teamUsers,
                ROLE_CAPABILITIES,
                userProfile?.role ?? 'jamaah',
              )
            }
            className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
          >
            <FileText className="w-4 h-4 shrink-0" />
            Ekspor Daftar Peran PDF
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 pt-2">
          {ROLE_CAPABILITIES.map((item) => (
            <div
              key={item.role}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2 bg-stone-50/70 dark:bg-slate-950/50"
            >
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                {item.title}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{item.scope}</p>
              <ul className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                {item.permissions.map((perm) => (
                  <li key={perm}>· {perm}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Active Users & Staff Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Daftar Pengurus, Karyawan & Anggota Terdaftar
            </h2>
          </div>
          {!isAdmin && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Hanya Super Admin yang dapat mengubah peran pengguna lain
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Nama Lengkap</th>
                <th className="py-3 px-4">Unit / Departemen</th>
                <th className="py-3 px-4">Peran (RBAC)</th>
                <th className="py-3 px-4 text-right">Status Akun</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {teamUsers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-slate-500">
                    {t.common.noData}
                  </td>
                </tr>
              ) : (
                teamUsers.map((member) => (
                  <tr key={member.id}>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {member.displayName}
                      </div>
                      <div className="text-xs font-mono text-slate-400">{member.uid.slice(0, 14)}…</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {member.department}
                    </td>
                    <td className="py-3 px-4">
                      {isAdmin ? (
                        <select
                          aria-label={`Ubah peran ${member.displayName}`}
                          value={member.role}
                          onChange={(e) =>
                            updateUserRole(member.uid, e.target.value as UserRole, member.status)
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                        >
                          <option value="super_admin">super_admin</option>
                          <option value="takmir">takmir</option>
                          <option value="ukm_owner">ukm_owner</option>
                          <option value="staff">staff</option>
                          <option value="jamaah">jamaah</option>
                        </select>
                      ) : (
                        <span className="text-xs font-mono text-slate-700 dark:text-slate-200">
                          {member.role}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateUserRole(
                              member.uid,
                              member.role,
                              member.status === 'active' ? 'inactive' : 'active',
                            )
                          }
                          className={`px-2.5 py-1 rounded text-xs font-medium ${
                            member.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                          }`}
                        >
                          {member.status === 'active' ? 'Aktif' : 'Nonaktif'}
                        </button>
                      ) : (
                        <span className="text-xs text-emerald-700 dark:text-emerald-400">
                          {member.status === 'active' ? 'Aktif' : 'Nonaktif'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
