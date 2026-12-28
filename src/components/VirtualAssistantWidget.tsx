import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpenCheck,
  Bot,
  CornerDownLeft,
  Landmark,
  Layers,
  Loader2,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  RotateCcw,
  Send,
  Square,
  Store,
  Volume2,
  X,
} from 'lucide-react';
import type {
  BackupRecord,
  CommunityEvent,
  CurrencyCode,
  JamaahMember,
  LanguageCode,
  LedgerTransaction,
  ProductItem,
  RecurringInfaqPlan,
  StoreQrisProfile,
  UserProfile,
  VirtualAssistantAction,
  VirtualAssistantContextSnapshot,
  VirtualAssistantMessage,
  VirtualAssistantMode,
  VirtualAssistantResponse,
  WorkspaceTab,
} from '../types/islamicity';
import { formatCurrency } from '../utils/currency';

interface VirtualAssistantWidgetProps {
  language: LanguageCode;
  currency: CurrencyCode;
  activeTab: WorkspaceTab;
  userProfile: UserProfile | null;
  products: ProductItem[];
  transactions: LedgerTransaction[];
  jamaahList: JamaahMember[];
  events: CommunityEvent[];
  recurringPlans: RecurringInfaqPlan[];
  qrisProfiles: StoreQrisProfile[];
  teamUsers: UserProfile[];
  backups: BackupRecord[];
  onNavigate: (tab: WorkspaceTab) => void;
}

const STORAGE_KEY = 'islamicity_va_history_v1';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const COPY: Record<
  LanguageCode,
  {
    launcher: string;
    title: string;
    subtitle: string;
    greeting: string;
    greetingSub: string;
    reset: string;
    expand: string;
    collapse: string;
    close: string;
    thinking: string;
    placeholder: string;
    send: string;
    listen: string;
    loadingAudio: string;
    pause: string;
    resume: string;
    stop: string;
    voiceStart: string;
    voiceStop: string;
    voiceListening: string;
    modes: Record<VirtualAssistantMode, string>;
    starters: Record<VirtualAssistantMode, string[]>;
    tabLabels: Record<WorkspaceTab, string>;
    contextKas: string;
    contextSku: string;
    contextLow: string;
    contextQris: string;
    contextJamaah: string;
    navigatedPrefix: string;
  }
