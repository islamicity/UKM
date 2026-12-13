import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Landmark,
  Loader2,
  Pause,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
  Square,
  Store,
  Volume2,
} from 'lucide-react';
import type {
  LanguageCode,
  ShariaConsultResult,
  ShariaConsultTopic,
} from '../types/islamicity';

interface ShariaAssistantPanelProps {
  language: LanguageCode;
  contextMetrics: {
    kasIdr: number;
    omzetIdr: number;
    ziswafIdr: number;
    productCount: number;
    jamaahCount: number;
  };
}

interface ConsultTurn {
  id: string;
  topic: ShariaConsultTopic;
  question: string;
  answer: ShariaConsultResult;
  createdAt: string;
}

const COPY: Record<
  LanguageCode,
  {
    title: string;
    subtitle: string;
    resetBtn: string;
    topics: Record<ShariaConsultTopic, string>;
    presetsLabel: string;
    presets: Record<ShariaConsultTopic, string[]>;
    placeholder: string;
    submitBtn: string;
    submittingBtn: string;
    dalilLabel: string;
    akadLabel: string;
    stepsLabel: string;
    cautionLabel: string;
    emptyHint: string;
    listenBtn: string;
    loadingAudioBtn: string;
    pauseAudioBtn: string;
    resumeAudioBtn: string;
    stopAudioBtn: string;
    playingHint: string;
    speedLabel: string;
  }
