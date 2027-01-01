import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Coins,
  LayoutDashboard,
  Landmark,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  ShoppingBag,
  Sun,
  SunMoon,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { CommunityView } from './components/CommunityView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinanceLedgerView } from './components/FinanceLedgerView';
import { MarketplaceView } from './components/MarketplaceView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { OverviewView } from './components/OverviewView';
import { SecurityBackupView } from './components/SecurityBackupView';
import { TeamRbacView } from './components/TeamRbacView';
import { VirtualAssistantWidget } from './components/VirtualAssistantWidget';
import { FirebaseProvider, useFirebase } from './contexts/FirebaseContext';
import { TRANSLATIONS } from './i18n/translations';
import type {
  CurrencyCode,
  LanguageCode,
  NotificationPreferences,
  SmartNotification,
  ThemeMode,
  WorkspaceTab,
} from './types/islamicity';
import { sha256Hex } from './utils/crypto';

function resolveAutoDark(): boolean {
  const hour = new Date().getHours();
  const isNightTime = hour >= 18 || hour < 6;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return isNightTime || Boolean(prefersDark);
}

const BRAND_LOGO_URL = '/assets/aistudio/image_6ea4c3e8.png';

function BrandLogo({ sizeClass = 'w-9 h-9' }: { sizeClass?: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  if (imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-emerald-700 text-white font-bold text-xs flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        TK
      </div>
    );
  }
  return (
    <img
      src={BRAND_LOGO_URL}
      alt="Logo TamKul UKM Islamicity 4B"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${sizeClass} rounded-full bg-white border border-slate-200 dark:border-slate-700 object-contain shrink-0`}
    />
  );
}

function IslamicityWorkspace() {
  const {
    user,
    authReady,
    userProfile,
    authError,
    products,
    transactions,
    jamaahList,
    events,
    recurringPlans,
    qrisProfiles,
    teamUsers,
    backups,
    loginWithGoogle,
    logout,
    createBackupRecord,
  } = useFirebase();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [language, setLanguage] = useState<LanguageCode>('id');
  const [currency, setCurrency] = useState<CurrencyCode>('IDR');
  const [themeMode, setThemeMode] = useState<ThemeMode>('auto');
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(false);

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<SmartNotification[]>([]);
  const [activeToast, setActiveToast] = useState<SmartNotification | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    sale: true,
    donation: true,
    stock: true,
    event: true,
    backup: true,
    browserPush: false,
  });

  const t = TRANSLATIONS[language];

  // Apply Dark Mode (Auto night/system, Light, or Dark)
  useEffect(() => {
    const applyTheme = () => {
      const useDark = themeMode === 'dark' || (themeMode === 'auto' && resolveAutoDark());
      document.documentElement.classList.toggle('dark', useDark);
    };
    applyTheme();
    const interval = window.setInterval(applyTheme, 60000);
    return () => window.clearInterval(interval);
  }, [themeMode]);

  // Apply RTL/LTR direction for Arabic / Indonesian / English
  useEffect(() => {
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language]);

  const pushNotification = useCallback(
    (
      category: SmartNotification['category'],
      title: string,
      body: string,
    ) => {
      if (!notifPrefs[category]) return;
      const item: SmartNotification = {
        id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        category,
        title,
        body,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        read: false,
      };
      setNotifications((prev) => [item, ...prev].slice(0, 30));
      setActiveToast(item);

      if (
        notifPrefs.browserPush &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        new Notification(title, { body });
      }
    },
    [notifPrefs],
  );

  // Auto-dismiss toast after 4.5s
  useEffect(() => {
    if (!activeToast) return;
    const timer = window.setTimeout(() => setActiveToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [activeToast]);

  // Periodic Automatic Backup (runs every 10 minutes only when explicitly toggled on)
  useEffect(() => {
    if (!autoBackupEnabled || !user) return;
    const interval = window.setInterval(async () => {
      const payload = JSON.stringify({
        ts: new Date().toISOString(),
        productsCount: products.length,
        txCount: transactions.length,
        jamaahCount: jamaahList.length,
        eventsCount: events.length,
      });
      const checksum = await sha256Hex(payload);
      await createBackupRecord({
        label: `Auto-Backup Berkala (${new Date().toLocaleTimeString('id-ID')})`,
        recordCount: products.length + transactions.length + jamaahList.length + events.length,
        checksumSha256: checksum,
        encrypted: true,
      });
      pushNotification(
        'backup',
        'Pencadangan Otomatis Berkala',
        `Snapshot sistem tersimpan (SHA-256 ${checksum.slice(0, 10)}…).`,
      );
    }, 600000);
    return () => window.clearInterval(interval);
  }, [
    autoBackupEnabled,
    user,
    products.length,
    transactions.length,
    jamaahList.length,
    events.length,
    createBackupRecord,
    pushNotification,
  ]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems: { id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { id: 'marketplace', label: t.nav.marketplace, icon: ShoppingBag },
    { id: 'finance', label: t.nav.finance, icon: Landmark },
    { id: 'community', label: t.nav.community, icon: Users },
    { id: 'team', label: t.nav.team, icon: UserCog },
    { id: 'security', label: t.nav.security, icon: ShieldCheck },
  ];

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        {t.common.loading}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-slate-950 flex flex-col justify-between p-6 md:p-10">
        <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-8 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 shrink-0">
            <BrandLogo sizeClass="w-10 h-10" />
            <span className="text-xl font-bold font-display text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              {t.brandName}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Pilih Bahasa"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
            >
              <option value="id">ID · Indonesia</option>
              <option value="en">EN · English</option>
              <option value="ar">AR · العربية</option>
            </select>
            <button
              type="button"
              onClick={() =>
                setThemeMode((m) => (m === 'dark' ? 'light' : 'dark'))
              }
              aria-label="Ubah tema"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
            >
              {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="max-w-5xl w-full mx-auto py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {t.pillarsSubtitle}
            </p>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
              {t.authGate.title}
            </h1>
            <p className="text-sm md:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.authGate.description}
            </p>

            {authError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={loginWithGoogle}
                className="px-6 py-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {t.authGate.button}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 aspect-[16/10] bg-slate-900">
            <img
              src="/src/assets/images/hero_masjid_islamicity_1797135248438.jpg"
              alt="Komunitas Masjid & UKM Islamicity 4B"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </main>

        <footer className="max-w-6xl w-full mx-auto pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>UKM Islamicity 4B · Berdakwah · Bersyariah · Berjamaah · Bermuamalah</span>
          <span>10 Dirham = 29.75 gr · Keuangan Syariah & SDGs</span>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[264px] shrink-0 flex-col justify-between border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="space-y-6">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <BrandLogo sizeClass="w-10 h-10" />
            <div className="min-w-0">
              <div className="text-base font-bold font-display text-slate-900 dark:text-white tracking-tight truncate">
                {t.brandName}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {t.pillarsSubtitle}
              </p>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Workspace Controls: Currency, Language, Theme, Account */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Bahasa"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs font-medium"
            >
              <option value="id">ID</option>
              <option value="en">EN</option>
              <option value="ar">AR</option>
            </select>
            <select
              aria-label="Mata Uang"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs font-mono"
            >
              <option value="IDR">IDR</option>
              <option value="USD">USD</option>
              <option value="SAR">SAR</option>
              <option value="DIRHAM">DIRHAM</option>
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-100 dark:bg-slate-800">
            {(
              [
                { id: 'auto', icon: SunMoon, label: t.common.themeAuto },
                { id: 'light', icon: Sun, label: t.common.themeLight },
                { id: 'dark', icon: Moon, label: t.common.themeDark },
              ] as const
            ).map((opt) => {
              const ModeIcon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemeMode(opt.id)}
                  className={`flex-1 py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                    themeMode === opt.id
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <ModeIcon className="w-3 h-3" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {userProfile?.displayName || user.displayName}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {userProfile?.role ?? 'jamaah'}
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              aria-label={t.signOut}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-black/50">
          <div className="w-72 bg-white dark:bg-slate-900 h-full p-5 flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandLogo sizeClass="w-8 h-8" />
                  <span className="text-base font-bold font-display truncate">{t.brandName}</span>
                </div>
                <button
                  type="button"
                  aria-label="Tutup menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-lg text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        activeTab === item.id
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Bahasa Mobile"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                  className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs"
                >
                  <option value="id">ID</option>
                  <option value="en">EN</option>
                  <option value="ar">AR</option>
                </select>
                <select
                  aria-label="Mata Uang Mobile"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs font-mono"
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="SAR">SAR</option>
                  <option value="DIRHAM">DIRHAM</option>
                </select>
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                {t.signOut}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb Left — Concise Single-Line Action Right */}
        <header className="h-14 px-4 md:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <BrandLogo sizeClass="w-7 h-7 lg:hidden" />
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
              <span className="text-slate-400">{t.brandName}</span>
              <span className="mx-2 text-slate-300 dark:text-slate-700">/</span>
              <span className="text-slate-900 dark:text-white font-semibold">
                {t.nav[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <Coins className="w-3.5 h-3.5 text-amber-600" />
              10 Dirham = 29.75gr
            </span>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Bell className="w-4 h-4 text-emerald-600" />
              <span className="hidden sm:inline">{t.common.notifications}</span>
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                  ({unreadCount})
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 md:p-8 md:pb-24 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              language={language}
              currency={currency}
              onNavigate={setActiveTab}
              onNotify={pushNotification}
            />
          )}
          {activeTab === 'marketplace' && (
            <MarketplaceView
              language={language}
              currency={currency}
              onNotify={pushNotification}
            />
          )}
          {activeTab === 'finance' && (
            <FinanceLedgerView
              language={language}
              currency={currency}
              onNotify={pushNotification}
            />
          )}
          {activeTab === 'community' && (
            <CommunityView
              language={language}
              currency={currency}
              onNotify={pushNotification}
            />
          )}
          {activeTab === 'team' && <TeamRbacView language={language} />}
          {activeTab === 'security' && (
            <SecurityBackupView
              language={language}
              autoBackupEnabled={autoBackupEnabled}
              onToggleAutoBackup={setAutoBackupEnabled}
              onNotify={pushNotification}
            />
          )}
        </main>
      </div>

      {/* Live Toast Alert */}
      {activeToast && (
        <div className="fixed bottom-20 end-5 z-40 max-w-sm rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-4 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {activeToast.title}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {activeToast.body}
              </p>
            </div>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setActiveToast(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <VirtualAssistantWidget
        language={language}
        currency={currency}
        activeTab={activeTab}
        userProfile={userProfile}
        products={products}
        transactions={transactions}
        jamaahList={jamaahList}
        events={events}
        recurringPlans={recurringPlans}
        qrisProfiles={qrisProfiles}
        teamUsers={teamUsers}
        backups={backups}
        onNavigate={setActiveTab}
      />

      <NotificationDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={notifications}
        preferences={notifPrefs}
        onUpdatePreferences={setNotifPrefs}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <IslamicityWorkspace />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
