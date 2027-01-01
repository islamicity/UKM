import { useCallback, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Minus,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { TRANSLATIONS } from '../i18n/translations';
import type {
  CurrencyCode,
  LanguageCode,
  ProductCategory,
  ProductItem,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';
import { TAMANKULINER_OFFICIAL_QRIS } from '../utils/qrisEmv';
import { MarketplaceQrisManager } from './MarketplaceQrisManager';
import { QrisPaymentModal, type GatewaySession } from './QrisPaymentModal';

interface MarketplaceViewProps {
  language: LanguageCode;
  currency: CurrencyCode;
  onNotify: (category: 'sale' | 'stock', title: string, body: string) => void;
}

const CATEGORY_IMAGE_MAP: Record<ProductCategory, string | null> = {
  dirham: '/src/assets/images/product_dirham_coin_1797135247349.jpg',
  kuliner: '/src/assets/images/product_halal_kuliner_1797135247998.jpg',
  busana: '/src/assets/images/product_busana_syariah_1797135247146.jpg',
  kesehatan: null,
  jasa: null,
};

export function MarketplaceView({ language, currency, onNotify }: MarketplaceViewProps) {
  const {
    user,
    products,
    transactions,
    qrisProfiles,
    isAdmin,
    createProduct,
    adjustProductStock,
    deleteProduct,
    createTransaction,
  } = useFirebase();

  const t = TRANSLATIONS[language];
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showQrisManager, setShowQrisManager] = useState(false);
  const [selectedQrisId, setSelectedQrisId] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [checkoutMethod, setCheckoutMethod] = useState('QRIS Syariah');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [cart, setCart] = useState<Record<string, number>>({});
  const [activeGatewaySession, setActiveGatewaySession] = useState<GatewaySession | null>(null);
  const [gatewayModalOpen, setGatewayModalOpen] = useState(false);
  const [pendingItems, setPendingItems] = useState<{ product: ProductItem; qty: number }[]>([]);

  // Add Product Form State
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<ProductCategory>('kuliner');
  const [priceIdr, setPriceIdr] = useState('125000');
  const [stock, setStock] = useState('25');
  const [minStock, setMinStock] = useState('5');
  const [halalCertNo, setHalalCertNo] = useState('ID3111000294812025');
  const [submitting, setSubmitting] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.halalCertNo.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, searchQuery]);

  const cartEntries = useMemo(() => {
    return Object.entries(cart)
      .map(([id, qty]) => {
        const product = products.find((p) => p.id === id);
        return product && qty > 0 ? { product, qty: Math.min(qty, product.stock) } : null;
      })
      .filter((x): x is { product: ProductItem; qty: number } => Boolean(x));
  }, [cart, products]);

  const cartTotalIdr = useMemo(
    () => cartEntries.reduce((sum, item) => sum + item.product.priceIdr * item.qty, 0),
    [cartEntries],
  );

  function addToCart(product: ProductItem) {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const current = prev[product.id] ?? 0;
      if (current >= product.stock) return prev;
      return { ...prev, [product.id]: current + 1 };
    });
  }

  function updateCartQty(productId: string, delta: number) {
    const product = products.find((p) => p.id === productId);
    setCart((prev) => {
      const next = Math.max(0, (prev[productId] ?? 0) + delta);
      const capped = product ? Math.min(next, product.stock) : next;
      if (capped === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: capped };
    });
  }

  async function handleAddProduct(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !sku.trim()) return;
    setSubmitting(true);
    try {
      await createProduct({
        name,
        sku,
        category,
        priceIdr: Number(priceIdr) || 0,
        stock: Number(stock) || 0,
        minStock: Number(minStock) || 0,
        halalCertNo,
        syncChannels: ['HalalMart IBO', 'Tokopedia Halal', 'Shopee Barokah'],
      });
      setName('');
      setSku('');
      setShowAddForm(false);
    } finally {
      setSubmitting(false);
    }
  }

  const activeQrisProfiles = useMemo(
    () => qrisProfiles.filter((q) => q.status === 'active'),
    [qrisProfiles],
  );

  function resolveStorefrontQris(items: { product: ProductItem; qty: number }[]) {
    if (activeQrisProfiles.length === 0) return TAMANKULINER_OFFICIAL_QRIS;
    if (selectedQrisId) {
      const explicit = activeQrisProfiles.find((q) => q.id === selectedQrisId);
      if (explicit) return explicit;
    }
    const primaryCat = items[0]?.product.category;
    if (primaryCat) {
      const catMatch = activeQrisProfiles.find((q) => q.category === primaryCat);
      if (catMatch) return catMatch;
    }
    return (
      activeQrisProfiles.find((q) => q.isDefault) ||
      activeQrisProfiles.find((q) => q.category === 'all') ||
      activeQrisProfiles[0]
    );
  }

  async function startGatewayCheckout(
    items: { product: ProductItem; qty: number }[],
    channel: string,
  ) {
    if (items.length === 0) return;
    const totalIdr = items.reduce((sum, item) => sum + item.product.priceIdr * item.qty, 0);
    const title =
      items.length === 1
        ? `Checkout UMKM: ${items[0].product.name} (${items[0].qty}x)`
        : `Checkout ${items.length} Produk UMKM HalalMart`;
    const prevHash = transactions[0]?.blockHash || '0'.repeat(64);
    const matchedQris = resolveStorefrontQris(items);

    const res = await fetch('/api/payments/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'checkout',
        title,
        akad: 'murabahah',
        txType: 'sale',
        amountIdr: totalIdr,
        currency,
        channel,
        sdgGoal: 'SDG8',
        prevHash,
        createdBy: user?.uid || 'system',
        customQris: matchedQris
          ? {
              profileId: matchedQris.id,
              storefrontName: matchedQris.storefrontName,
              merchantName: matchedQris.merchantName,
              nmid: matchedQris.nmid,
              city: matchedQris.city,
              baseQrisPayload: matchedQris.qrisPayload,
            }
          : undefined,
      }),
    });
    const session = (await res.json()) as GatewaySession;
    if (res.ok) {
      setPendingItems(items);
      setActiveGatewaySession(session);
      setGatewayModalOpen(true);
    }
  }

  const handleGatewaySettled = useCallback(
    async (session: GatewaySession) => {
      await createTransaction({
        type: 'sale',
        akad: 'murabahah',
        title: session.title,
        amountIdr: session.amountIdr,
        currency,
        paymentMethod: session.channel,
        sdgGoal: 'SDG8',
        prevHash: session.prevHash,
        blockHash: session.blockHash || 'b'.repeat(64),
        status: 'verified',
        encryptedMemo: `Ref: ${session.settlementRef ?? session.paymentId}`.slice(0, 600),
      });

      for (const item of pendingItems) {
        const nextStock = Math.max(0, item.product.stock - item.qty);
        await adjustProductStock(item.product.id, nextStock);
        if (nextStock <= item.product.minStock) {
          onNotify(
            'stock',
            'Peringatan Stok Menipis',
            `SKU ${item.product.sku} tersisa ${nextStock} unit (batas minimum ${item.product.minStock}).`,
          );
        }
      }

      onNotify(
        'sale',
        'Pembayaran QRIS / Syariah Lunas',
        `${session.title} (${formatCurrency(session.amountIdr, currency)}) via ${session.channel}.`,
      );
      setCart({});
    },
    [adjustProductStock, createTransaction, currency, onNotify, pendingItems],
  );

  async function handleCrossPlatformSync(channel: string) {
    const res = await fetch('/api/integrations/sync-channel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, skuCount: products.length }),
    });
    const data = await res.json();
    if (res.ok) {
      setSyncMessage(
        `${data.channel}: ${data.syncedSkus} SKU tersinkron (${data.receiptId})`,
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Toolbar & Cross-Platform E-Commerce Sync */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Marketplace Halal & Manajemen Inventaris Real-Time
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sinkronisasi e-commerce lintas kanal · Pembayaran BSI VA, Bank Muamalat, QRIS Syariah, & Dirham
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Kanal Pembayaran POS"
              value={checkoutMethod}
              onChange={(e) => setCheckoutMethod(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="QRIS Syariah">POS: QRIS Syariah</option>
              <option value="BSI Virtual Account">POS: BSI Virtual Account</option>
              <option value="Bank Muamalat">POS: Bank Muamalat</option>
              <option value="Voucher Belanja Haji (VH)">POS: Voucher Haji (VH)</option>
              <option value="Saldo Dirham">POS: Saldo Dirham (2.975g)</option>
            </select>

            {activeQrisProfiles.length > 0 && (
              <select
                aria-label="Pilih QRIS Etalase UMKM"
                value={selectedQrisId ?? ''}
                onChange={(e) => setSelectedQrisId(e.target.value || null)}
                className="max-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 truncate"
              >
                <option value="">QRIS Etalase: Otomatis</option>
                {activeQrisProfiles.map((q) => (
                  <option key={q.id} value={q.id}>
                    QRIS: {q.storefrontName}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowQrisManager((prev) => !prev)}
              className={`px-3.5 py-2 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                showQrisManager
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <QrCode className="w-4 h-4 text-emerald-600" />
              {activeQrisProfiles.length > 0
                ? `Multi-QRIS Etalase (${activeQrisProfiles.length})`
                : 'QRIS TamanKuliner'}
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Tambah Produk UMKM
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">Sinkronisasi Kanal:</span>
            {['HalalMart IBO', 'Tokopedia Halal', 'Shopee Barokah'].map((channel) => (
              <button
                key={channel}
                type="button"
                onClick={() => handleCrossPlatformSync(channel)}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3 text-emerald-600" />
                {channel}
              </button>
            ))}
          </div>
          {syncMessage && (
            <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
              {syncMessage}
            </span>
          )}
        </div>

        {/* Active Halal Cart Bar */}
        {cartEntries.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Keranjang Checkout ({cartEntries.reduce((s, e) => s + e.qty, 0)} item):
              </span>
              {cartEntries.map(({ product, qty }) => (
                <span
                  key={product.id}
                  className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
                >
                  <span>{product.name}</span>
                  <button
                    type="button"
                    aria-label={`Kurangi ${product.name}`}
                    onClick={() => updateCartQty(product.id, -1)}
                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono"
                  >
                    -
                  </button>
                  <span className="font-mono tabular-nums">{qty}</span>
                  <button
                    type="button"
                    aria-label={`Tambah ${product.name}`}
                    onClick={() => updateCartQty(product.id, 1)}
                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono"
                  >
                    +
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(cartTotalIdr, currency)}
              </span>
              <button
                type="button"
                onClick={() => void startGatewayCheckout(cartEntries, checkoutMethod)}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <QrCode className="w-4 h-4" />
                Bayar QRIS / Gateway
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Multi-QRIS Storefront Manager */}
      {showQrisManager && (
        <MarketplaceQrisManager
          currency={currency}
          selectedProfileId={selectedQrisId}
          onSelectProfile={setSelectedQrisId}
          onNotify={onNotify}
        />
      )}

      {/* Add Product Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddProduct}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Registrasi SKU Produk Halal UMKM
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nama Produk
              </label>
              <input
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Madu Hutan Syariah 500ml"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Kode SKU (Huruf Kapital)
              </label>
              <input
                required
                maxLength={40}
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="UKM-MADU-01"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="kuliner">Kuliner Halal</option>
                <option value="busana">Busana Syariah</option>
                <option value="dirham">Dinar & Dirham</option>
                <option value="kesehatan">Herbal & Kesehatan</option>
                <option value="jasa">Jasa & Travel Haji</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Harga (IDR)
              </label>
              <input
                type="number"
                min={0}
                required
                value={priceIdr}
                onChange={(e) => setPriceIdr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Stok Awal & Batas Minimum
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  required
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  required
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                No. Sertifikat Halal MUI / BPJPH
              </label>
              <input
                required
                maxLength={60}
                value={halalCertNo}
                onChange={(e) => setHalalCertNo(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* Search & Segmented Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama produk, SKU, atau nomor sertifikat halal..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'dirham', label: 'Dirham' },
              { id: 'kuliner', label: 'Kuliner' },
              { id: 'busana', label: 'Busana' },
              { id: 'kesehatan', label: 'Kesehatan' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === tab.id
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.noData}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredProducts.map((product) => {
            const imgSrc = CATEGORY_IMAGE_MAP[product.category];
            const showImg = imgSrc && !failedImages[product.id];
            const isLowStock = product.stock <= product.minStock;
            const canDelete = isAdmin || product.ownerId === user?.uid;

            return (
              <article
                key={product.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[4/3] bg-stone-100 dark:bg-slate-800 relative overflow-hidden">
                    {showImg ? (
                      <img
                        src={imgSrc}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-stone-100 to-stone-200 dark:from-slate-800 dark:to-slate-900">
                        <Package className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mb-2" />
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {product.sku}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{product.sku}</span>
                      <span aria-hidden="true">·</span>
                      <span>Halal {product.halalCertNo}</span>
                    </div>

                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {product.name}
                    </h3>

                    <div className="flex items-baseline justify-between gap-2 pt-1">
                      <span className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(product.priceIdr, currency)}
                      </span>
                      <span
                        className={`text-xs font-medium tabular-nums inline-flex items-center gap-1 ${
                          isLowStock
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isLowStock && <AlertTriangle className="w-3.5 h-3.5" />}
                        Stok: {product.stock}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Kanal: {product.syncChannels.join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                    <button
                      type="button"
                      aria-label="Kurangi stok"
                      onClick={() => adjustProductStock(product.id, Math.max(0, product.stock - 1))}
                      className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2.5 text-xs font-mono tabular-nums">
                      {product.stock}
                    </span>
                    <button
                      type="button"
                      aria-label="Tambah stok"
                      onClick={() => adjustProductStock(product.id, product.stock + 1)}
                      className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {canDelete && (
                      <button
                        type="button"
                        aria-label="Hapus produk"
                        onClick={() => deleteProduct(product.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={product.stock <= 0}
                      onClick={() => addToCart(product)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      Keranjang
                    </button>
                    <button
                      type="button"
                      disabled={product.stock <= 0}
                      onClick={() => void startGatewayCheckout([{ product, qty: 1 }], checkoutMethod)}
                      className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Bayar QRIS
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <QrisPaymentModal
        open={gatewayModalOpen}
        session={activeGatewaySession}
        currency={currency}
        onSwitchChannel={(channel) => {
          setCheckoutMethod(channel);
          void startGatewayCheckout(pendingItems, channel);
        }}
        onSettled={handleGatewaySettled}
        onClose={() => setGatewayModalOpen(false)}
      />
    </div>
  );
}
