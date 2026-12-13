import { Bell, CheckCheck, X } from 'lucide-react';
import type { NotificationPreferences, SmartNotification } from '../types/islamicity';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: SmartNotification[];
  preferences: NotificationPreferences;
  onUpdatePreferences: (next: NotificationPreferences) => void;
  onMarkAllRead: () => void;
}

export function NotificationDrawer({
  open,
  onClose,
  notifications,
  preferences,
  onUpdatePreferences,
  onMarkAllRead,
}: NotificationDrawerProps) {
  if (!open) return null;

  async function handleEnableBrowserPush(checked: boolean) {
    if (checked && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    onUpdatePreferences({ ...preferences, browserPush: checked });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col justify-between shadow-2xl">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Notifikasi Push Pintar
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 text-xs inline-flex items-center gap-1"
            >
              <CheckCheck className="w-4 h-4" />
              Tandai dibaca
            </button>
            <button
              type="button"
              aria-label="Tutup panel notifikasi"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Preferences */}
          <div className="space-y-2.5 pb-4 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Preferensi Pemicu Notifikasi Peristiwa Penting
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  { key: 'sale', label: 'Transaksi POS & Niaga' },
                  { key: 'donation', label: 'Donasi ZISWAF Masuk' },
                  { key: 'stock', label: 'Peringatan Stok Menipis' },
                  { key: 'event', label: 'Pengingat Kajian & UKM' },
                  { key: 'backup', label: 'Pencadangan Otomatis' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={preferences[item.key]}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        [item.key]: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                  />
                  <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
                </label>
              ))}
              <label className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferences.browserPush}
                  onChange={(e) => void handleEnableBrowserPush(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
                <span className="text-slate-700 dark:text-slate-200">Push Browser Native</span>
              </label>
            </div>
          </div>

          {/* Notification Feed */}
          <div className="space-y-3">
            {notifications.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">
                Belum ada notifikasi aktivitas terbaru.
              </p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3.5 rounded-lg border transition-colors ${
                    n.read
                      ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {n.title}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {n.timestamp}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{n.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
