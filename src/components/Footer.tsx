import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  ADMIN_LOCK_EVENT,
  apiRequest,
  getLocalAdminLockUntil,
  setLocalAdminLockUntil,
} from '../lib/api';

interface FooterProps {
  onOpenFeedback?: () => void;
}

const FOOTER_CATEGORIES = [
  'Trending Movies',
  'New Movies',
  'TV Shows',
  'Bollywood',
  'Hollywood',
  'South Indian Movies',
  'Funny Movies',
  'Cartoon',
];

function formatCountdown(seconds: number) {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function Footer({ onOpenFeedback }: FooterProps) {
  const { user } = useAuth();
  const [lockedUntil, setLockedUntil] = useState<number | null>(() => getLocalAdminLockUntil());
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const until = getLocalAdminLockUntil();
    return until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  });

  useEffect(() => {
    let cancelled = false;
    async function syncLock() {
      try {
        const res = await apiRequest<{
          locked: boolean;
          lockedUntil: number | null;
          remainingSeconds: number;
        }>('/api/admin/auth/lock-status');
        if (!cancelled) {
          if (res.locked && res.lockedUntil) {
            setLocalAdminLockUntil(res.lockedUntil);
            setLockedUntil(res.lockedUntil);
            setRemainingSeconds(res.remainingSeconds);
          } else {
            setLocalAdminLockUntil(null);
            setLockedUntil(null);
            setRemainingSeconds(0);
          }
        }
      } catch {
        // ignore network hiccup
      }
    }
    void syncLock();

    const onLockChange = (e: Event) => {
      const detail = (e as CustomEvent<{ lockedUntil: number | null }>).detail;
      const until = detail?.lockedUntil ?? getLocalAdminLockUntil();
      setLockedUntil(until);
      setRemainingSeconds(until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0);
    };
    window.addEventListener(ADMIN_LOCK_EVENT, onLockChange);
    return () => {
      cancelled = true;
      window.removeEventListener(ADMIN_LOCK_EVENT, onLockChange);
    };
  }, []);

  useEffect(() => {
    if (!lockedUntil) {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setRemainingSeconds(rem);
      if (rem === 0) {
        setLocalAdminLockUntil(null);
        setLockedUntil(null);
        // Double-check server lock status once timer finishes
        void apiRequest<{ locked: boolean; lockedUntil: number | null; remainingSeconds: number }>(
          '/api/admin/auth/lock-status'
        )
          .then((res) => {
            if (res.locked && res.lockedUntil) {
              setLocalAdminLockUntil(res.lockedUntil);
              setLockedUntil(res.lockedUntil);
              setRemainingSeconds(res.remainingSeconds);
            }
          })
          .catch(() => {});
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const isLocked = Boolean(lockedUntil && remainingSeconds > 0);
  const adminTarget = user?.role === 'admin' ? '/admin' : '/admin/login';

  return (
    <footer className="border-t border-slate-200/80 dark:border-zinc-800/80 bg-slate-50/80 dark:bg-[#09090B] mt-20 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        <div>
          <div className="font-display text-lg font-bold text-slate-950 dark:text-white mb-2 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.7)] inline-block" aria-hidden="true" />
            <span>CineVerse</span>
          </div>
          <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed max-w-xs">
            Curated cinema, TV series, and family animation discovery with live theatrical seat booking.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Live Seat Sync · 20-Layer Shield</span>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-200 mb-3">
            Explore
          </h4>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-zinc-400">
            <li><Link to="/" className="hover:text-slate-950 dark:hover:text-white transition-colors">Discover Titles</Link></li>
            <li><Link to="/showtimes" className="hover:text-slate-950 dark:hover:text-white transition-colors">Browse Showtimes</Link></li>
            <li><Link to="/bookings" className="hover:text-slate-950 dark:hover:text-white transition-colors">My Bookings</Link></li>
            {onOpenFeedback && (
              <li>
                <button
                  type="button"
                  onClick={onOpenFeedback}
                  className="hover:text-slate-950 dark:hover:text-white transition-colors text-left"
                >
                  Share Feedback
                </button>
              </li>
            )}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-200 mb-3">
            Categories
          </h4>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-zinc-400">
            {FOOTER_CATEGORIES.map((category) => (
              <li key={category}>
                <Link
                  to={`/?category=${encodeURIComponent(category)}`}
                  className="hover:text-slate-950 dark:hover:text-white transition-colors"
                >
                  {category}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-200 mb-3">
            Account & Operations
          </h4>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-zinc-400">
            <li><Link to="/profile?setup=1" className="hover:text-slate-950 dark:hover:text-white transition-colors">Profile Setup & Preferences</Link></li>
            <li><Link to="/auth" className="hover:text-slate-950 dark:hover:text-white transition-colors">Sign In / Register</Link></li>
            {!isLocked && (
              <li>
                <Link
                  to={adminTarget}
                  className="text-amber-600 dark:text-amber-400 hover:underline font-medium"
                >
                  Admin
                </Link>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-slate-200/80 dark:border-zinc-800/80 py-5 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-500">
        <span>© {new Date().getFullYear()} CineVerse Theatrical Booking</span>
        <span>All ticket pricing, seat locks, and schedules verified server-side.</span>
      </div>
    </footer>
  );
}
