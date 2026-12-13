import type { LanguageCode, WorkspaceTab } from '../types/islamicity';

export interface TranslationDict {
  brandName: string;
  pillarsSubtitle: string;
  signInGoogle: string;
  signOut: string;
  seedDemoData: string;
  nav: Record<WorkspaceTab, string>;
  common: {
    search: string;
    add: string;
    save: string;
    cancel: string;
    exportCsv: string;
    loading: string;
    noData: string;
    verified: string;
    pending: string;
    themeAuto: string;
    themeLight: string;
    themeDark: string;
    notifications: string;
  };
  hero: {
    title: string;
    subtitle: string;
    ctaDonate: string;
    ctaPos: string;
  };
  kpis: {
    kasMasjid: string;
    omzetUkm: string;
    donasiBlockchain: string;
    indeksSdgs: string;
  };
  ai: {
    title: string;
    generateBtn: string;
    generating: string;
    promptHint: string;
  };
  authGate: {
    title: string;
    description: string;
    button: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  id: {
    brandName: 'UKM Islamicity 4B',
    pillarsSubtitle: 'Berdakwah · Bersyariah · Berjamaah · Bermuamalah',
    signInGoogle: 'Masuk dengan Google',
    signOut: 'Keluar',
    seedDemoData: 'Muat Data Ekosistem',
    nav: {
      overview: 'Dasbor Eksekutif',
      marketplace: 'Marketplace & Stok',
      finance: 'Keuangan & Blockchain',
      community: 'Jamaah & CRM',
      team: 'Karyawan & RBAC',
      security: 'Keamanan & Cadangan',
    },
    common: {
      search: 'Cari data...',
      add: 'Tambah Baru',
      save: 'Simpan',
      cancel: 'Batal',
      exportCsv: 'Unduh CSV',
      loading: 'Memuat data tersinkron...',
      noData: 'Belum ada data tercatat pada modul ini.',
      verified: 'Terverifikasi',
      pending: 'Menunggu',
      themeAuto: 'Otomatis',
      themeLight: 'Terang',
      themeDark: 'Gelap',
      notifications: 'Notifikasi Pintar',
    },
    hero: {
      title: 'Kemandirian Ekonomi Umat Berbasis Masjid & UMKM Halal',
      subtitle:
        'Terintegrasi keuangan digital syariah, donasi ZISWAF transparan berantai blok SHA-256, manajemen jamaah, dan analitik kecerdasan buatan berwawasan SDGs.',
      ctaDonate: 'Catat ZISWAF / Transaksi',
      ctaPos: 'Buka Marketplace UKM',
    },
    kpis: {
      kasMasjid: 'Total Kas & Baitul Maal',
      omzetUkm: 'Omzet Marketplace UKM',
      donasiBlockchain: 'Dana ZISWAF Terverifikasi',
      indeksSdgs: 'Anggota & Mitra UKM',
    },
    ai: {
      title: 'Penasihat Cerdas AI Syariah & SDGs',
      generateBtn: 'Analisis Performa Real-Time',
      generating: 'Menganalisis data ekosistem...',
      promptHint:
        'Dapatkan ringkasan kepatuhan syariah, proyeksi arus kas UMKM, dan rekomendasi dampak SDGs langsung dari data terkini.',
    },
    authGate: {
      title: 'Portal Terpadu Pengurus Masjid & UKM Islamicity 4B',
      description:
        'Masuk menggunakan akun Google terverifikasi untuk mengakses buku besar blockchain, manajemen stok halal, data jamaah terisolasi, serta analitik AI.',
      button: 'Masuk Aman dengan Akun Google',
    },
  },
  en: {
    brandName: 'UKM Islamicity 4B',
    pillarsSubtitle: 'Da’wah · Sharia · Congregation · Halal Commerce',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign Out',
    seedDemoData: 'Load Ecosystem Data',
    nav: {
      overview: 'Executive Dashboard',
      marketplace: 'Marketplace & Stock',
      finance: 'Finance & Blockchain',
      community: 'Jamaah & CRM',
      team: 'Staff & RBAC',
      security: 'Security & Backups',
    },
    common: {
      search: 'Search records...',
      add: 'Add New',
      save: 'Save',
      cancel: 'Cancel',
      exportCsv: 'Export CSV',
      loading: 'Syncing live records...',
      noData: 'No records found in this workspace yet.',
      verified: 'Verified',
      pending: 'Pending',
      themeAuto: 'Auto',
      themeLight: 'Light',
      themeDark: 'Dark',
      notifications: 'Smart Notifications',
    },
    hero: {
      title: 'Mosque-Anchored Halal MSME & Community Economic Sovereignty',
      subtitle:
        'Unifying Sharia digital finance, SHA-256 chained transparent ZISWAF donations, congregation CRM, and AI analytics aligned with UN SDGs.',
      ctaDonate: 'Record ZISWAF / Ledger',
      ctaPos: 'Open Halal Marketplace',
    },
    kpis: {
      kasMasjid: 'Mosque Baitul Maal Treasury',
      omzetUkm: 'MSME Marketplace Revenue',
      donasiBlockchain: 'Verified ZISWAF Funds',
      indeksSdgs: 'Jamaah & MSME Partners',
    },
    ai: {
      title: 'Sharia & SDGs AI Strategic Advisor',
      generateBtn: 'Analyze Real-Time Metrics',
      generating: 'Analyzing ecosystem metrics...',
      promptHint:
        'Generate Sharia governance notes, MSME cashflow projections, and actionable SDGs impact steps from your live database.',
    },
    authGate: {
      title: 'UKM Islamicity 4B Unified Mosque & MSME Workspace',
      description:
        'Sign in with a verified Google account to access the blockchain financial ledger, halal inventory, PII-isolated jamaah CRM, and AI insights.',
      button: 'Continue Securely with Google',
    },
  },
  ar: {
    brandName: 'UKM إسلاميسيتي 4B',
    pillarsSubtitle: 'دعوة · شريعة · جماعة · معاملة',
    signInGoogle: 'تسجيل الدخول عبر جوجل',
    signOut: 'تسجيل الخروج',
    seedDemoData: 'تحميل بيانات النظام',
    nav: {
      overview: 'لوحة القيادة التنفيذية',
      marketplace: 'السوق والمخزون الحلال',
      finance: 'المالية والبلوكشين',
      community: 'الجماعة والعملاء',
      team: 'الموظفون والصلاحيات',
      security: 'الأمان والنسخ الاحتياطي',
    },
    common: {
      search: 'ابحث في السجلات...',
      add: 'إضافة جديد',
      save: 'حفظ',
      cancel: 'إلغاء',
      exportCsv: 'تصدير CSV',
      loading: 'جارٍ مزامنة البيانات...',
      noData: 'لا توجد بيانات مسجلة حالياً.',
      verified: 'موثق',
      pending: 'قيد المراجعة',
      themeAuto: 'تلقائي',
      themeLight: 'فاتح',
      themeDark: 'داكن',
      notifications: 'الإشعارات الذكية',
    },
    hero: {
      title: 'التمكين الاقتصادي للأمة عبر المساجد والمشاريع الحلال',
      subtitle:
        'نظام متكامل للمالية الإسلامية الرقمية وتبرعات الزكاة والوقف الموثقة بالبلوكشين وإدارة الجماعة وتحليلات الذكاء الاصطناعي وفق أهداف التنمية المستدامة.',
      ctaDonate: 'تسجيل تبرع / معاملة',
      ctaPos: 'فتح السوق الحلال',
    },
    kpis: {
      kasMasjid: 'صندوق بيت المال والمسجد',
      omzetUkm: 'مبيعات السوق الحلال',
      donasiBlockchain: 'تبرعات موثقة بالبلوكشين',
      indeksSdgs: 'أعضاء الجماعة والشركاء',
    },
    ai: {
      title: 'المستشار الذكي للاقتصاد الإسلامي والتنمية',
      generateBtn: 'تحليل الأداء الفوري',
      generating: 'جارٍ تحليل البيانات...',
      promptHint:
        'احصل على توصيات شرعية وتوقعات التدفق النقدي وخطوات عملية لتعزيز أثر التنمية المستدامة.',
    },
    authGate: {
      title: 'منصة UKM إسلاميسيتي 4B لإدارة المسجد والمشاريع الحلال',
      description:
        'سجل الدخول بحساب جوجل الموثق للوصول إلى سجل البلوكشين المالي وإدارة المخزون وبيانات الجماعة المشفرة.',
      button: 'تسجيل الدخول الآمن عبر جوجل',
    },
  },
};
