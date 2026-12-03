import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackButton } from '../components/BackButton';
import { apiRequest } from '../lib/api';
import { ScreeningSummary } from '../types/cineverse';

export function ShowtimesPage() {
  const navigate = useNavigate();
  const [screenings, setScreenings] = useState<ScreeningSummary[]>([]);
  const [formatFilter, setFormatFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await apiRequest<{ screenings: ScreeningSummary[] }>('/api/screenings');
        if (!cancelled) {
          setScreenings(res.screenings);
          const dates = Array.from(new Set(res.screenings.map((s) => s.showDate))).sort();
          if (dates.length > 0 && !dates.includes(dateFilter)) {
            setDateFilter(dates[0]);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const dates = useMemo(
    () => Array.from(new Set(screenings.map((s) => s.showDate))).sort(),
    [screenings]
  );

  const groupedByTitle = useMemo(() => {
    const filtered = screenings.filter((s) => {
      if (dateFilter && s.showDate !== dateFilter) return false;
      if (formatFilter !== 'all' && s.format !== formatFilter) return false;
      return true;
    });
    const map = new Map<string, ScreeningSummary[]>();
    const seenSlots = new Set<string>();
    for (const s of filtered) {
      const key = s.contentTitle || s.contentId;
      const slotKey = `${key}|${s.showDate}|${s.startTime}|${s.format}`;
      if (seenSlots.has(slotKey)) continue;
      seenSlots.add(slotKey);
      const list = map.get(key) || [];
      list.push(s);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [screenings, dateFilter, formatFilter]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <BackButton fallbackTo="/" className="mt-1" />
          <div>
            <h1 className="font-display text-3xl font-bold">Now Playing Showtimes</h1>
            <p className="text-sm text-stone-500 dark:text-zinc-400 mt-1">
              Browse live showtime schedules across IMAX, Dolby Atmos, 4DX, and 2D screens.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            aria-label="Format"
            className="px-3.5 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
          >
            <option value="all">All Formats</option>
            <option value="IMAX 2D">IMAX 2D</option>
            <option value="IMAX 3D">IMAX 3D</option>
            <option value="Dolby Atmos">Dolby Atmos</option>
            <option value="4DX">4DX</option>
            <option value="2D">2D</option>
          </select>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 max-w-full">
            {dates.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDateFilter(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums ${
                  dateFilter === d
                    ? 'bg-white dark:bg-zinc-800 text-stone-950 dark:text-white shadow-sm'
                    : 'text-stone-500 dark:text-zinc-400'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl cinema-shimmer border border-stone-200/70 dark:border-zinc-800/70" />
          ))}
        </div>
      ) : groupedByTitle.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 p-12 text-center text-sm text-stone-500">
          No showtimes match the selected format or date.
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByTitle.map(([title, slots]) => (
            <div
              key={title}
              className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-6 space-y-4 shadow-xs dark:shadow-none"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold">{title}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/title/${slots[0].contentId}`)}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  Title Details
                </button>
              </div>

              <div className="flex flex-wrap gap-3">
                {slots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={Boolean(slot.paused || slot.cancelled)}
                    onClick={() => navigate(`/seats/${slot.id}`)}
                    className={`px-4 py-2.5 rounded-xl border transition-colors text-left ${
                      slot.paused || slot.cancelled
                        ? 'border-zinc-300 dark:border-zinc-800 opacity-50 cursor-not-allowed'
                        : slot.availableCount === 0
                        ? 'border-rose-500/40 bg-rose-500/5 hover:border-rose-500'
                        : 'border-stone-300 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-500/10'
                    }`}
                  >
                    <div className="font-mono text-sm font-semibold tabular-nums">
                      {slot.startTime} – {slot.endTime}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-zinc-400 mt-0.5">
                      {slot.format} · ₹{slot.priceMap.Standard}+ ·{' '}
                      {slot.cancelled ? (
                        <span className="text-rose-500 font-semibold">Cancelled</span>
                      ) : slot.paused ? (
                        <span className="text-amber-500 font-semibold">Paused</span>
                      ) : slot.availableCount === 0 ? (
                        <span className="text-rose-500 font-semibold">Sold Out (Waitlist)</span>
                      ) : (
                        <span>{slot.availableCount} left</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
