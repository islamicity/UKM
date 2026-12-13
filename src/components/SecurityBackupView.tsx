import { useState } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  KeyRound,
  Lock,
  PlugZap,
  Unlock,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { LanguageCode } from '../types/islamicity';
import { decryptAesGcm, encryptAesGcm, sha256Hex } from '../utils/crypto';

interface SecurityBackupViewProps {
  language: LanguageCode;
  autoBackupEnabled: boolean;
  onToggleAutoBackup: (enabled: boolean) => void;
  onNotify: (category: 'backup', title: string, body: string) => void;
}

export function SecurityBackupView({
  autoBackupEnabled,
  onToggleAutoBackup,
  onNotify,
}: SecurityBackupViewProps) {
  const { products, transactions, jamaahList, events, backups, createBackupRecord } =
    useFirebase();

  // AES-256-GCM Interactive Encryption Tool
  const [plainInput, setPlainInput] = useState(
    'Laporan Dana Wakaf Produktif Masjid Islamicity — Periode Triwulan IV',
  );
  const [passphrase, setPassphrase] = useState('Islamicity4B-Amanah');
  const [cipherOutput, setCipherOutput] = useState('');
  const [decryptedOutput, setDecryptedOutput] = useState('');
  const [cryptoError, setCryptoError] = useState<string | null>(null);

  // Backup State
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [apiTestResult, setApiTestResult] = useState<string | null>(null);

  async function handleEncrypt() {
    setCryptoError(null);
    if (!passphrase) {
      setCryptoError('Masukkan frasa sandi enkripsi.');
      return;
    }
    const encrypted = await encryptAesGcm(plainInput, passphrase);
    setCipherOutput(encrypted);
    setDecryptedOutput('');
  }

  async function handleDecrypt() {
    setCryptoError(null);
    if (!cipherOutput || !passphrase) {
      setCryptoError('Pastikan teks terenkripsi dan frasa sandi terisi.');
      return;
    }
    try {
      const plain = await decryptAesGcm(cipherOutput, passphrase);
      setDecryptedOutput(plain);
    } catch {
      setCryptoError('Gagal mendekripsi: frasa sandi tidak cocok atau payload berubah.');
    }
  }

  async function handleCreateEncryptedBackup() {
    setCreatingBackup(true);
    try {
      const snapshotPayload = JSON.stringify({
        exportedAt: new Date().toISOString(),
        products,
        transactions,
        jamaahList,
        events,
      });
      const totalRecords =
        products.length + transactions.length + jamaahList.length + events.length;
      const checksum = await sha256Hex(snapshotPayload);
      const encryptedArchive = await encryptAesGcm(
        snapshotPayload,
        passphrase || 'Islamicity4B-Backup',
      );

      await createBackupRecord({
        label: `Cadangan Terenkripsi (${new Date().toLocaleString('id-ID')})`,
        recordCount: totalRecords,
        checksumSha256: checksum,
        encrypted: true,
      });

      const blob = new Blob([encryptedArchive], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `islamicity-4b-backup-${new Date().toISOString().slice(0, 10)}.enc.json`;
      a.click();
      URL.revokeObjectURL(url);

      onNotify(
        'backup',
        'Pencadangan Terenkripsi Selesai',
        `${totalRecords} rekaman diamankan dengan checksum SHA-256 ${checksum.slice(0, 12)}…`,
      );
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleTestApiChannel(channel: string) {
    const res = await fetch('/api/integrations/sync-channel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, skuCount: products.length }),
    });
    const data = await res.json();
    if (res.ok) {
      setApiTestResult(
        `API ${data.channel} terhubung · Receipt ${data.receiptId} (${data.status})`,
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* End-to-End AES-256-GCM Encryption */}
        <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Enkripsi End-to-End AES-256-GCM
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kunci diturunkan secara lokal di peramban via PBKDF2-SHA256 (100.000 iterasi)
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Data / Catatan Sensitif
              </label>
              <textarea
                rows={2}
                value={plainInput}
                onChange={(e) => setPlainInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Frasa Sandi Enkripsi
              </label>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleEncrypt}
                className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                Enkripsi AES-256
              </button>
              <button
                type="button"
                onClick={handleDecrypt}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Unlock className="w-3.5 h-3.5" />
                Dekripsi Uji
              </button>
            </div>

            {cryptoError && <p className="text-xs text-rose-600 dark:text-rose-400">{cryptoError}</p>}

            {cipherOutput && (
              <div className="p-3 rounded-lg bg-stone-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="text-[11px] font-medium text-slate-500">Ciphertext Terenkripsi</p>
                <p className="text-xs font-mono break-all text-slate-700 dark:text-slate-300">
                  {cipherOutput}
                </p>
              </div>
            )}

            {decryptedOutput && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-1">
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Hasil Dekripsi Terverifikasi
                </p>
                <p className="text-xs text-slate-800 dark:text-slate-100">{decryptedOutput}</p>
              </div>
            )}
          </div>
        </section>

        {/* Banking & Third-Party API Integrations */}
        <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <PlugZap className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Integrasi API Bank Syariah & Lintas E-Commerce
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uji koneksi gateway pembayaran lokal dan kanal marketplace
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { name: 'BSI VA', desc: 'Virtual Account Bank Syariah Indonesia' },
              { name: 'Bank Muamalat', desc: 'Settlement ZISWAF & Niaga' },
              { name: 'QRIS Syariah', desc: 'Pembayaran Instan POS UMKM' },
              { name: 'Tokopedia Halal', desc: 'Sinkronisasi Stok & Pesanan' },
              { name: 'Shopee Barokah', desc: 'Katalog Produk Halal UMKM' },
              { name: 'HalalMart IBO', desc: 'Jaringan Distribusi Islamicity' },
            ].map((item) => (
              <div
                key={item.name}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {item.desc}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleTestApiChannel(item.name)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium shrink-0"
                >
                  Uji API
                </button>
              </div>
            ))}
          </div>

          {apiTestResult && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs font-mono text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{apiTestResult}</span>
            </div>
          )}
        </section>
      </div>

      {/* Scheduled & Manual Encrypted Backup Manager */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <DatabaseBackup className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sistem Pencadangan Otomatis & Arsip Terenkripsi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pencadangan berkala otomatis setiap sesi aktif + ekspor arsip AES-256 (.enc.json)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoBackupEnabled}
                onChange={(e) => onToggleAutoBackup(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
              Pencadangan Otomatis Berkala
            </label>

            <button
              type="button"
              disabled={creatingBackup}
              onClick={handleCreateEncryptedBackup}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Cadangkan & Unduh Sekarang
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Label Snapshot</th>
                <th className="py-3 px-4">Checksum SHA-256</th>
                <th className="py-3 px-4 text-right">Jumlah Rekaman</th>
                <th className="py-3 px-4 text-right">Enkripsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-slate-500">
                    Belum ada riwayat pencadangan. Klik “Cadangkan & Unduh Sekarang” untuk membuat snapshot pertama.
                  </td>
                </tr>
              ) : (
                backups.map((bk) => (
                  <tr key={bk.id}>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {bk.label}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {bk.checksumSha256.slice(0, 24)}…
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {bk.recordCount}
                    </td>
                    <td className="py-3 px-4 text-right text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      {bk.encrypted ? 'AES-256-GCM' : 'Standar'}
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
