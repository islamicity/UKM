import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  ImagePlus,
  QrCode,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  SCHEMA_LIMITS,
  type CurrencyCode,
  type QrisStorefrontCategory,
  type StoreQrisProfile,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';
import {
  TAMANKULINER_OFFICIAL_QRIS,
  buildStandardStaticOrDynamicQris,
  decodeQrisFromImageFile,
  parseQrisPayloadInfo,
  toDynamicQrisFromBase,
} from '../utils/qrisEmv';

interface MarketplaceQrisManagerProps {
  currency: CurrencyCode;
  selectedProfileId: string | null;
  onSelectProfile: (profileId: string | null) => void;
  onNotify: (category: 'sale', title: string, body: string) => void;
}

const CATEGORY_LABELS: Record<QrisStorefrontCategory, string> = {
  all: 'Semua Etalase UMKM',
  kuliner: 'Etalase Kuliner Halal',
  busana: 'Etalase Busana Syariah',
  dirham: 'Etalase Dinar & Dirham',
  kesehatan: 'Etalase Herbal & Kesehatan',
  jasa: 'Etalase Jasa & Travel Haji',
};

const BANK_ACQUIRERS = [
  'InterActive QRIS',
  'BSI QRIS',
  'Bank Muamalat',
  'BCA Syariah',
  'BRI QRIS',
  'Mandiri QRIS',
  'LinkAja Syariah',
  'GoPay Merchant',
  'QRIS Nasional BI',
] as const;

