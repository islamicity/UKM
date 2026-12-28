import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  SCHEMA_LIMITS,
  type AkadType,
  type CurrencyCode,
  type LanguageCode,
  type SdgGoal,
  type TransactionType,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';
import { encryptAesGcm } from '../utils/crypto';

interface MetalsPriceLite {
  source: 'live_spot' | 'referensi_pasar';
  updatedAt: string;
  silverIdrPerGram: number;
  dirhamIdr: number;
}

interface IslamicityPayBarterSectionProps {
  currency: CurrencyCode;
  language: LanguageCode;
  onNotify: (category: 'sale' | 'donation', title: string, body: string) => void;
}

type SettlementMethod = 'dirham' | 'voucher_haji' | 'islamicity_pay' | 'qardhul_hasan';
type CommodityClass = 'berbeda_jenis' | 'sejenis_non_ribawi' | 'komoditas_ribawi';

const DEFAULT_DIRHAM_RATE = 48201;
const DEFAULT_SILVER_PER_GRAM = 16202;
const VOUCHER_HAJI_VALUE_IDR = 500000;

const SETTLEMENT_METHOD_LABELS: Record<SettlementMethod, string> = {
  dirham: 'Saldo Dirham Perak (2.975g)',
  voucher_haji: 'Voucher Belanja Haji (VH 500rb)',
  islamicity_pay: 'Dompet Non-Tunai IslamicityPay',
  qardhul_hasan: 'Qardhul Hasan (Tangguh Tanpa Riba)',
};

const SETTLEMENT_PAYMENT_METHOD: Record<SettlementMethod, string> = {
  dirham: 'IslamicityPay Barter · Dirham',
  voucher_haji: 'IslamicityPay Barter · VH 500rb',
  islamicity_pay: 'IslamicityPay Barter · Saldo',
  qardhul_hasan: 'IslamicityPay Barter · Qardh',
};

