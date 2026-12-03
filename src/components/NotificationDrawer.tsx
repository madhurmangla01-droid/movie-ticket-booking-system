import { useEffect } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { useSocket } from '../context/SocketContext';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function NotificationDrawer({ open, onClose }: Props) {
  const { notifications, markAsRead, removeNotification } = useSocket();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Notifications"
        className="w-full max-w-md h-full bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800 flex flex-col"
      >
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              Notifications
            </h2>
            <p className="text-xs text-zinc-500">
              Booking alerts, showtime reminders, and offers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-800/80">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500">
              You have no notifications yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-5 transition-colors ${
                  n.read ? 'opacity-70' : 'bg-amber-500/5 dark:bg-amber-500/5'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-amber-600 dark:text-amber-400 capitalize mb-0.5">
                      {n.type} · {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                      {n.title}
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markAsRead(n.id)}
                        aria-label="Mark as read"
                        className="p-1.5 rounded-md text-zinc-500 hover:text-emerald-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                    {n.userId !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => removeNotification(n.id)}
                        aria-label="Delete notification"
                        className="p-1.5 rounded-md text-zinc-500 hover:text-rose-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