> = {
  id: {
    launcher: 'Asisten Cerdas',
    title: 'Virtual Assistant Cerdas',
    subtitle: 'UKM Islamicity 4B · Terhubung ke data langsung',
    greeting: 'Assalamu’alaikum! Ada yang bisa saya bantu hari ini?',
    greetingSub:
      'Saya membaca ringkasan live kas masjid, stok halal, multi-QRIS etalase, agenda kajian, serta ZISWAF untuk memberi saran praktis dan membuka modul yang Anda butuhkan.',
    reset: 'Sesi Baru',
    expand: 'Perlebar panel',
    collapse: 'Perkecil panel',
    close: 'Tutup asisten',
    thinking: 'Menyusun jawaban dari data terbaru...',
    placeholder: 'Tanya soal stok, arus kas, barter IslamicityPay, QRIS, atau syariah...',
    send: 'Kirim',
    listen: 'Dengarkan',
    loadingAudio: 'Menyiapkan suara...',
    pause: 'Jeda',
    resume: 'Lanjutkan',
    stop: 'Hentikan',
    voiceStart: 'Bicara lewat mikrofon',
    voiceStop: 'Hentikan dikte suara',
    voiceListening: 'Mendengarkan suara Anda...',
    modes: {
      terpadu: 'Terpadu',
      bisnis_ukm: 'Bisnis UKM',
      keuangan_barter: 'Keuangan & Barter',
      syariah_komunitas: 'Syariah & Jamaah',
    },
    starters: {
      terpadu: [
        'Ringkas kondisi kas, omzet UMKM, stok menipis, dan agenda terdekat saat ini.',
        'Apa 3 langkah prioritas minggu ini untuk meningkatkan ekonomi umat di UKM Islamicity 4B?',
        'Pandu saya cara menggunakan fitur baru multi-QRIS etalase dan barter non-tunai.',
      ],
      bisnis_ukm: [
        'Produk halal mana saja yang stoknya menipis dan perlu segera restok?',
        'Bagaimana strategi bundling & harga halal agar omzet Marketplace naik tanpa melanggar etika syariah?',
        'Evaluasi kesiapan profil multi-QRIS dinamis di setiap etalase toko saya.',
      ],
      keuangan_barter: [
        'Bagaimana perbandingan dana ZISWAF, omzet niaga, dan total kas saat ini?',
        'Jelaskan simulasi barter cerdas IslamicityPay dan pencatatannya di buku besar SHA-256.',
        'Cek status rencana autodebit infaq bulanan yang aktif dan saran optimalisasinya.',
      ],
      syariah_komunitas: [
        'Evaluasi dampak program SDG 1, 8, 10, dan 12 dari data transaksi terkini.',
        'Agenda kajian atau bakti sosial mana yang kuotanya masih tersedia dan perlu dipromosikan?',
        'Rekomendasi akad syariah untuk pembiayaan modal kerja UMKM jamaah tanpa riba.',
      ],
    },
    tabLabels: {
      overview: 'Dasbor Eksekutif',
      marketplace: 'Marketplace & Stok',
      finance: 'Keuangan & Blockchain',
      community: 'Jamaah & CRM',
      team: 'Karyawan & RBAC',
      security: 'Keamanan & Cadangan',
    },
    contextKas: 'Kas',
    contextSku: 'SKU',
    contextLow: 'menipis',
    contextQris: 'QRIS aktif',
    contextJamaah: 'Jamaah',
    navigatedPrefix: 'Membuka tab',
  },
  en: {
    launcher: 'Smart Assistant',
    title: 'Smart Virtual Assistant',
    subtitle: 'UKM Islamicity 4B · Connected to live workspace data',
    greeting: 'Assalamu’alaikum! How can I assist you today?',
    greetingSub:
      'I read your live mosque treasury, halal inventory, multi-QRIS storefronts, ZISWAF records, and community events to provide grounded advice and direct shortcuts.',
    reset: 'New Chat',
    expand: 'Expand panel',
    collapse: 'Compact panel',
    close: 'Close assistant',
    thinking: 'Preparing grounded guidance...',
    placeholder: 'Ask about inventory, cashflow, IslamicityPay barter, QRIS, or Sharia...',
    send: 'Send',
    listen: 'Listen',
    loadingAudio: 'Preparing audio...',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop',
    voiceStart: 'Speak using microphone',
    voiceStop: 'Stop voice input',
    voiceListening: 'Listening to your voice...',
    modes: {
      terpadu: 'Unified',
      bisnis_ukm: 'Halal MSME',
      keuangan_barter: 'Finance & Barter',
      syariah_komunitas: 'Sharia & Community',
    },
    starters: {
      terpadu: [
        'Summarize our current treasury, MSME revenue, low-stock alerts, and upcoming events.',
        'What are the top 3 priorities this week for UKM Islamicity 4B?',
        'Guide me through using multi-QRIS storefronts and IslamicityPay barter.',
      ],
      bisnis_ukm: [
        'Which halal products are running low on stock and need restocking?',
        'Suggest Sharia-ethical pricing and bundling tactics to grow Marketplace sales.',
        'Review our active multi-QRIS storefront setup for checkout readiness.',
      ],
      keuangan_barter: [
        'Compare ZISWAF funds, commercial revenue, and total treasury balance.',
        'Explain how IslamicityPay barter simulation works and records to the SHA-256 ledger.',
        'Review our active monthly recurring infaq plans and suggestions.',
      ],
      syariah_komunitas: [
        'Evaluate our SDG 1, 8, 10, and 12 allocation based on current transactions.',
        'Which upcoming mosque events still have seat capacity to promote?',
        'Which riba-free Sharia contract suits micro-business working capital best?',
      ],
    },
    tabLabels: {
      overview: 'Executive Dashboard',
      marketplace: 'Marketplace & Stock',
      finance: 'Finance & Blockchain',
      community: 'Jamaah & CRM',
      team: 'Staff & RBAC',
      security: 'Security & Backups',
    },
    contextKas: 'Treasury',
    contextSku: 'SKU',
    contextLow: 'low',
    contextQris: 'QRIS active',
    contextJamaah: 'Members',
    navigatedPrefix: 'Opened',
  },
  ar: {
    launcher: 'المساعد الذكي',
    title: 'المساعد الافتراضي الذكي',
    subtitle: 'UKM إسلاميسيتي 4B · متصل بالبيانات المباشرة',
    greeting: 'السلام عليكم! كيف يمكنني مساعدتك اليوم؟',
    greetingSub:
      'أقرأ ملخصاً مباشراً لصندوق المسجد والمخزون الحلال ونقاط QRIS وأنشطة الجماعة والزكاة لتقديم نصائح عملية وفتح الأقسام مباشرة.',
    reset: 'جلسة جديدة',
    expand: 'توسيع اللوحة',
    collapse: 'تصغير اللوحة',
    close: 'إغلاق المساعد',
    thinking: 'جارٍ إعداد الإجابة من البيانات المباشرة...',
    placeholder: 'اسأل عن المخزون أو المالية أو المقايضة أو QRIS أو الشريعة...',
    send: 'إرسال',
    listen: 'استماع',
    loadingAudio: 'جارٍ تحضير الصوت...',
    pause: 'إيقاف مؤقت',
    resume: 'استئناف',
    stop: 'إيقاف',
    voiceStart: 'التحدث عبر الميكروفون',
    voiceStop: 'إيقاف الإملاء الصوتي',
    voiceListening: 'جارٍ الاستماع...',
    modes: {
      terpadu: 'شامل',
      bisnis_ukm: 'المشاريع الحلال',
      keuangan_barter: 'المالية والمقايضة',
      syariah_komunitas: 'الشريعة والجماعة',
    },
    starters: {
      terpadu: [
        'لخّص وضع الصندوق والمبيعات والمنتجات منخفضة المخزون والفعاليات القادمة.',
        'ما أهم 3 أولويات هذا الأسبوع لتطوير منظومة UKM إسلاميسيتي 4B؟',
        'اشرح كيفية استخدام ميزة تعدد QRIS والمقايضة الذكية.',
      ],
      bisnis_ukm: [
        'أي المنتجات الحلال اقتربت من النفاد وتحتاج لإعادة تزويد؟',
        'اقترح أفكار عروض وتسعير شرعية لزيادة مبيعات السوق الحلال.',
        'راجع جاهزية ملفات QRIS النشطة لمتاجرنا.',
      ],
      keuangan_barter: [
        'قارن بين أموال الزكاة والوقف ومبيعات السوق وإجمالي الصندوق.',
        'اشرح كيف تعمل المقايضة الذكية في IslamicityPay وتوثيقها في البلوكشين.',
        'راجع خطط التبرع الشهري التلقائي النشطة.',
      ],
      syariah_komunitas: [
        'قيّم توزيع أهداف التنمية المستدامة من خلال المعاملات الحالية.',
        'ما الفعاليات القادمة التي لا تزال بها مقاعد متاحة؟',
        'ما أنسب عقد شرعي لتمويل المشاريع الصغيرة بدون ربا؟',
      ],
    },
    tabLabels: {
      overview: 'لوحة القيادة',
      marketplace: 'السوق والمخزون',
      finance: 'المالية والبلوكشين',
      community: 'الجماعة والعملاء',
      team: 'الفريق والصلاحيات',
      security: 'الأمان والنسخ',
    },
    contextKas: 'الصندوق',
    contextSku: 'منتج',
    contextLow: 'منخفض',
    contextQris: 'QRIS نشط',
    contextJamaah: 'عضو',
    navigatedPrefix: 'تم فتح',
  },
};

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function renderFormattedReply(text: string) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 ps-1">
              <span aria-hidden="true" className="text-emerald-600 dark:text-emerald-400 font-semibold leading-5">
                ·
              </span>
              <span className="flex-1">{bulletMatch[1]}</span>
            </div>
          );
        }
        return <p key={idx}>{line}</p>;
      })}
    </div>
  );
}

