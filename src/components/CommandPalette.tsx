import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  Compass,
  Film,
  Moon,
  Search,
  Sun,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../lib/api';
import { ContentItem } from '../types/cineverse';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<ContentItem[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setTimeout(() => inputRef.current?.focus(), 20);
    if (catalog.length === 0) {
      void apiRequest<{ items: ContentItem[] }>('/api/content')
        .then((res) => setCatalog(res.items || []))
        .catch(() => {});
    }
  }, [open, catalog.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const quickActions = useMemo(
    () => [
      { label: 'Discover Movies & Shows', sub: 'Home', icon: Compass, action: () => navigate('/') },
      { label: 'Browse All Showtimes', sub: 'Schedule', icon: CalendarClock, action: () => navigate('/showtimes') },
      { label: 'View My Bookings', sub: 'Tickets', icon: Ticket, action: () => navigate('/bookings') },
      { label: 'Profile & Watchlist', sub: 'Account', icon: User, action: () => navigate('/profile') },
      {
        label: resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        sub: 'Appearance',
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        action: () => toggleTheme(),
      },
    ],
    [navigate, resolvedTheme, toggleTheme]
  );

  const filteredTitles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 5);
    return catalog
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.genres.some((g) => g.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [catalog, query]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return quickActions;
    return quickActions.filter((a) => a.label.toLowerCase().includes(q));
  }, [quickActions, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/65 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Quick Command Palette"
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden cinema-hero-glow"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-zinc-800">
          <Search className="w-4 h-4 text-amber-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, jump to a page, or toggle theme…"
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {filteredTitles.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                Titles
              </div>
              <div className="space-y-0.5">
                {filteredTitles.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigate(`/title/${item.id}`);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-amber-500/10 text-left transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Film className="w-4 h-4 text-amber-500 shrink-0" />
                      <span className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate group-hover:text-amber-600 dark:group-hover:text-amber-400">
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 shrink-0">
                      {item.category}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredActions.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                Quick Actions
              </div>
              <div className="space-y-0.5">
                {filteredActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.label}
                      type="button"
                      onClick={() => {
                        act.action();
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-900 text-left transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                        <span className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                          {act.label}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500">{act.sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-400 dark:text-zinc-500">
          <span>Click any result to jump immediately</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
}
