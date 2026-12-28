export type LanguageCode = 'id' | 'en' | 'ar';
export type CurrencyCode = 'IDR' | 'USD' | 'SAR' | 'DIRHAM';
export type ThemeMode = 'auto' | 'light' | 'dark';

export type UserRole = 'super_admin' | 'takmir' | 'ukm_owner' | 'staff' | 'jamaah';
export type ProductCategory = 'kuliner' | 'busana' | 'dirham' | 'kesehatan' | 'jasa';
export type TransactionType = 'sale' | 'donation' | 'zakat' | 'wakaf' | 'expense' | 'pembiayaan';
export type AkadType = 'murabahah' | 'mudharabah' | 'qardhul_hasan' | 'ziswaf' | 'wakalah' | 'rahn_amanah';
export type SdgGoal = 'SDG1' | 'SDG8' | 'SDG10' | 'SDG12';
export type JamaahSegment = 'jamaah' | 'muzakki' | 'mustahik' | 'pelanggan_ukm';
export type EventCategory = 'kajian' | 'sosial' | 'pelatihan_ukm' | 'rapat_takmir';
export type EventRecurrence = 'sekali' | 'harian' | 'mingguan' | 'bulanan';
export type AttendanceMode = 'hadir_langsung' | 'online_streaming';
export type RegistrationStatus = 'registered' | 'attended' | 'cancelled';
export type RecurringDonationStatus = 'active' | 'paused' | 'cancelled';

export type WorkspaceTab =
  | 'overview'
  | 'marketplace'
  | 'finance'
  | 'community'
  | 'team'
  | 'security';