export function IslamicityPayBarterSection({
  currency,
  language,
  onNotify,
}: IslamicityPayBarterSectionProps) {
  const { user, products, transactions, createTransaction } = useFirebase();

  const [metals, setMetals] = useState<MetalsPriceLite>({
    source: 'referensi_pasar',
    updatedAt: new Date().toISOString(),
    silverIdrPerGram: DEFAULT_SILVER_PER_GRAM,
    dirhamIdr: DEFAULT_DIRHAM_RATE,
  });
  const [loadingRates, setLoadingRates] = useState(false);
  const [showReferenceImg, setShowReferenceImg] = useState(false);
  const [refImgFailed, setRefImgFailed] = useState(false);

  // Pihak A (Penawar UKM)
  const [partyAName, setPartyAName] = useState('Dapur Halal TamanKuliner');
  const [itemAName, setItemAName] = useState('Paket Katering Kajian (50 Box)');
  const [itemAQty, setItemAQty] = useState(2);
  const [itemAUnitPriceIdr, setItemAUnitPriceIdr] = useState(1250000);

  // Pihak B (Mitra UKM / IBO)
  const [partyBName, setPartyBName] = useState('Distributor Pangan Halal IBO');
  const [itemBName, setItemBName] = useState('Beras Organik & Minyak Halal');
  const [itemBQty, setItemBQty] = useState(4);
  const [itemBUnitPriceIdr, setItemBUnitPriceIdr] = useState(500000);

  // Sharia & Settlement Config
  const [commodityClass, setCommodityClass] = useState<CommodityClass>('berbeda_jenis');
  const [settlementMethod, setSettlementMethod] = useState<SettlementMethod>('dirham');
  const [akad, setAkad] = useState<AkadType>('murabahah');
  const [sdgGoal, setSdgGoal] = useState<SdgGoal>('SDG8');
  const [includeMasjidInfaq, setIncludeMasjidInfaq] = useState(false);
  const [memoPassphrase, setMemoPassphrase] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const fetchRates = useCallback(async (force = false) => {
    setLoadingRates(true);
    try {
      const res = await fetch(`/api/metals/prices${force ? '?refresh=1' : ''}`);
      if (res.ok) {
        const data = (await res.json()) as MetalsPriceLite;
        if (data.dirhamIdr > 0) {
          setMetals({
            source: data.source,
            updatedAt: data.updatedAt,
            silverIdrPerGram: data.silverIdrPerGram,
            dirhamIdr: data.dirhamIdr,
          });
        }
      }
    } catch {
      // Keep fallback rate silently
    } finally {
      setLoadingRates(false);
    }
  }, []);

  useEffect(() => {
    void fetchRates(false);
  }, [fetchRates]);

  const simulation = useMemo(() => {
    const qtyA = Math.max(1, Math.min(10000, Number(itemAQty) || 1));
    const priceA = Math.max(0, Number(itemAUnitPriceIdr) || 0);
    const totalAIdr = qtyA * priceA;

    const qtyB = Math.max(1, Math.min(10000, Number(itemBQty) || 1));
    const priceB = Math.max(0, Number(itemBUnitPriceIdr) || 0);
    const totalBIdr = qtyB * priceB;

    const dirhamRate = Math.max(1, metals.dirhamIdr);
    const totalADirham = totalAIdr / dirhamRate;
    const totalBDirham = totalBIdr / dirhamRate;

    const diffIdr = Math.abs(totalAIdr - totalBIdr);
    const diffDirham = diffIdr / dirhamRate;
    const isBalanced = diffIdr < 1000;

    const payerParty =
      totalAIdr < totalBIdr ? partyAName || 'Pihak A' : partyBName || 'Pihak B';
    const receiverParty =
      totalAIdr < totalBIdr ? partyBName || 'Pihak B' : partyAName || 'Pihak A';

    const vhCount = Math.floor(diffIdr / VOUCHER_HAJI_VALUE_IDR);
    const vhRemainderIdr = diffIdr - vhCount * VOUCHER_HAJI_VALUE_IDR;
    const vhRemainderDirham = vhRemainderIdr / dirhamRate;

    const grossExchangeIdr = Math.max(totalAIdr, totalBIdr);
    const voluntaryInfaqIdr = includeMasjidInfaq ? Math.round(grossExchangeIdr * 0.025) : 0;

    // Sharia compliance evaluation for barter (Muqayadhah)
    const isRibawiSameEqualBlocked =
      commodityClass === 'komoditas_ribawi' && !isBalanced;

    return {
      totalAIdr,
      totalBIdr,
      totalADirham,
      totalBDirham,
      diffIdr,
      diffDirham,
      isBalanced,
      payerParty,
      receiverParty,
      vhCount,
      vhRemainderIdr,
      vhRemainderDirham,
      grossExchangeIdr,
      voluntaryInfaqIdr,
      isRibawiSameEqualBlocked,
    };
  }, [
    itemAQty,
    itemAUnitPriceIdr,
    itemBQty,
    itemBUnitPriceIdr,
    metals.dirhamIdr,
    partyAName,
    partyBName,
    includeMasjidInfaq,
    commodityClass,
  ]);

  const barterHistory = useMemo(() => {
    return transactions
      .filter(
        (tx) =>
          tx.paymentMethod.toLowerCase().includes('barter') ||
          tx.paymentMethod.toLowerCase().includes('islamicitypay') ||
          tx.title.toLowerCase().includes('barter'),
      )
      .slice(0, 6);
  }, [transactions]);

  const locale = language === 'ar' ? 'ar-SA' : language === 'en' ? 'en-US' : 'id-ID';
  const rateTimestamp = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(metals.updatedAt));
    } catch {
      return '-';
    }
  }, [metals.updatedAt, locale]);

  function applyProductToSide(side: 'A' | 'B', productId: string) {
    const found = products.find((p) => p.id === productId);
    if (!found) return;
    if (side === 'A') {
      setItemAName(found.name);
      setItemAUnitPriceIdr(found.priceIdr);
      setItemAQty(1);
    } else {
      setItemBName(found.name);
      setItemBUnitPriceIdr(found.priceIdr);
      setItemBQty(1);
    }
  }

  function handleSwapSides() {
    setPartyAName(partyBName);
    setPartyBName(partyAName);
    setItemAName(itemBName);
    setItemBName(itemAName);
    setItemAQty(itemBQty);
    setItemBQty(itemAQty);
    setItemAUnitPriceIdr(itemBUnitPriceIdr);
    setItemBUnitPriceIdr(itemAUnitPriceIdr);
  }

  async function handleRecordBarterTransaction() {
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!itemAName.trim() || !itemBName.trim()) {
      setSubmitError('Mohon lengkapi nama barang atau jasa pada kedua pihak barter.');
      return;
    }
    if (simulation.grossExchangeIdr < 1000) {
      setSubmitError('Total nilai transaksi barter minimal Rp 1.000.');
      return;
    }
    if (simulation.isRibawiSameEqualBlocked) {
      setSubmitError(
        'Untuk komoditas ribawi sejenis (emas/perak/bahan pangan pokok), nilai tukar wajib setara & tunai (spot) agar terhindar dari Riba Fadhl.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const prevHash = transactions[0]?.blockHash || '0'.repeat(64);
      const txType: TransactionType =
        akad === 'qardhul_hasan' || akad === 'rahn_amanah' ? 'pembiayaan' : 'sale';

      const paymentMethodLabel = (
        simulation.isBalanced
          ? 'IslamicityPay Barter · Imbang'
          : SETTLEMENT_PAYMENT_METHOD[settlementMethod]
      ).slice(0, SCHEMA_LIMITS.PAYMENT_METHOD_MAX);

      const rawTitle = `Barter IslamicityPay: ${itemAName.trim()} ↔ ${itemBName.trim()}`;
      const safeTitle = rawTitle.slice(0, SCHEMA_LIMITS.TX_TITLE_MAX);
      const safeAmountIdr = Math.min(50000000000, Math.max(1000, simulation.grossExchangeIdr));

      const rawMemo = [
        `Pihak A (${partyAName.trim() || 'UKM A'}): ${itemAQty}x ${itemAName.trim()} = Rp ${simulation.totalAIdr.toLocaleString('id-ID')} (${simulation.totalADirham.toFixed(2)} Dirham)`,
        `Pihak B (${partyBName.trim() || 'UKM B'}): ${itemBQty}x ${itemBName.trim()} = Rp ${simulation.totalBIdr.toLocaleString('id-ID')} (${simulation.totalBDirham.toFixed(2)} Dirham)`,
        simulation.isBalanced
          ? 'Penyeimbang: Setara (Muqayadhah Murni)'
          : `Penyeimbang: ${simulation.payerParty} -> ${simulation.receiverParty} Rp ${simulation.diffIdr.toLocaleString('id-ID')} via ${SETTLEMENT_METHOD_LABELS[settlementMethod]}`,
      ].join(' | ');

      let finalMemo = rawMemo.slice(0, SCHEMA_LIMITS.ENCRYPTED_MEMO_MAX);
      if (memoPassphrase.trim()) {
        const encrypted = await encryptAesGcm(rawMemo, memoPassphrase.trim());
        finalMemo = encrypted.slice(0, SCHEMA_LIMITS.ENCRYPTED_MEMO_MAX);
      }

      const sealRes = await fetch('/api/ledger/seal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prevHash,
          type: txType,
          akad,
          title: safeTitle,
          amountIdr: safeAmountIdr,
          currency,
          paymentMethod: paymentMethodLabel,
          sdgGoal,
          createdBy: user?.uid || 'system',
        }),
      });
      const sealed = await sealRes.json();

      await createTransaction({
        type: txType,
        akad,
        title: safeTitle,
        amountIdr: safeAmountIdr,
        currency,
        paymentMethod: paymentMethodLabel,
        sdgGoal,
        prevHash: sealed.prevHash || prevHash,
        blockHash: sealed.blockHash || 'b'.repeat(64),
        status: 'verified',
        encryptedMemo: finalMemo,
      });

      let latestHashForInfaq = sealed.blockHash || 'b'.repeat(64);
      if (includeMasjidInfaq && simulation.voluntaryInfaqIdr >= 1000) {
        const infaqTitle = `Infaq Berkah Barter UKM · ${partyAName.trim() || 'Mitra IBO'}`.slice(
          0,
          SCHEMA_LIMITS.TX_TITLE_MAX,
        );
        const infaqSealRes = await fetch('/api/ledger/seal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prevHash: latestHashForInfaq,
            type: 'donation',
            akad: 'ziswaf',
            title: infaqTitle,
            amountIdr: simulation.voluntaryInfaqIdr,
            currency,
            paymentMethod: 'IslamicityPay Barter · ZISWAF',
            sdgGoal: 'SDG1',
            createdBy: user?.uid || 'system',
          }),
        });
        const infaqSealed = await infaqSealRes.json();
        await createTransaction({
          type: 'donation',
          akad: 'ziswaf',
          title: infaqTitle,
          amountIdr: simulation.voluntaryInfaqIdr,
          currency,
          paymentMethod: 'IslamicityPay Barter · ZISWAF',
          sdgGoal: 'SDG1',
          prevHash: infaqSealed.prevHash || latestHashForInfaq,
          blockHash: infaqSealed.blockHash || 'f'.repeat(64),
          status: 'verified',
          encryptedMemo: `Infaq 2.5% dari barter ${safeTitle}`.slice(0, SCHEMA_LIMITS.ENCRYPTED_MEMO_MAX),
        });
      }

      onNotify(
        'sale',
        'Transaksi Barter IslamicityPay Disegel',
        `${safeTitle} (${formatCurrency(safeAmountIdr, currency)}) berhasil dicatat ke buku besar SHA-256.`,
      );
      setSubmitSuccess(
        `Transaksi muamalah non-tunai "${safeTitle}" berhasil disegel ke buku besar blockchain SHA-256.`,
      );
      setMemoPassphrase('');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Gagal menyimpan transaksi barter ke buku besar.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Kalkulator Simulasi Sistem Barter Cerdas IslamicityPay
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Simulasi pertukaran barang & jasa antar-UKM (Muqayadhah) berbasis satuan riil Dirham Perak, Voucher Haji (VH 500rb), dan pencatatan muamalah non-tunai SHA-256
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowReferenceImg((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {showReferenceImg ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showReferenceImg ? 'Tutup Referensi IslamicityPay' : 'Lihat Referensi IslamicityPay'}
          </button>

          <button
            type="button"
            disabled={loadingRates}
            onClick={() => void fetchRates(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRates ? 'animate-spin' : ''}`} />
            Perbarui Kurs Dirham
          </button>
        </div>
      </div>

      {/* Real-Time Dirham & Voucher Haji Reference Strip */}
      <div className="py-3.5 border-y border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-2">
          <Coins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="font-medium text-slate-800 dark:text-slate-100">
            Standar Nilai Tukar Riil
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            1 Dirham (2.975g Perak) = {formatCurrency(metals.dirhamIdr, currency)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            10 Dirham (29.75g) = {formatCurrency(metals.dirhamIdr * 10, currency)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            1 VH = {formatCurrency(VOUCHER_HAJI_VALUE_IDR, currency)}
          </span>
        </div>
        <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          {metals.source === 'live_spot' ? 'Kurs Spot' : 'Referensi Pasar'} · {rateTimestamp}
        </div>
      </div>

      {/* Optional Embedded IslamicityPay Reference Brochure */}
      {showReferenceImg && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="lg:col-span-5 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-stone-100 dark:bg-slate-800">
            {!refImgFailed ? (
              <img
                src="/assets/aistudio/IslamicityPay_photo_2026-12-06_09-05-59_4cf350cb.jpg"
                alt="Referensi Program IslamicityPay, IBO Network HalalMart, 10 Dirham dan Voucher Haji"
                referrerPolicy="no-referrer"
                onError={() => setRefImgFailed(true)}
                className="w-full h-auto max-h-80 object-contain"
              />
            ) : (
              <div className="p-6 text-center text-xs text-slate-500">
                Referensi Ekosistem IslamicityPay · IBO Network · 10 Dirham = 29.75 gr
              </div>
            )}
          </div>
          <div className="lg:col-span-7 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Prinsip Barter Cerdas & Muamalah Non-Tunai UKM Islamicity 4B
            </h3>
            <p>
              Pelaku UKM HalalMart dan mitra masjid dapat saling menukarkan produk kuliner, busana, bahan baku, atau jasa operasional tanpa bergantung penuh pada uang tunai.
            </p>
            <p>
              Setiap selisih nilai pertukaran dihitung transparan menggunakan acuan berat perak <span className="font-mono font-semibold">1 Dirham = 2.975g</span> atau <span className="font-mono font-semibold">Voucher Belanja Haji (VH Rp 500.000)</span>, lalu disegel otomatis ke buku besar rantai blok SHA-256.
            </p>
          </div>
        </div>
      )}

      {/* Two-Party Barter Input Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-11 gap-6 items-start">
        {/* Pihak A */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pihak A · Penawar Barang / Jasa
            </h3>
            {products.length > 0 && (
              <select
                aria-label="Pilih produk dari katalog untuk Pihak A"
                defaultValue=""
                onChange={(e) => applyProductToSide('A', e.target.value)}
                className="max-w-[170px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs truncate"
              >
                <option value="">Isi dari Katalog UKM...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nama Mitra / UKM A
              </label>
              <input
                value={partyAName}
                maxLength={60}
                onChange={(e) => setPartyAName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                placeholder="Contoh: Dapur Halal TamanKuliner"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Komoditas / Jasa Ditawarkan
              </label>
              <input
                value={itemAName}
                maxLength={70}
                onChange={(e) => setItemAName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                placeholder="Contoh: Paket Katering Kajian"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={itemAQty}
                  onChange={(e) => setItemAQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nilai Satuan (IDR)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={itemAUnitPriceIdr}
                  onChange={(e) => setItemAUnitPriceIdr(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Total Valuasi A</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatCurrency(simulation.totalAIdr, currency)} · {simulation.totalADirham.toFixed(2)} Dirham
              </span>
            </div>
          </div>
        </div>

        {/* Center Swap Button */}
        <div className="lg:col-span-1 flex lg:flex-col items-center justify-center lg:pt-16">
          <button
            type="button"
            onClick={handleSwapSides}
            aria-label="Tukar posisi Pihak A dan Pihak B"
            title="Tukar Pihak A & B"
            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>

        {/* Pihak B */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pihak B · Penerima / Mitra Tukar
            </h3>
            {products.length > 0 && (
              <select
                aria-label="Pilih produk dari katalog untuk Pihak B"
                defaultValue=""
                onChange={(e) => applyProductToSide('B', e.target.value)}
                className="max-w-[170px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs truncate"
              >
                <option value="">Isi dari Katalog UKM...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nama Mitra / UKM B
              </label>
              <input
                value={partyBName}
                maxLength={60}
                onChange={(e) => setPartyBName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                placeholder="Contoh: Distributor Pangan Halal IBO"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Komoditas / Jasa Diterima
              </label>
              <input
                value={itemBName}
                maxLength={70}
                onChange={(e) => setItemBName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                placeholder="Contoh: Beras Organik & Minyak Halal"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={itemBQty}
                  onChange={(e) => setItemBQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nilai Satuan (IDR)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={itemBUnitPriceIdr}
                  onChange={(e) => setItemBUnitPriceIdr(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Total Valuasi B</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatCurrency(simulation.totalBIdr, currency)} · {simulation.totalBDirham.toFixed(2)} Dirham
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Settlement Solver & Muamalah Configuration */}
      <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Nilai Transaksi Barter</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCurrency(simulation.grossExchangeIdr, currency)}
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {(simulation.grossExchangeIdr / Math.max(1, metals.dirhamIdr)).toFixed(2)} Dirham Perak
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Selisih Penyeimbang</p>
            <p
              className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                simulation.isBalanced
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {simulation.isBalanced
                ? 'Impas (0)'
                : formatCurrency(simulation.diffIdr, currency)}
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {simulation.isBalanced
                ? 'Muqayadhah Murni'
                : `${simulation.diffDirham.toFixed(2)} Dirham (${simulation.payerParty})`}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Kombinasi Voucher Haji (VH)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {simulation.vhCount}x VH 500rb
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Sisa: {simulation.vhRemainderDirham.toFixed(2)} Dirham ({formatCurrency(simulation.vhRemainderIdr, currency)})
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Validasi Kepatuhan Syariah</p>
            <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
              {simulation.isRibawiSameEqualBlocked ? (
                <span className="text-rose-600 dark:text-rose-400">
                  Wajib Setara (Anti Riba Fadhl)
                </span>
              ) : (
                <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Sah Secara Muamalah
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {simulation.isBalanced
                ? 'Pertukaran setara bebas gharar'
                : `Penutup selisih via ${SETTLEMENT_METHOD_LABELS[settlementMethod]}`}
            </p>
          </div>
        </div>

        {/* Controls for Recording Non-Cash Muamalah */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Klasifikasi Barang Tukar
            </label>
            <select
              value={commodityClass}
              onChange={(e) => setCommodityClass(e.target.value as CommodityClass)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="berbeda_jenis">Berbeda Jenis (Bebas Selisih Halalan)</option>
              <option value="sejenis_non_ribawi">Sejenis Non-Ribawi (Jasa/Busana)</option>
              <option value="komoditas_ribawi">Komoditas Ribawi Sejenis (Wajib Setara)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Penyeimbang Selisih Non-Tunai
            </label>
            <select
              value={settlementMethod}
              disabled={simulation.isBalanced}
              onChange={(e) => setSettlementMethod(e.target.value as SettlementMethod)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs disabled:opacity-50"
            >
              <option value="dirham">Saldo Dirham Perak (2.975g)</option>
              <option value="voucher_haji">Voucher Belanja Haji (VH 500rb)</option>
              <option value="islamicity_pay">Dompet IslamicityPay</option>
              <option value="qardhul_hasan">Qardhul Hasan (Tangguh 0%)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Akad Muamalah
            </label>
            <select
              value={akad}
              onChange={(e) => setAkad(e.target.value as AkadType)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="murabahah">Murabahah / Muqayadhah</option>
              <option value="wakalah">Wakalah (Perantara IBO)</option>
              <option value="mudharabah">Mudharabah (Konsinyasi Stok)</option>
              <option value="qardhul_hasan">Qardhul Hasan (Kebajikan)</option>
              <option value="rahn_amanah">Rahn Amanah (Agunan VH)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Sasaran SDGs
            </label>
            <select
              value={sdgGoal}
              onChange={(e) => setSdgGoal(e.target.value as SdgGoal)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="SDG8">SDG 8 · UMKM & Ekonomi Lokal</option>
              <option value="SDG12">SDG 12 · Sirkular & Nol Limbah</option>
              <option value="SDG10">SDG 10 · Pembiayaan Inklusif</option>
              <option value="SDG1">SDG 1 · Pemberdayaan Umat</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Sandi Enkripsi Memo (Opsional)
            </label>
            <input
              type="password"
              value={memoPassphrase}
              onChange={(e) => setMemoPassphrase(e.target.value)}
              placeholder="Kosongkan untuk memo standar"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
        </div>

        {/* Action & Optional Mosque Infaq Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeMasjidInfaq}
              onChange={(e) => setIncludeMasjidInfaq(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-emerald-700 focus:ring-emerald-600"
            />
            <span>
              Sertakan Infaq Berkah Masjid 2.5% ({formatCurrency(Math.round(simulation.grossExchangeIdr * 0.025), currency)})
            </span>
          </label>

          <button
            type="button"
            disabled={submitting || simulation.isRibawiSameEqualBlocked}
            onClick={() => void handleRecordBarterTransaction()}
            className="px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Scale className="w-4 h-4" />
            {submitting ? 'Menyegel Blok SHA-256...' : 'Catat Transaksi Barter Non-Tunai'}
          </button>
        </div>

        {submitError && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {submitError}
          </div>
        )}

        {submitSuccess && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{submitSuccess}</span>
          </div>
        )}
      </div>

      {/* Recorded Non-Cash Muamalah & Barter History */}
      <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Riwayat Transaksi Muamalah Non-Tunai & Barter IslamicityPay
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {barterHistory.length} entri tercatat
          </span>
        </div>

        {barterHistory.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
            Belum ada transaksi barter IslamicityPay tercatat. Gunakan simulasi di atas lalu klik &ldquo;Catat Transaksi Barter Non-Tunai&rdquo; untuk menyegel ke buku besar.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-4 font-medium">Pertukaran & Akad</th>
                  <th className="py-2 px-4 font-medium">Kanal IslamicityPay</th>
                  <th className="py-2 px-4 font-medium">Hash SHA-256</th>
                  <th className="py-2 pl-4 text-right font-medium">Valuasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {barterHistory.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 pr-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {tx.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span className="capitalize">{tx.akad.replace('_', ' ')}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tx.sdgGoal}</span>
                        {tx.encryptedMemo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <Lock className="w-2.5 h-2.5" /> Memo Tercatat
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {tx.paymentMethod}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                      #{tx.blockHash.slice(0, 12)}…
                    </td>
                    <td className="py-2.5 pl-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(tx.amountIdr, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