export function MarketplaceQrisManager({
  currency,
  selectedProfileId,
  onSelectProfile,
  onNotify,
}: MarketplaceQrisManagerProps) {
  const {
    user,
    isAdmin,
    isStaffOrManager,
    qrisProfiles,
    createQrisProfile,
    updateQrisProfile,
    setDefaultQrisProfile,
    deleteQrisProfile,
  } = useFirebase();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [storefrontName, setStorefrontName] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [nmid, setNmid] = useState('');
  const [city, setCity] = useState('JAKARTA');
  const [bankAcquirer, setBankAcquirer] = useState('BSI QRIS');
  const [category, setCategory] = useState<QrisStorefrontCategory>('kuliner');
  const [qrisPayload, setQrisPayload] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  const [decodingImage, setDecodingImage] = useState(false);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingOfficial, setSavingOfficial] = useState(false);
  const [officialCardFailed, setOfficialCardFailed] = useState(false);

  // Dynamic QRIS live preview tester state
  const [testingProfile, setTestingProfile] = useState<StoreQrisProfile | null>(null);
  const [testAmountIdr, setTestAmountIdr] = useState(75000);
  const [testQrDataUrl, setTestQrDataUrl] = useState('');
  const [testDynamicPayload, setTestDynamicPayload] = useState('');

  const registeredOfficialProfile = qrisProfiles.find(
    (p) => p.nmid === TAMANKULINER_OFFICIAL_QRIS.nmid,
  );

  useEffect(() => {
    return () => {
      if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
    };
  }, [uploadedPreviewUrl]);

  useEffect(() => {
    if (!testingProfile) {
      setTestQrDataUrl('');
      setTestDynamicPayload('');
      return;
    }
    const safeAmount = Math.max(1000, Math.round(Number(testAmountIdr) || 1000));
    const dynPayload = toDynamicQrisFromBase(
      testingProfile.qrisPayload,
      safeAmount,
      `TEST-${testingProfile.id.slice(-6).toUpperCase()}`,
      {
        merchantName: testingProfile.merchantName,
        nmid: testingProfile.nmid,
        city: testingProfile.city,
      },
    );
    setTestDynamicPayload(dynPayload);
    QRCode.toDataURL(dynPayload, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setTestQrDataUrl)
      .catch(() => setTestQrDataUrl(''));
  }, [testingProfile, testAmountIdr]);

  function resetForm() {
    setEditingId(null);
    setStorefrontName('');
    setMerchantName('');
    setNmid('');
    setCity('JAKARTA');
    setBankAcquirer('BSI QRIS');
    setCategory('kuliner');
    setQrisPayload('');
    setIsDefault(false);
    if (uploadedPreviewUrl) {
      URL.revokeObjectURL(uploadedPreviewUrl);
      setUploadedPreviewUrl(null);
    }
  }

  function startEdit(profile: StoreQrisProfile) {
    setEditingId(profile.id);
    setStorefrontName(profile.storefrontName);
    setMerchantName(profile.merchantName);
    setNmid(profile.nmid);
    setCity(profile.city);
    setBankAcquirer(profile.bankAcquirer);
    setCategory(profile.category);
    setQrisPayload(profile.qrisPayload);
    setIsDefault(profile.isDefault);
    setStatusFeedback(null);
  }

  async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setDecodingImage(true);
    setStatusFeedback(null);

    if (uploadedPreviewUrl) {
      URL.revokeObjectURL(uploadedPreviewUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setUploadedPreviewUrl(nextUrl);

    try {
      const decoded = await decodeQrisFromImageFile(file);
      if (!decoded) {
        setStatusFeedback({
          type: 'error',
          text: 'Gambar terunggah, namun kode QR belum terbaca otomatis. Pastikan kotak QR terlihat jelas atau isi NMID lalu klik "Buat Payload EMVCo".',
        });
        return;
      }

      const info = parseQrisPayloadInfo(decoded);
      setQrisPayload(decoded.slice(0, SCHEMA_LIMITS.QRIS_PAYLOAD_MAX));
      if (info.merchantName) {
        setMerchantName(info.merchantName.slice(0, SCHEMA_LIMITS.QRIS_MERCHANT_MAX));
        if (!storefrontName.trim()) {
          setStorefrontName(`Etalase ${info.merchantName}`.slice(0, SCHEMA_LIMITS.QRIS_STOREFRONT_MAX));
        }
      }
      if (info.nmid) setNmid(info.nmid.slice(0, SCHEMA_LIMITS.QRIS_NMID_MAX));
      if (info.city) setCity(info.city.slice(0, SCHEMA_LIMITS.QRIS_CITY_MAX));
      if (info.bankAcquirer) setBankAcquirer(info.bankAcquirer.slice(0, SCHEMA_LIMITS.QRIS_BANK_MAX));

      setStatusFeedback({
        type: 'success',
        text: info.isValidEmv
          ? `Kode QRIS EMVCo valid berhasil diekstrak (${info.merchantName || 'Merchant QRIS'}).`
          : 'Kode QR berhasil diekstrak dari gambar. Silakan verifikasi metadata sebelum menyimpan.',
      });
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membaca gambar QRIS.',
      });
    } finally {
      setDecodingImage(false);
    }
  }

  function handleGenerateEmvPayload() {
    const mName = merchantName.trim() || storefrontName.trim() || 'UKM HALAL 4B';
    const mNmid = nmid.trim() || `ID10200313${String(Date.now()).slice(-6)}`;
    const mCity = city.trim() || 'JAKARTA';
    if (!merchantName.trim()) setMerchantName(mName);
    if (!nmid.trim()) setNmid(mNmid);

    const generated = buildStandardStaticOrDynamicQris({
      merchantName: mName,
      nmid: mNmid,
      city: mCity,
    });
    setQrisPayload(generated);
    setStatusFeedback({
      type: 'success',
      text: 'Payload standar EMVCo QRIS berhasil dibuat dan siap dikonversi menjadi nominal dinamis saat checkout.',
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatusFeedback(null);

    const cleanStorefront = storefrontName.trim();
    const cleanMerchant = merchantName.trim();
    const cleanNmid = nmid.trim().replace(/[^A-Za-z0-9._-]/g, '');
    let cleanPayload = qrisPayload.trim();

    if (!cleanStorefront || !cleanMerchant || !cleanNmid) {
      setStatusFeedback({
        type: 'error',
        text: 'Nama etalase, nama merchant, dan NMID wajib diisi.',
      });
      return;
    }

    if (cleanPayload.length < SCHEMA_LIMITS.QRIS_PAYLOAD_MIN) {
      cleanPayload = buildStandardStaticOrDynamicQris({
        merchantName: cleanMerchant,
        nmid: cleanNmid,
        city: city.trim() || 'JAKARTA',
      });
      setQrisPayload(cleanPayload);
    }

    setSaving(true);
    try {
      if (editingId) {
        if (isDefault) {
          await setDefaultQrisProfile(editingId);
        }
        await updateQrisProfile(editingId, {
          storefrontName: cleanStorefront,
          merchantName: cleanMerchant,
          nmid: cleanNmid,
          city: city.trim() || 'JAKARTA',
          bankAcquirer,
          category,
          qrisPayload: cleanPayload,
          isDefault,
        });
        onNotify('sale', 'Profil QRIS Etalase Diperbarui', `${cleanStorefront} (${cleanNmid})`);
        setStatusFeedback({
          type: 'success',
          text: `Profil QRIS "${cleanStorefront}" berhasil diperbarui.`,
        });
      } else {
        await createQrisProfile({
          storefrontName: cleanStorefront,
          merchantName: cleanMerchant,
          nmid: cleanNmid,
          city: city.trim() || 'JAKARTA',
          bankAcquirer,
          category,
          qrisPayload: cleanPayload,
          isDefault: isDefault || qrisProfiles.length === 0,
        });
        onNotify('sale', 'QRIS Etalase Ditambahkan', `${cleanStorefront} siap menerima pembayaran dinamis.`);
        setStatusFeedback({
          type: 'success',
          text: `QRIS etalase "${cleanStorefront}" berhasil disimpan ke database.`,
        });
      }
      resetForm();
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan profil QRIS etalase.',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleDownloadTestQr() {
    if (!testQrDataUrl || !testingProfile) return;
    const a = document.createElement('a');
    a.href = testQrDataUrl;
    a.download = `qris-dinamis-${testingProfile.nmid}-${testAmountIdr}.png`;
    a.click();
  }

  async function handleActivateOfficialTamanKuliner() {
    setStatusFeedback(null);
    setSavingOfficial(true);
    try {
      if (registeredOfficialProfile) {
        await setDefaultQrisProfile(registeredOfficialProfile.id);
        onSelectProfile(registeredOfficialProfile.id);
        onNotify(
          'sale',
          'QRIS TamanKuliner Diaktifkan',
          `${TAMANKULINER_OFFICIAL_QRIS.merchantName} (${TAMANKULINER_OFFICIAL_QRIS.nmid}) menjadi QRIS utama.`,
        );
        setStatusFeedback({
          type: 'success',
          text: `QRIS resmi "${TAMANKULINER_OFFICIAL_QRIS.merchantName}" aktif sebagai QRIS utama checkout.`,
        });
      } else {
        await createQrisProfile({
          storefrontName: TAMANKULINER_OFFICIAL_QRIS.storefrontName,
          merchantName: TAMANKULINER_OFFICIAL_QRIS.merchantName,
          nmid: TAMANKULINER_OFFICIAL_QRIS.nmid,
          city: TAMANKULINER_OFFICIAL_QRIS.city,
          bankAcquirer: TAMANKULINER_OFFICIAL_QRIS.bankAcquirer,
          category: TAMANKULINER_OFFICIAL_QRIS.category,
          qrisPayload: TAMANKULINER_OFFICIAL_QRIS.qrisPayload,
          isDefault: true,
        });
        onNotify(
          'sale',
          'QRIS Resmi TamanKuliner Disimpan',
          `${TAMANKULINER_OFFICIAL_QRIS.merchantName} (${TAMANKULINER_OFFICIAL_QRIS.nmid}) siap menerima pembayaran dinamis.`,
        );
        setStatusFeedback({
          type: 'success',
          text: `QRIS resmi "${TAMANKULINER_OFFICIAL_QRIS.merchantName}" (NMID ${TAMANKULINER_OFFICIAL_QRIS.nmid}) berhasil disimpan & diaktifkan sebagai default.`,
        });
      }
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan QRIS resmi TamanKuliner.',
      });
    } finally {
      setSavingOfficial(false);
    }
  }

  function handleTestOfficialTamanKuliner() {
    const previewProfile: StoreQrisProfile = registeredOfficialProfile ?? {
      id: TAMANKULINER_OFFICIAL_QRIS.id,
      storefrontName: TAMANKULINER_OFFICIAL_QRIS.storefrontName,
      merchantName: TAMANKULINER_OFFICIAL_QRIS.merchantName,
      nmid: TAMANKULINER_OFFICIAL_QRIS.nmid,
      city: TAMANKULINER_OFFICIAL_QRIS.city,
      bankAcquirer: TAMANKULINER_OFFICIAL_QRIS.bankAcquirer,
      category: TAMANKULINER_OFFICIAL_QRIS.category,
      qrisPayload: TAMANKULINER_OFFICIAL_QRIS.qrisPayload,
      isDefault: true,
      status: 'active',
      ownerId: user?.uid || 'system',
    };
    setTestingProfile(previewProfile);
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Unggah & Pengelolaan Multi-QRIS Dinamis Etalase UMKM
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Unggah kartu/gambar QRIS masing-masing etalase UMKM halal. Sistem otomatis mengekstrak tag EMVCo dan menyuntikkan nominal transaksi dinamis (Tag 54 + CRC-16) saat checkout.
          </p>
        </div>

        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
          {qrisProfiles.length} QRIS terdaftar
        </span>
      </div>

      {/* Official TamanKuliner QRIS Card Showcase */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-5">
          {!officialCardFailed ? (
            <img
              src={TAMANKULINER_OFFICIAL_QRIS.cardImageUrl}
              alt="Kartu QRIS Resmi ISLAMICITY - tamankuliner InterActive QRIS"
              referrerPolicy="no-referrer"
              onError={() => setOfficialCardFailed(true)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white object-contain max-h-72 mx-auto"
            />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-950 p-8 text-center space-y-2">
              <QrCode className="w-10 h-10 text-emerald-700 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {TAMANKULINER_OFFICIAL_QRIS.merchantName}
              </p>
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                NMID {TAMANKULINER_OFFICIAL_QRIS.nmid}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <img
                src={TAMANKULINER_OFFICIAL_QRIS.logoUrl}
                alt="Logo TamKul TamanKuliner"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full bg-white border border-slate-200 dark:border-slate-700 object-contain shrink-0"
              />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Kartu QRIS Resmi TamanKuliner
              </h3>
              {registeredOfficialProfile ? (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Tersimpan di Database{registeredOfficialProfile.isDefault ? ' · Utama' : ''}
                </span>
              ) : (
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  Aktif sebagai default checkout
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {TAMANKULINER_OFFICIAL_QRIS.tagline}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Merchant</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {TAMANKULINER_OFFICIAL_QRIS.merchantName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">NMID BI</span>
              <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                {TAMANKULINER_OFFICIAL_QRIS.nmid}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Penerbit</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {TAMANKULINER_OFFICIAL_QRIS.bankAcquirer}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Kota</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {TAMANKULINER_OFFICIAL_QRIS.city}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Mendukung pembayaran OVO, GoPay, LinkAja, DANA, ShopeePay, BCA Mobile, dan BSI Bank Syariah Indonesia.
            Payload EMVCo terverifikasi CRC-16 (<span className="font-mono">ED2D</span>).
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={savingOfficial || Boolean(registeredOfficialProfile?.isDefault)}
              onClick={() => void handleActivateOfficialTamanKuliner()}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {savingOfficial
                ? 'Menyimpan...'
                : registeredOfficialProfile?.isDefault
                  ? 'Aktif sebagai QRIS Utama'
                  : 'Aktifkan & Simpan sebagai Utama'}
            </button>

            <button
              type="button"
              onClick={handleTestOfficialTamanKuliner}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-600" />
              Uji Dinamis
            </button>

            <a
              href={TAMANKULINER_OFFICIAL_QRIS.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              tamankuliner.islamicity.tv
              <ExternalLink className="w-3 h-3" />
            </a>

            <a
              href={TAMANKULINER_OFFICIAL_QRIS.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Postingan Instagram
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>

      {/* Upload + Registration Form */}
      <form
        onSubmit={handleSubmit}
        className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left: Image QR Upload & Instant Extraction */}
        <div className="lg:col-span-4 space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleImageUpload(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={decodingImage}
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-600 dark:hover:border-emerald-500 bg-stone-50 dark:bg-slate-950 p-5 text-center space-y-2.5 transition-colors"
          >
            {uploadedPreviewUrl ? (
              <img
                src={uploadedPreviewUrl}
                alt="Pratinjau kartu QRIS UMKM yang diunggah"
                className="w-full max-h-48 object-contain rounded-lg mx-auto"
              />
            ) : (
              <div className="py-4 space-y-2">
                <ImagePlus className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {decodingImage ? 'Memindai Kode QRIS...' : 'Unggah Gambar / Kartu QRIS'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Format PNG, JPG, atau WebP · Ekstraksi EMVCo & NMID otomatis
                </p>
              </div>
            )}

            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Upload className="w-3.5 h-3.5" />
              {uploadedPreviewUrl ? 'Ganti Gambar QRIS' : 'Pilih File QRIS'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleGenerateEmvPayload}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5"
          >
            <Wand2 className="w-3.5 h-3.5 text-emerald-600" />
            Buat Payload EMVCo dari NMID
          </button>
        </div>

        {/* Right: Metadata & EMVCo Payload */}
        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nama Etalase UMKM
              </label>
              <input
                required
                maxLength={SCHEMA_LIMITS.QRIS_STOREFRONT_MAX}
                value={storefrontName}
                onChange={(e) => setStorefrontName(e.target.value)}
                placeholder="Contoh: TamanKuliner Halal Stand 212"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Kategori Etalase
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as QrisStorefrontCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nama Merchant QRIS
              </label>
              <input
                required
                maxLength={SCHEMA_LIMITS.QRIS_MERCHANT_MAX}
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                placeholder="TAMANKULINER ISLAMICITY"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                NMID / Merchant PAN
              </label>
              <input
                required
                maxLength={SCHEMA_LIMITS.QRIS_NMID_MAX}
                value={nmid}
                onChange={(e) => setNmid(e.target.value)}
                placeholder="ID1020031345678"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Kota Merchant
              </label>
              <input
                required
                maxLength={SCHEMA_LIMITS.QRIS_CITY_MAX}
                value={city}
                onChange={(e) => setCity(e.target.value.toUpperCase())}
                placeholder="JAKARTA"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Penerbit / Acquirer QRIS
              </label>
              <select
                value={bankAcquirer}
                onChange={(e) => setBankAcquirer(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {BANK_ACQUIRERS.map((acquirer) => (
                  <option key={acquirer} value={acquirer}>
                    {acquirer}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Payload EMVCo QRIS Dasar (Otomatis terisi saat gambar QRIS diunggah)
            </label>
            <textarea
              rows={2}
              maxLength={SCHEMA_LIMITS.QRIS_PAYLOAD_MAX}
              value={qrisPayload}
              onChange={(e) => setQrisPayload(e.target.value)}
              placeholder="00020101021126...6304XXXX (Kosongkan untuk generate otomatis dari NMID)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-emerald-700"
              />
              <span>Jadikan QRIS utama default saat checkout</span>
            </label>

            <div className="flex items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Batal Edit
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {saving
                  ? 'Menyimpan...'
                  : editingId
                    ? 'Simpan Perubahan QRIS'
                    : 'Simpan QRIS Etalase'}
              </button>
            </div>
          </div>

          {statusFeedback && (
            <div
              className={`rounded-lg border px-4 py-2.5 text-xs flex items-center gap-2 ${
                statusFeedback.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              {statusFeedback.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{statusFeedback.text}</span>
            </div>
          )}
        </div>
      </form>

      {/* Registered Storefront QRIS Directory */}
      <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Daftar Multi-QRIS Etalase UMKM Terhubung
          </h3>
          {selectedProfileId && (
            <button
              type="button"
              onClick={() => onSelectProfile(null)}
              className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
            >
              Gunakan Pemilihan Otomatis Per Kategori
            </button>
          )}
        </div>

        {qrisProfiles.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
            Belum ada profil QRIS etalase diunggah. Unggah gambar QRIS di atas atau buat payload dari NMID untuk mengaktifkan multi-QRIS dinamis tiap etalase UMKM.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {qrisProfiles.map((profile) => {
              const canManage = isAdmin || isStaffOrManager || profile.ownerId === user?.uid;
              const isSelected = selectedProfileId === profile.id;

              return (
                <div
                  key={profile.id}
                  className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {profile.storefrontName}
                      </span>
                      {profile.isDefault && (
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                          <Star className="w-3 h-3 fill-current" /> Utama
                        </span>
                      )}
                      {isSelected && (
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          · Dipilih di POS
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{profile.merchantName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{profile.nmid}</span>
                      <span aria-hidden="true">·</span>
                      <span>{profile.bankAcquirer}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_LABELS[profile.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          profile.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-slate-400'
                        }
                      >
                        {profile.status === 'active' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {profile.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => onSelectProfile(isSelected ? null : profile.id)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isSelected ? 'Aktif di POS' : 'Pakai di POS'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setTestingProfile(testingProfile?.id === profile.id ? null : profile)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                      Uji Dinamis
                    </button>

                    {canManage && (
                      <>
                        {!profile.isDefault && (
                          <button
                            type="button"
                            onClick={() => void setDefaultQrisProfile(profile.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                          >
                            Jadikan Utama
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void updateQrisProfile(profile.id, {
                              status: profile.status === 'active' ? 'inactive' : 'active',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                        >
                          {profile.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${profile.storefrontName}`}
                          onClick={() => startEdit(profile)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${profile.storefrontName}`}
                          onClick={() => void deleteQrisProfile(profile.id)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Dynamic QRIS Nominal Tester */}
      {testingProfile && (
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center gap-6">
          <div className="p-3 bg-white rounded-xl border border-slate-200 shrink-0">
            {testQrDataUrl ? (
              <img
                src={testQrDataUrl}
                alt={`QRIS Dinamis ${testingProfile.merchantName}`}
                className="w-40 h-40 object-contain"
              />
            ) : (
              <div className="w-40 h-40 flex items-center justify-center text-xs text-slate-400">
                Menghasilkan QR...
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-3 w-full">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Simulasi QRIS Dinamis · {testingProfile.storefrontName}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Merchant: {testingProfile.merchantName} · NMID: {testingProfile.nmid} · {testingProfile.city}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup simulasi QRIS"
                onClick={() => setTestingProfile(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Uji Nominal Transaksi (IDR)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={testAmountIdr}
                  onChange={(e) => setTestAmountIdr(Math.max(1000, Number(e.target.value) || 1000))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>

              <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 pb-2">
                Nominal Terkunci: {formatCurrency(testAmountIdr, currency)}
              </span>

              <button
                type="button"
                onClick={handleDownloadTestQr}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh PNG Dinamis
              </button>
            </div>

            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
              EMVCo Tag 01=12 + Tag 54={testAmountIdr} + CRC-16: {testDynamicPayload}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