export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  SKU_REGEX: /^[A-Z0-9_-]+$/,
  HASH_REGEX: /^[a-f0-9]{64}$/,
  DISPLAY_NAME_MAX: 80,
  DEPARTMENT_MAX: 60,
  PRODUCT_NAME_MAX: 120,
  SKU_MAX: 40,
  HALAL_CERT_MAX: 60,
  SYNC_CHANNELS_MAX: 5,
  TX_TITLE_MAX: 140,
  PAYMENT_METHOD_MAX: 50,
  ENCRYPTED_MEMO_MAX: 600,
  JAMAAH_NAME_MAX: 100,
  ZONE_MAX: 60,
  PHONE_MAX: 32,
  EMAIL_MAX: 120,
  ADDRESS_MAX: 200,
  EVENT_TITLE_MAX: 120,
  EVENT_SCHEDULE_MAX: 40,
  EVENT_LOCATION_MAX: 80,
  EVENT_SPEAKER_MAX: 80,
  EVENT_DESC_MAX: 300,
  REG_NOTES_MAX: 200,
  BACKUP_LABEL_MAX: 100,
  RECURRING_PROGRAM_MAX: 140,
  RECURRING_DONOR_MAX: 100,
  RECURRING_CHANNEL_MAX: 50,
  RECURRING_DATE_REGEX: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  QRIS_STOREFRONT_MAX: 80,
  QRIS_MERCHANT_MAX: 60,
  QRIS_NMID_MAX: 40,
  QRIS_NMID_REGEX: /^[A-Za-z0-9._-]+$/,
  QRIS_CITY_MAX: 40,
  QRIS_BANK_MAX: 40,
  QRIS_PAYLOAD_MIN: 20,
  QRIS_PAYLOAD_MAX: 512,
} as const;

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  role: UserRole;
  department: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductItem {
  id: string;
  name: string;
  sku: string;
  category: ProductCategory;
  priceIdr: number;
  stock: number;
  minStock: number;
  halalCertNo: string;
  syncChannels: string[];
  ownerId: string;
  imageUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LedgerTransaction {
  id: string;
  type: TransactionType;
  akad: AkadType;
  title: string;
  amountIdr: number;
  currency: CurrencyCode;
  paymentMethod: string;
  sdgGoal: SdgGoal;
  prevHash: string;
  blockHash: string;
  status: 'verified' | 'pending';
  encryptedMemo: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface JamaahMember {
  id: string;
  fullName: string;
  segment: JamaahSegment;
  masjidZone: string;
  totalContributionIdr: number;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JamaahPrivateContact {
  phone?: string;
  email?: string;
  address?: string;
}

export interface CommunityEvent {
  id: string;
  title: string;
  category: EventCategory;
  scheduledAt: string;
  location: string;
  speaker: string;
  reminderEnabled: boolean;
  recurrence?: EventRecurrence;
  capacity?: number;
  registeredCount?: number;
  description?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventRegistration {
  id: string;
  eventId: string;
  userId: string;
  jamaahId?: string;
  attendeeName: string;
  masjidZone: string;
  attendanceMode: AttendanceMode;
  notes: string;
  status: RegistrationStatus;
  registeredBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BackupRecord {
  id: string;
  label: string;
  recordCount: number;
  checksumSha256: string;
  encrypted: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface SmartNotification {
  id: string;
  category: 'sale' | 'donation' | 'stock' | 'event' | 'backup';
  title: string;
  body: string;
  timestamp: string;
  read: boolean;
}

export interface NotificationPreferences {
  sale: boolean;
  donation: boolean;
  stock: boolean;
  event: boolean;
  backup: boolean;
  browserPush: boolean;
}

export interface AiInsightResult {
  headline: string;
  shariaComplianceNote: string;
  sdgImpactSummary: string;
  cashflowOutlook: string;
  recommendations: string[];
}

export type ShariaConsultTopic = 'muamalah' | 'halal_umkm' | 'keuangan_syariah';

export interface ShariaConsultResult {
  hukumStatus: string;
  rulingSummary: string;
  dalilAndFatwa: string;
  recommendedAkad: string;
  practicalSteps: string[];
  cautionNote: string;
}

export interface RecurringInfaqPlan {
  id: string;
  ownerId: string;
  donorName: string;
  programTitle: string;
  akad: 'ziswaf' | 'wakalah';
  sdgGoal: SdgGoal;
  amountIdr: number;
  debitDay: number;
  paymentChannel: string;
  status: RecurringDonationStatus;
  nextBillingDate: string;
  lastExecutedAt: string;
  executionCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type QrisStorefrontCategory = 'all' | ProductCategory;

export interface StoreQrisProfile {
  id: string;
  storefrontName: string;
  merchantName: string;
  nmid: string;
  city: string;
  bankAcquirer: string;
  category: QrisStorefrontCategory;
  qrisPayload: string;
  isDefault: boolean;
  status: 'active' | 'inactive';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type VirtualAssistantMode =
  | 'terpadu'
  | 'bisnis_ukm'
  | 'keuangan_barter'
  | 'syariah_komunitas';

export interface VirtualAssistantHighlight {
  label: string;
  value: string;
}

export interface VirtualAssistantAction {
  type: 'navigate' | 'prompt';
  label: string;
  targetTab?: WorkspaceTab;
  prompt?: string;
}

export interface VirtualAssistantResponse {
  reply: string;
  highlights: VirtualAssistantHighlight[];
  suggestedActions: VirtualAssistantAction[];
}

export interface VirtualAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode: VirtualAssistantMode;
  highlights?: VirtualAssistantHighlight[];
  suggestedActions?: VirtualAssistantAction[];
  createdAt: string;
}

export interface VirtualAssistantContextSnapshot {
  activeTab: WorkspaceTab;
  userRole: UserRole;
  displayName: string;
  currency: CurrencyCode;
  finance: {
    totalKasIdr: number;
    totalOmzetIdr: number;
    totalZiswafIdr: number;
    verifiedTxCount: number;
    pendingTxCount: number;
    sdgTotals: Record<SdgGoal, number>;
    activeRecurringCount: number;
    monthlyRecurringTotalIdr: number;
    recentTransactions: Array<{
      title: string;
      type: TransactionType;
      akad: AkadType;
      amountIdr: number;
      status: 'verified' | 'pending';
    }>;
  };
  marketplace: {
    productCount: number;
    totalStockUnits: number;
    lowStockItems: Array<{
      name: string;
      sku: string;
      stock: number;
      minStock: number;
    }>;
    topProducts: Array<{
      name: string;
      sku: string;
      category: ProductCategory;
      priceIdr: number;
      stock: number;
    }>;
    activeQrisCount: number;
    defaultQrisName: string | null;
    qrisStorefronts: Array<{
      storefrontName: string;
      category: QrisStorefrontCategory;
      isDefault: boolean;
    }>;
  };
  community: {
    totalJamaah: number;
    segmentCounts: Record<JamaahSegment, number>;
    upcomingEvents: Array<{
      title: string;
      category: EventCategory;
      scheduledAt: string;
      location: string;
      registeredCount: number;
      capacity: number;
    }>;
  };
  governance: {
    teamCount: number;
    backupCount: number;
  };
}

