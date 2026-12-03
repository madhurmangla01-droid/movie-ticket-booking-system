import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Menu, Moon, Search, Sun, UserCog, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';

interface HeaderProps {
  onOpenNotifications: () => void;
  onOpenCommandPalette?: () => void;
}

export function Header({ onOpenNotifications, onOpenCommandPalette }: HeaderProps) {
  const { user, updateProfile } = useAuth();
  const { unreadCount, liveBanner, dismissBanner } = useSocket();
  const { resolvedTheme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const navItems = [
    { label: 'Discover', to: '/' },
    { label: 'Showtimes', to: '/showtimes' },
    { label: 'My Bookings', to: '/bookings' },
    { label: 'Profile', to: '/profile' },
  ];

  const handleToggleDarkMode = () => {
    const nextMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    if (user) {
      void updateProfile({ theme: nextMode }).catch(() => {});
    }
  };

  return (
    <>
      {liveBanner && (
        <div className="bg-amber-500 text-zinc-950 px-4 py-2 text-xs sm:text-sm font-medium flex items-center justify-between gap-4">
          <div className="max-w-7xl mx-auto flex items-center gap-2 truncate">
            <span className="font-semibold shrink-0">{liveBanner.title}:</span>
            <span className="truncate">{liveBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={dismissBanner}
            aria-label="Dismiss announcement"
            className="p-1 rounded hover:bg-black/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-zinc-800/80 bg-white/92 dark:bg-[#09090B]/88 backdrop-blur-xl shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)] dark:shadow-none transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="font-display text-xl font-extrabold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2.5 group"
          >
            <span
              className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.75)] group-hover:scale-110 transition-transform inline-block"
              aria-hidden="true"
            />
            <span>CineVerse</span>
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-1.5 text-sm font-medium">
            {navItems.map((item) => {
              const active =
                item.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`px-3.5 py-1.5 rounded-xl whitespace-nowrap shrink-0 transition-all ${
                    active
                      ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25 font-semibold shadow-[0_0_16px_-6px_rgba(245,158,11,0.45)]'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-zinc-900/80 border border-transparent'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Quick Command, Theme switch, notifications, user name & Profile Setup */}
          <div className="flex items-center gap-2 shrink-0">
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Open quick command palette"
                title="Quick search & commands (Ctrl+K)"
                className="hidden lg:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/90 dark:bg-zinc-900/90 text-xs text-slate-500 dark:text-zinc-400 hover:border-amber-500 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Quick Jump</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 text-[10px] font-mono">
                  {isMac ? '⌘K' : 'Ctrl K'}
                </kbd>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleDarkMode}
              aria-pressed={resolvedTheme === 'dark'}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:border-amber-500 transition-colors inline-flex items-center justify-center shrink-0"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open notifications"
              className="relative p-2 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {user ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 text-xs font-semibold hover:border-amber-500 transition-colors whitespace-nowrap shrink-0 max-w-[140px] truncate flex items-center gap-2 shadow-xs dark:shadow-none"
                >
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-bold flex items-center justify-center shrink-0">
                    {user.displayName.charAt(0).toUpperCase()}
                  </span>
                  <span className="truncate">{user.displayName}</span>
                </button>
                <Link
                  to="/profile?setup=1"
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <UserCog className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Profile Setup</span>
                  <span className="sm:hidden">Setup</span>
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/auth"
                  className="px-3.5 py-2 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  to="/profile?setup=1"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-transparent text-slate-700 dark:text-zinc-200 text-xs font-semibold hover:border-amber-500 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs dark:shadow-none"
                >
                  <UserCog className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Profile Setup</span>
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200/80 dark:border-zinc-800/80 px-4 py-3 flex flex-col gap-1 glass-surface">
            {navItems.map((item) => {
              const active =
                item.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400 font-semibold'
                      : 'text-slate-800 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              to="/profile?setup=1"
              onClick={() => setMobileOpen(false)}
              className="px-3 py-2.5 rounded-lg text-sm font-semibold text-amber-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              Profile Setup
            </Link>
          </div>
        )}
      </header>
    </>
  );
}