> = {
  id: {
    title: 'AI Syariah Assistant · Konsultasi Muamalah & Fatwa UMKM',
    subtitle:
      'Tanya jawab real-time seputar hukum akad jual beli UMKM, titik kritis sertifikasi halal BPJPH/MUI, dan tata kelola keuangan syariah masjid',
    resetBtn: 'Sesi Baru',
    topics: {
      muamalah: 'Hukum Muamalah',
      halal_umkm: 'Fatwa Halal UMKM',
      keuangan_syariah: 'Panduan Keuangan Syariah',
    },
    presetsLabel: 'Contoh pertanyaan cepat:',
    presets: {
      muamalah: [
        'Apakah sistem pre-order (PO) dengan DP 50% untuk katering UMKM halal sah dalam akad istishna atau salam?',
        'Bagaimana syarat dropship atau reseller produk UMKM agar bebas gharar dan tidak menjual barang yang belum dimiliki?',
        'Bolehkah memberlakukan denda keterlambatan pembayaran piutang niaga bagi pembeli UMKM?',
      ],
      halal_umkm: [
        'Apa saja titik kritis bahan baku (ragi, gelatin, kuas, perisa) bagi UMKM kuliner sebelum mendaftar sertifikat halal BPJPH?',
        'Apakah produk madu, herbal, dan kopi sangrai rumahan wajib memiliki sertifikasi halal dan bagaimana alur self-declare?',
        'Bagaimana hukum memasak produk halal di dapur bersama yang sebelumnya pernah dipakai bahan non-halal?',
      ],
      keuangan_syariah: [
        'Bagaimana cara memisahkan pembukuan dana infaq/wakaf masjid dengan modal usaha produktif UMKM agar tetap amanah?',
        'Bagaimana menghitung zakat perniagaan UMKM dan memperlakukan stok barang serta piutang macet?',
        'Akad apa yang paling tepat untuk pembiayaan modal kerja UMKM jamaah masjid tanpa bunga/riba?',
      ],
    },
    placeholder:
      'Tulis pertanyaan konsultasi hukum muamalah, kehalalan bahan UMKM, atau tata kelola keuangan syariah...',
    submitBtn: 'Konsultasi Syariah',
    submittingBtn: 'Menganalisis Dalil...',
    dalilLabel: 'Landasan Dalil & Fatwa',
    akadLabel: 'Rekomendasi Akad / Standar',
    stepsLabel: 'Langkah Praktis Penerapan',
    cautionLabel: 'Catatan Dewan Syariah',
    emptyHint:
      'Pilih topik di atas atau klik salah satu pertanyaan cepat untuk memulai konsultasi syariah berbasis konteks dasbor Anda.',
    listenBtn: 'Dengarkan Fatwa',
    loadingAudioBtn: 'Menyiapkan Suara...',
    pauseAudioBtn: 'Jeda Suara',
    resumeAudioBtn: 'Lanjutkan Suara',
    stopAudioBtn: 'Hentikan',
    playingHint: 'Sedang membacakan fatwa syariah...',
    speedLabel: 'Kecepatan baca',
  },
  en: {
    title: 'AI Sharia Assistant · Muamalah & Halal MSME Advisory',
    subtitle:
      'Real-time guidance on Islamic commercial contracts, halal MSME certification critical points, and mosque Baitul Maal finance',
    resetBtn: 'New Session',
    topics: {
      muamalah: 'Muamalah Jurisprudence',
      halal_umkm: 'Halal MSME Fatwa',
      keuangan_syariah: 'Islamic Finance Guide',
    },
    presetsLabel: 'Quick consultation prompts:',
    presets: {
      muamalah: [
        'Is a 50% down-payment pre-order catering contract permissible under Istishna or Salam?',
        'How can an MSME structure dropshipping legally under Wakalah or Murabahah without gharar?',
        'Are late-payment penalties allowed in Islamic B2B trade receivables?',
      ],
      halal_umkm: [
        'What are the critical halal ingredients to verify for home-based bakery and culinary MSMEs?',
        'How should a halal food business handle kitchen equipment shared previously with non-halal items?',
        'Which flavorings or emulsifiers require formal halal certificates before BPJPH submission?',
      ],
      keuangan_syariah: [
        'How should a mosque separate ZISWAF charity funds from productive MSME working capital?',
        'How is annual business zakat (Zakat Tijarah) calculated on inventory and receivables?',
        'Which Sharia financing contract fits micro-entrepreneur empowerment best without riba?',
      ],
    },
    placeholder:
      'Ask about Islamic trade contracts, halal MSME ingredients, or mosque treasury compliance...',
    submitBtn: 'Ask Sharia AI',
    submittingBtn: 'Reviewing Guidance...',
    dalilLabel: 'Jurisprudence & Fatwa Basis',
    akadLabel: 'Recommended Contract / Standard',
    stepsLabel: 'Practical Action Steps',
    cautionLabel: 'Scholarly Note',
    emptyHint:
      'Choose a topic above or click a sample prompt to start a contextual Sharia consultation.',
    listenBtn: 'Listen to Fatwa',
    loadingAudioBtn: 'Preparing Audio...',
    pauseAudioBtn: 'Pause Audio',
    resumeAudioBtn: 'Resume Audio',
    stopAudioBtn: 'Stop',
    playingHint: 'Reading Sharia guidance aloud...',
    speedLabel: 'Reading speed',
  },
  ar: {
    title: 'المساعد الشرعي الذكي · استشارات المعاملات والفتوى الحلال',
    subtitle:
      'استشارات فورية حول عقود المعاملات التجارية، وضوابط شهادة الحلال للمشاريع الصغيرة، وإدارة المالية الإسلامية للمسجد',
    resetBtn: 'جلسة جديدة',
    topics: {
      muamalah: 'فقه المعاملات',
      halal_umkm: 'فتاوى الحلال للمشاريع',
      keuangan_syariah: 'دليل المالية الإسلامية',
    },
    presetsLabel: 'أمثلة استشارات سريعة:',
    presets: {
      muamalah: [
        'هل يجوز أخذ عربون 50% في طلبات الطعام المسبقة وفق عقد الاستصناع أو السلم؟',
        'كيف نضبط التسويق بالوكالة أو الدروبشيبينغ شرعياً لتجنب بيع ما لا يملك؟',
        'ما حكم فرض غرامات التأخير على الذمم التجارية في البيع الآجل؟',
      ],
      halal_umkm: [
        'ما هي المكونات الحرجة في المخبوزات والمنتجات الغذائية التي تتطلب شهادة حلال؟',
        'كيف يتم تطهير أدوات المطبخ التي استُخدمت سابقاً لمكونات غير حلال؟',
        'ما ضوابط استخدام النكهات والمستحلبات المستوردة في المشاريع الحلال؟',
      ],
      keuangan_syariah: [
        'كيف نفصل حسابات الزكاة والصدقات عن رأس مال تمويل المشاريع الصغيرة؟',
        'كيف تُحسب زكاة عروض التجارة للمشاريع الصغيرة مع الديون المرجوة؟',
        'ما أنسب عقد تمويل إسلامي لدعم رواد الأعمال بدون ربا؟',
      ],
    },
    placeholder: 'اكتب استشارتك حول فقه المعاملات أو معايير الحلال أو المالية الإسلامية...',
    submitBtn: 'استشارة شرعية',
    submittingBtn: 'جاري التحليل...',
    dalilLabel: 'التأصيل الشرعي والفتوى',
    akadLabel: 'العقد أو المعيار المقترح',
    stepsLabel: 'خطوات التطبيق العملية',
    cautionLabel: 'تنبيه شرعي',
    emptyHint: 'اختر موضوعاً أعلاه أو انقر على أحد الأسئلة السريعة لبدء الاستشارة الشرعية.',
    listenBtn: 'استماع للفتوى',
    loadingAudioBtn: 'جاري تحضير الصوت...',
    pauseAudioBtn: 'إيقاف مؤقت',
    resumeAudioBtn: 'استئناف الصوت',
    stopAudioBtn: 'إيقاف',
    playingHint: 'جاري قراءة الفتوى صوتياً...',
    speedLabel: 'سرعة القراءة',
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

function buildFatwaSpeechText(
  turn: ConsultTurn,
  copy: (typeof COPY)['id'],
  language: LanguageCode,
): string {
  const steps = turn.answer.practicalSteps
    .map((step, idx) => `${idx + 1}. ${step}`)
    .join('. ');

  if (language === 'ar') {
    return [
      `الحكم الشرعي: ${turn.answer.hukumStatus}.`,
      turn.answer.rulingSummary,
      `${copy.dalilLabel}: ${turn.answer.dalilAndFatwa}.`,
      `${copy.akadLabel}: ${turn.answer.recommendedAkad}.`,
      steps ? `${copy.stepsLabel}: ${steps}.` : '',
      `${copy.cautionLabel}: ${turn.answer.cautionNote}`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  if (language === 'en') {
    return [
      `Sharia Status: ${turn.answer.hukumStatus}.`,
      turn.answer.rulingSummary,
      `${copy.dalilLabel}: ${turn.answer.dalilAndFatwa}.`,
      `${copy.akadLabel}: ${turn.answer.recommendedAkad}.`,
      steps ? `${copy.stepsLabel}: ${steps}.` : '',
      `${copy.cautionLabel}: ${turn.answer.cautionNote}`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  return [
    `Status hukum: ${turn.answer.hukumStatus}.`,
    turn.answer.rulingSummary,
    `${copy.dalilLabel}: ${turn.answer.dalilAndFatwa}.`,
    `${copy.akadLabel}: ${turn.answer.recommendedAkad}.`,
    steps ? `${copy.stepsLabel}: ${steps}.` : '',
    `${copy.cautionLabel}: ${turn.answer.cautionNote}`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function ShariaAssistantPanel({
  language,
  contextMetrics,
}: ShariaAssistantPanelProps) {
  const copy = COPY[language];
  const [topic, setTopic] = useState<ShariaConsultTopic>('muamalah');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<ConsultTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Accessible Text-to-Speech state
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.9 | 1 | 1.15>(1);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Record<string, string>>({});

  function stopAudioPlayback() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setActiveAudioId(null);
    setIsAudioPlaying(false);
  }

  function clearAllAudioCache() {
    stopAudioPlayback();
    Object.values(audioUrlCacheRef.current).forEach((url) => URL.revokeObjectURL(url));
    audioUrlCacheRef.current = {};
  }

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      Object.values(audioUrlCacheRef.current).forEach((url) => URL.revokeObjectURL(url));
      audioUrlCacheRef.current = {};
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  async function handleToggleTts(turn: ConsultTurn) {
    setTtsError(null);

    // Toggle play/pause if this turn is already active
    if (activeAudioId === turn.id && audioRef.current) {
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

    // Stop any other active turn audio before starting this one
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }

    let audioUrl = audioUrlCacheRef.current[turn.id];
    if (!audioUrl) {
      setTtsLoadingId(turn.id);
      try {
        const speechText = buildFatwaSpeechText(turn, copy, language);
        const response = await fetch('/api/ai/syariah-tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language,
            text: speechText,
          }),
        });
        const data = await response.json();
        if (!response.ok || !data.audioBase64) {
          throw new Error(data.error || 'Gagal menyiapkan pemutaran suara fatwa.');
        }
        audioUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
        audioUrlCacheRef.current[turn.id] = audioUrl;
      } catch (err) {
        setTtsError(
          err instanceof Error ? err.message : 'Gagal menyiapkan audio Text-to-Speech.',
        );
        setTtsLoadingId(null);
        return;
      } finally {
        setTtsLoadingId(null);
      }
    }

    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.src = audioUrl;
    audio.playbackRate = playbackRate;
    audio.onended = () => {
      setIsAudioPlaying(false);
      setActiveAudioId(null);
    };
    audio.onerror = () => {
      setIsAudioPlaying(false);
      setActiveAudioId(null);
      setTtsError('Gagal memutar berkas audio fatwa di peramban.');
    };

    try {
      await audio.play();
      setActiveAudioId(turn.id);
      setIsAudioPlaying(true);
    } catch {
      setIsAudioPlaying(false);
      setTtsError('Pemutaran audio diblokir oleh peramban. Silakan klik tombol sekali lagi.');
    }
  }

  async function submitQuestion(textToAsk: string) {
    const trimmed = textToAsk.trim();
    if (trimmed.length < 4 || loading) return;

    setLoading(true);
    setError(null);

    const history = turns.flatMap((turn) => [
      { role: 'user' as const, text: turn.question },
      { role: 'assistant' as const, text: turn.answer.rulingSummary },
    ]);

    try {
      const response = await fetch('/api/ai/syariah-consult', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          topic,
          question: trimmed,
          history,
          context: contextMetrics,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal memuat jawaban AI Syariah.');
      }

      const nextTurn: ConsultTurn = {
        id: `syariah_${Date.now()}`,
        topic,
        question: trimmed,
        answer: data as ShariaConsultResult,
        createdAt: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setTurns((prev) => [...prev, nextTurn]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi AI Syariah.');
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  function getStatusAccent(statusText: string): string {
    const lower = statusText.toLowerCase();
    if (/haram|tidak diperbolehkan|prohibited|dilarang/.test(lower)) {
      return 'text-rose-700 dark:text-rose-400';
    }
    if (/syubhat|syarat|hati|verify|conditional|perlu/.test(lower)) {
      return 'text-amber-700 dark:text-amber-400';
    }
    return 'text-emerald-700 dark:text-emerald-400';
  }

  const topicMeta: Array<{
    id: ShariaConsultTopic;
    label: string;
    Icon: typeof Scale;
  }> = [
    { id: 'muamalah', label: copy.topics.muamalah, Icon: Scale },
    { id: 'halal_umkm', label: copy.topics.halal_umkm, Icon: Store },
    { id: 'keuangan_syariah', label: copy.topics.keuangan_syariah, Icon: Landmark },
  ];

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      {/* Header & Topic Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {copy.title}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto shrink-0">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {topicMeta.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTopic(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  topic === id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearAllAudioCache();
                setTurns([]);
                setError(null);
                setTtsError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.resetBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Preset Prompts */}
      <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {copy.presetsLabel}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {copy.presets[topic].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={loading}
              onClick={() => {
                setQuestion(preset);
                void submitQuestion(preset);
              }}
              className="text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-emerald-500/60 dark:hover:border-emerald-600/60 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 disabled:opacity-60 text-xs text-slate-700 dark:text-slate-300 leading-relaxed transition-colors"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation History */}
      {turns.length === 0 ? (
        <div className="py-6 px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-center text-xs text-slate-500 dark:text-slate-400">
          {copy.emptyHint}
        </div>
      ) : (
        <div className="space-y-5 pt-2">
          {turns.map((turn) => (
            <div
              key={turn.id}
              className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4"
            >
              {/* Question Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {copy.topics[turn.topic]}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{turn.createdAt}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {turn.question}
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${getStatusAccent(
                    turn.answer.hukumStatus,
                  )}`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  {turn.answer.hukumStatus}
                </span>
              </div>

              {/* Ruling Summary */}
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {turn.answer.rulingSummary}
              </p>

              {/* Dalil & Recommended Akad */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1 text-sm">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {copy.dalilLabel}
                  </p>
                  <p className="text-xs md:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {turn.answer.dalilAndFatwa}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {copy.akadLabel}
                  </p>
                  <p className="text-xs md:text-sm font-medium text-slate-800 dark:text-slate-100 leading-relaxed">
                    {turn.answer.recommendedAkad}
                  </p>
                </div>
              </div>

              {/* Practical Steps */}
              {turn.answer.practicalSteps.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {copy.stepsLabel}
                  </p>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {turn.answer.practicalSteps.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs md:text-sm text-slate-700 dark:text-slate-200"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Caution Note & Accessible Voice Controls */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                  <span className="font-semibold not-italic">{copy.cautionLabel}:</span>{' '}
                  {turn.answer.cautionNote}
                </p>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={ttsLoadingId === turn.id}
                    onClick={() => void handleToggleTts(turn)}
                    aria-label={
                      activeAudioId === turn.id && isAudioPlaying
                        ? `${copy.pauseAudioBtn}: ${turn.question}`
                        : activeAudioId === turn.id
                          ? `${copy.resumeAudioBtn}: ${turn.question}`
                          : `${copy.listenBtn}: ${turn.question}`
                    }
                    aria-pressed={activeAudioId === turn.id && isAudioPlaying}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      activeAudioId === turn.id
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                        : 'border border-emerald-600/40 dark:border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                    } disabled:opacity-60`}
                  >
                    {ttsLoadingId === turn.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : activeAudioId === turn.id && isAudioPlaying ? (
                      <Pause className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {ttsLoadingId === turn.id
                        ? copy.loadingAudioBtn
                        : activeAudioId === turn.id && isAudioPlaying
                          ? copy.pauseAudioBtn
                          : activeAudioId === turn.id
                            ? copy.resumeAudioBtn
                            : copy.listenBtn}
                    </span>
                  </button>

                  {activeAudioId === turn.id && (
                    <>
                      <button
                        type="button"
                        onClick={stopAudioPlayback}
                        aria-label={copy.stopAudioBtn}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Square className="w-3 h-3 fill-current shrink-0" />
                        <span>{copy.stopAudioBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPlaybackRate((prev) =>
                            prev === 1 ? 0.9 : prev === 0.9 ? 1.15 : 1,
                          )
                        }
                        aria-label={`${copy.speedLabel}: ${playbackRate}x`}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
                      >
                        {playbackRate}x
                      </button>
                    </>
                  )}
                </div>
              </div>

              {activeAudioId === turn.id && isAudioPlaying && (
                <p
                  role="status"
                  aria-live="polite"
                  className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5 animate-pulse shrink-0" />
                  <span>{copy.playingHint}</span>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {(error || ttsError) && (
        <div className="p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs md:text-sm text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{ttsError || error}</span>
        </div>
      )}

      {/* Question Input Form */}
      <form
        onSubmit={handleFormSubmit}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={copy.placeholder}
          maxLength={1200}
          disabled={loading}
          className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 4}
          className="px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <Send className="w-4 h-4 shrink-0" />
          )}
          <span>{loading ? copy.submittingBtn : copy.submitBtn}</span>
        </button>
      </form>
    </section>
  );
}
