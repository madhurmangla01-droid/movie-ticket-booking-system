import { Link } from 'react-router-dom';
import { CalendarClock, Film, Home } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="min-h-[74vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 backdrop-blur-xl p-8 sm:p-10 text-center space-y-5 cinema-hero-glow">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
          <Film className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <div className="font-mono text-xs font-semibold uppercase tracking-widest text-amber-500">
            Error 404
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
            Scene Not Found
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            The page you’re looking for isn’t playing here. Let’s get you back to the main marquee.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/"
            className="px-5 py-2.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400 transition-colors inline-flex items-center gap-1.5"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Back to Discover</span>
          </Link>
          <Link
            to="/showtimes"
            className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold hover:border-amber-500 transition-colors inline-flex items-center gap-1.5"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Browse Showtimes</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