export function VirtualAssistantWidget({
  language,
  currency,
  activeTab,
  userProfile,
  products,
  transactions,
  jamaahList,
  events,
  recurringPlans,
  qrisProfiles,
  teamUsers,
  backups,
  onNavigate,
}: VirtualAssistantWidgetProps) {
  const copy = COPY[language];
  const isRtl = language === 'ar';

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<VirtualAssistantMode>('terpadu');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [messages, setMessages] = useState<VirtualAssistantMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed.slice(-30) : [];
    } catch {
      return [];
    }
  });

  // TTS state
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.9 | 1 | 1.15>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Record<string, string>>({});

  // Speech-to-Text (dictation) state
  const [speechSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Persist session messages
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  // Auto-scroll when opening or receiving new message
  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length, loading]);

  // Focus composer when opened
  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => textareaRef.current?.focus(), 120);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Cleanup audio & speech recognition on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      Object.values(audioCacheRef.current).forEach((url) => URL.revokeObjectURL(url));
      audioCacheRef.current = {};
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  // Build live non-PII ecosystem snapshot
  const snapshot = useMemo<VirtualAssistantContextSnapshot>(() => {
    let totalKasIdr = 0;
    let totalOmzetIdr = 0;
    let totalZiswafIdr = 0;
    let verifiedTxCount = 0;
    let pendingTxCount = 0;
    const sdgTotals = { SDG1: 0, SDG8: 0, SDG10: 0, SDG12: 0 };

    for (const tx of transactions) {
      if (tx.type === 'expense') totalKasIdr -= tx.amountIdr;
      else totalKasIdr += tx.amountIdr;

      if (tx.type === 'sale' || tx.type === 'pembiayaan') totalOmzetIdr += tx.amountIdr;
      if (tx.type === 'donation' || tx.type === 'zakat' || tx.type === 'wakaf') {
        totalZiswafIdr += tx.amountIdr;
      }
      if (tx.status === 'verified') verifiedTxCount += 1;
      else pendingTxCount += 1;
      if (tx.sdgGoal in sdgTotals) {
        sdgTotals[tx.sdgGoal] += tx.amountIdr;
      }
    }

    const activeRecurring = recurringPlans.filter((p) => p.status === 'active');
    const monthlyRecurringTotalIdr = activeRecurring.reduce((sum, p) => sum + (p.amountIdr || 0), 0);

    const lowStockItems = products
      .filter((p) => p.stock <= p.minStock)
      .slice(0, 8)
      .map((p) => ({ name: p.name, sku: p.sku, stock: p.stock, minStock: p.minStock }));

    const totalStockUnits = products.reduce((sum, p) => sum + (p.stock || 0), 0);
    const activeQris = qrisProfiles.filter((q) => q.status === 'active');
    const defaultQris = activeQris.find((q) => q.isDefault) ?? activeQris[0] ?? null;

    const segmentCounts = { jamaah: 0, muzakki: 0, mustahik: 0, pelanggan_ukm: 0 };
    for (const member of jamaahList) {
      if (member.segment in segmentCounts) {
        segmentCounts[member.segment] += 1;
      }
    }

    return {
      activeTab,
      userRole: userProfile?.role ?? 'jamaah',
      displayName: userProfile?.displayName ?? 'Pengguna',
      currency,
      finance: {
        totalKasIdr,
        totalOmzetIdr,
        totalZiswafIdr,
        verifiedTxCount,
        pendingTxCount,
        sdgTotals,
        activeRecurringCount: activeRecurring.length,
        monthlyRecurringTotalIdr,
        recentTransactions: transactions.slice(0, 6).map((tx) => ({
          title: tx.title,
          type: tx.type,
          akad: tx.akad,
          amountIdr: tx.amountIdr,
          status: tx.status,
        })),
      },
      marketplace: {
        productCount: products.length,
        totalStockUnits,
        lowStockItems,
        topProducts: products.slice(0, 8).map((p) => ({
          name: p.name,
          sku: p.sku,
          category: p.category,
          priceIdr: p.priceIdr,
          stock: p.stock,
        })),
        activeQrisCount: activeQris.length,
        defaultQrisName: defaultQris?.storefrontName ?? null,
        qrisStorefronts: activeQris.slice(0, 8).map((q) => ({
          storefrontName: q.storefrontName,
          category: q.category,
          isDefault: q.isDefault,
        })),
      },
      community: {
        totalJamaah: jamaahList.length,
        segmentCounts,
        upcomingEvents: events.slice(0, 6).map((ev) => ({
          title: ev.title,
          category: ev.category,
          scheduledAt: ev.scheduledAt,
          location: ev.location,
          registeredCount: ev.registeredCount ?? 0,
          capacity: ev.capacity ?? 100,
        })),
      },
      governance: {
        teamCount: teamUsers.length,
        backupCount: backups.length,
      },
    };
  }, [
    activeTab,
    userProfile,
    currency,
    products,
    transactions,
    jamaahList,
    events,
    recurringPlans,
    qrisProfiles,
    teamUsers,
    backups,
  ]);

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setActiveAudioId(null);
    setIsAudioPlaying(false);
  }

  function resetSession() {
    stopAudio();
    Object.values(audioCacheRef.current).forEach((url) => URL.revokeObjectURL(url));
    audioCacheRef.current = {};
    setMessages([]);
    setError(null);
    setStatusNotice(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  async function handleToggleTts(msg: VirtualAssistantMessage) {
    setError(null);

    if (activeAudioId === msg.id && audioRef.current) {
      if (isAudioPlaying) {
        audioRef.current.pause();
        setIsAudioPlaying(false);
      } else {
        audioRef.current.playbackRate = playbackRate;
        await audioRef.current.play();
        setIsAudioPlaying(true);
      }
      return;
    }

    stopAudio();

    let url = audioCacheRef.current[msg.id];
    if (!url) {
      setTtsLoadingId(msg.id);
      try {
        const res = await fetch('/api/ai/syariah-tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language, text: msg.text.slice(0, 3500) }),
        });
        const data = await res.json();
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Gagal menyiapkan suara asisten.');
        }
        url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
        audioCacheRef.current[msg.id] = url;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyiapkan audio asisten.');
        setTtsLoadingId(null);
        return;
      } finally {
        setTtsLoadingId(null);
      }
    }

    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.src = url;
    audio.playbackRate = playbackRate;
    audio.onended = () => {
      setIsAudioPlaying(false);
      setActiveAudioId(null);
    };
    audio.onerror = () => {
      setIsAudioPlaying(false);
      setActiveAudioId(null);
      setError('Gagal memutar audio di peramban.');
    };

    try {
      await audio.play();
      setActiveAudioId(msg.id);
      setIsAudioPlaying(true);
    } catch {
      setIsAudioPlaying(false);
      setError('Pemutaran audio diblokir oleh peramban. Silakan tekan tombol lagi.');
    }
  }

  function handleToggleVoiceDictation() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    setError(null);
    const recognition = new Ctor();
    recognition.lang = language === 'ar' ? 'ar-SA' : language === 'en' ? 'en-US' : 'id-ID';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const firstResult = event.results?.[0];
      const transcript = firstResult?.[0]?.transcript?.trim() ?? '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      setIsListening(false);
    }
  }

  async function sendMessage(rawText: string) {
    const trimmed = rawText.trim();
    if (trimmed.length < 2 || loading) return;

    const timestamp = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: VirtualAssistantMessage = {
      id: `va_u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      mode,
      createdAt: timestamp,
    };

    const historyForServer = [...messages, userMsg].slice(-8).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/ai/virtual-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          mode,
          message: trimmed,
          history: historyForServer,
          snapshot,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghubungi Virtual Assistant Cerdas.');
      }

      const payload = data as VirtualAssistantResponse;
      const assistantMsg: VirtualAssistantMessage = {
        id: `va_a_${Date.now()}`,
        role: 'assistant',
        text: payload.reply,
        mode,
        highlights: payload.highlights ?? [],
        suggestedActions: payload.suggestedActions ?? [],
        createdAt: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi Virtual Assistant Cerdas.');
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  function handleTextareaKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  }

  function handleActionClick(action: VirtualAssistantAction) {
    if (action.type === 'navigate' && action.targetTab) {
      onNavigate(action.targetTab);
      setStatusNotice(`${copy.navigatedPrefix} ${copy.tabLabels[action.targetTab]}`);
      if (window.innerWidth < 1024) {
        setOpen(false);
      }
      return;
    }
    if (action.type === 'prompt' && action.prompt) {
      void sendMessage(action.prompt);
    }
  }

  const modeTabs: Array<{ id: VirtualAssistantMode; label: string; Icon: typeof Layers }> = [
    { id: 'terpadu', label: copy.modes.terpadu, Icon: Layers },
    { id: 'bisnis_ukm', label: copy.modes.bisnis_ukm, Icon: Store },
    { id: 'keuangan_barter', label: copy.modes.keuangan_barter, Icon: Landmark },
    { id: 'syariah_komunitas', label: copy.modes.syariah_komunitas, Icon: BookOpenCheck },
  ];

  return (
    <>
      {/* Floating Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={copy.title}
          className="fixed bottom-5 end-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold shadow-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2"
        >
          <MessageSquareText className="w-4 h-4 shrink-0" />
          <span>{copy.launcher}</span>
        </button>
      )}

      {/* Slide-Over Assistant Drawer */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          role="dialog"
          aria-modal="true"
          aria-label={copy.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <aside
            className={`h-full bg-white dark:bg-slate-900 border-s border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl transition-all duration-200 ${
              expanded ? 'w-full sm:w-[680px]' : 'w-full sm:w-[440px]'
            }`}
            dir={isRtl ? 'rtl' : 'ltr'}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold font-display text-slate-900 dark:text-slate-100 truncate">
                    {copy.title}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {copy.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={resetSession}
                    title={copy.reset}
                    aria-label={copy.reset}
                    className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => !prev)}
                  title={expanded ? copy.collapse : copy.expand}
                  aria-label={expanded ? copy.collapse : copy.expand}
                  className="hidden sm:inline-flex p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors"
                >
                  {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title={copy.close}
                  aria-label={copy.close}
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-950/40 space-y-2 shrink-0">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-slate-800 overflow-x-auto">
                {modeTabs.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMode(id)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      mode === id
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {/* Unboxed live ecosystem summary strip */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums px-1">
                <span>
                  {copy.contextKas} {formatCurrency(snapshot.finance.totalKasIdr, currency)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {snapshot.marketplace.productCount} {copy.contextSku}
                  {snapshot.marketplace.lowStockItems.length > 0
                    ? ` (${snapshot.marketplace.lowStockItems.length} ${copy.contextLow})`
                    : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {snapshot.marketplace.activeQrisCount} {copy.contextQris}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {snapshot.community.totalJamaah} {copy.contextJamaah}
                </span>
              </div>
            </div>

            {/* Messages Viewport */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {statusNotice && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-lg px-3 py-2">
                  {statusNotice}
                </div>
              )}

              {messages.length === 0 ? (
                <div className="space-y-5 py-4">
                  <div className="space-y-2">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {copy.greeting}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {copy.greetingSub}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {copy.starters[mode].map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendMessage(starter)}
                        className="w-full text-start px-3.5 py-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-950/50 hover:border-emerald-500/70 dark:hover:border-emerald-600/70 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 text-xs text-slate-700 dark:text-slate-300 leading-relaxed transition-colors disabled:opacity-60"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) =>
                  msg.role === 'user' ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-xl bg-emerald-700 dark:bg-emerald-600 text-white px-4 py-2.5 space-y-1">
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                        <p className="text-[10px] text-emerald-100/80 font-mono tabular-nums text-end">
                          {copy.modes[msg.mode]} · {msg.createdAt}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-stone-50/60 dark:bg-slate-950/40 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {copy.modes[msg.mode]}
                        </span>
                        <span className="font-mono tabular-nums">{msg.createdAt}</span>
                      </div>

                      {renderFormattedReply(msg.text)}

                      {/* Highlight Metrics */}
                      {msg.highlights && msg.highlights.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-200/80 dark:border-slate-800">
                          {msg.highlights.map((h, i) => (
                            <div key={i} className="space-y-0.5 min-w-0">
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {h.label}
                              </p>
                              <p className="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
                                {h.value}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Suggested Actions */}
                      {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                          {msg.suggestedActions.map((action, idx) => (
                            <button
                              key={idx}
                              type="button"
                              disabled={loading}
                              onClick={() => handleActionClick(action)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                                action.type === 'navigate'
                                  ? 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white'
                                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500/60'
                              }`}
                            >
                              {action.type === 'navigate' ? (
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <CornerDownLeft className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{action.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Accessible Voice Output Controls */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={ttsLoadingId === msg.id}
                          onClick={() => void handleToggleTts(msg)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                        >
                          {ttsLoadingId === msg.id ? (
                            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                          ) : activeAudioId === msg.id && isAudioPlaying ? (
                            <Pause className="w-3 h-3 shrink-0" />
                          ) : (
                            <Volume2 className="w-3 h-3 shrink-0" />
                          )}
                          <span>
                            {ttsLoadingId === msg.id
                              ? copy.loadingAudio
                              : activeAudioId === msg.id && isAudioPlaying
                                ? copy.pause
                                : activeAudioId === msg.id
                                  ? copy.resume
                                  : copy.listen}
                          </span>
                        </button>

                        {activeAudioId === msg.id && (
                          <>
                            <button
                              type="button"
                              onClick={stopAudio}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                            >
                              <Square className="w-2.5 h-2.5 fill-current shrink-0" />
                              <span>{copy.stop}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPlaybackRate((prev) =>
                                  prev === 1 ? 0.9 : prev === 0.9 ? 1.15 : 1,
                                )
                              }
                              className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                            >
                              {playbackRate}x
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ),
                )
              )}

              {loading && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-stone-50/60 dark:bg-slate-950/40 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                  <span>{copy.thinking}</span>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleFormSubmit}
              className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 shrink-0"
            >
              {isListening && (
                <p role="status" aria-live="polite" className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {copy.voiceListening}
                </p>
              )}
              <div className="flex items-end gap-2">
                <textarea
                  ref={textareaRef}
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder={copy.placeholder}
                  maxLength={1500}
                  disabled={loading}
                  className="flex-1 resize-none px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 disabled:opacity-60"
                />

                {speechSupported && (
                  <button
                    type="button"
                    onClick={handleToggleVoiceDictation}
                    aria-label={isListening ? copy.voiceStop : copy.voiceStart}
                    title={isListening ? copy.voiceStop : copy.voiceStart}
                    className={`p-2.5 rounded-lg border transition-colors shrink-0 ${
                      isListening
                        ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={loading || input.trim().length < 2}
                  aria-label={copy.send}
                  className="px-3.5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Send className="w-4 h-4 shrink-0" />
                  )}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
