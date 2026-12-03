import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  BookmarkCheck,
  CalendarClock,
  Check,
  Clock,
  Eye,
  Film,
  Share2,
  Star,
  ThumbsUp,
  Ticket,
  Trash2,
} from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { ContentCard } from '../components/ContentCard';
import { TitleArtwork } from '../components/TitleArtwork';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../lib/api';
import { ContentItem, NotificationItem, ReviewItem, ScreeningSummary } from '../types/cineverse';

function formatDurationLong(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m (${mins} min)` : `${m} min`;
}

export function TitleDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, toggleWatchlist, toggleReminder } = useAuth();
  const { pushLocalNotification } = useSocket();

  const [item, setItem] = useState<ContentItem | null>(null);
  const [similar, setSimilar] = useState<ContentItem[]>([]);
  const [screenings, setScreenings] = useState<ScreeningSummary[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [reviewSort, setReviewSort] = useState<'newest' | 'highest' | 'helpful'>('newest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string>('');
  const [activeSeason, setActiveSeason] = useState(1);
  const [showTrailer, setShowTrailer] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Review & Feedback composer
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [hasSpoiler, setHasSpoiler] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [feedbackThanks, setFeedbackThanks] = useState<string | null>(null);
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);
  const [joinedWaitlists, setJoinedWaitlists] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const [detRes, scrRes, revRes] = await Promise.all([
          apiRequest<{ item: ContentItem; similar: ContentItem[] }>(`/api/content/${id}`),
          apiRequest<{ screenings: ScreeningSummary[] }>(`/api/screenings?contentId=${id}`),
          apiRequest<{ reviews: ReviewItem[] }>(`/api/reviews/${id}?sort=${reviewSort}`),
        ]);
        if (!cancelled) {
          setItem(detRes.item);
          setSimilar(detRes.similar);
          setScreenings(scrRes.screenings);
          setReviews(revRes.reviews);
          const allDates = Array.from(
            new Set(scrRes.screenings.map((s) => s.showDate))
          ).sort();
          if (allDates.length > 0) setSelectedDate(allDates[0]);
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load title');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [id, reviewSort]);

  const availableDates = useMemo(
    () => Array.from(new Set(screenings.map((s) => s.showDate))).sort(),
    [screenings]
  );

  const showtimesForDate = useMemo(() => {
    const dateTarget = selectedDate || availableDates[0];
    const matching = screenings.filter((s) => !dateTarget || s.showDate === dateTarget);
    const seen = new Set<string>();
    return matching
      .filter((s) => {
        const key = `${s.startTime}|${s.format}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [screenings, selectedDate, availableDates]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    if (!item) return;
    setReviewMsg(null);
    setFeedbackThanks(null);
    try {
      const res = await apiRequest<{ review: ReviewItem; notification?: NotificationItem }>(
        `/api/reviews/${item.id}`,
        {
          method: 'POST',
          body: JSON.stringify({ rating, comment, hasSpoiler }),
        }
      );
      setReviews((prev) => [res.review, ...prev]);
      setComment('');
      setHasSpoiler(false);
      if (res.notification) {
        pushLocalNotification(res.notification);
      }
      setFeedbackThanks(
        `Thank you for your feedback on "${item.title}"! We have sent a thank-you notification to your inbox.`
      );
    } catch (err: unknown) {
      setReviewMsg(err instanceof Error ? err.message : 'Could not post feedback');
    }
  };

  const handleHelpful = async (reviewId: string) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    const res = await apiRequest<{ helpfulCount: number }>(`/api/reviews/${reviewId}/helpful`, {
      method: 'POST',
    });
    setReviews((prev) =>
      prev.map((r) => (r.id === reviewId ? { ...r, helpfulCount: res.helpfulCount } : r))
    );
  };

  const handleDeleteReview = async (reviewId: string) => {
    await apiRequest(`/api/reviews/${reviewId}`, { method: 'DELETE' });
    setReviews((prev) => prev.filter((r) => r.id !== reviewId));
  };

  const handleJoinWaitlist = async (screeningId: string) => {
    if (!user) {
      navigate('/auth', { state: { redirectTo: `/title/${id}` } });
      return;
    }
    setWaitlistMsg(null);
    try {
      const res = await apiRequest<{ joined: boolean; message: string }>(
        `/api/screenings/${screeningId}/waitlist`,
        { method: 'POST', body: JSON.stringify({ desiredSeats: 2 }) }
      );
      setJoinedWaitlists((prev) => ({ ...prev, [screeningId]: true }));
      setWaitlistMsg(res.message);
    } catch (err: unknown) {
      setWaitlistMsg(err instanceof Error ? err.message : 'Unable to join waitlist');
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <BackButton />
        <div className="h-[360px] rounded-3xl cinema-shimmer border border-slate-200/70 dark:border-zinc-800/70" />
        <div className="h-32 rounded-3xl cinema-shimmer border border-slate-200/70 dark:border-zinc-800/70" />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="flex justify-center">
          <BackButton fallbackTo="/" />
        </div>
        <h1 className="font-display text-2xl font-bold">{error || 'Title not found'}</h1>
      </div>
    );
  }

  const isSaved = Boolean(user?.watchlist?.includes(item.id));
  const isReminded = Boolean(user?.reminders?.includes(item.id));
  const firstScreening = screenings[0];

  return (
    <div className="min-h-screen">
      {/* Backdrop Banner */}
      <section className="relative min-h-[460px] bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0 scale-105 blur-[2px] opacity-80">
          <TitleArtwork item={item} variant="backdrop" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/75 to-black/40" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
          <BackButton variant="overlay" fallbackTo="/" />

          <div className="flex flex-col md:flex-row items-start md:items-end gap-8">
            <div className="w-44 sm:w-56 aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 shadow-2xl shrink-0">
              <TitleArtwork item={item} variant="poster" />
            </div>

            <div className="flex-1 text-white space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-amber-300 font-medium">
                <span>{item.category}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{item.type}</span>
                <span aria-hidden="true">·</span>
                <span>{item.genres.join(' / ')}</span>
                <span aria-hidden="true">·</span>
                <span>{item.ageRating}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatDurationLong(item.durationMinutes)}</span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-balance">
                {item.title}
              </h1>
              <p className="text-base text-zinc-300 italic">{item.tagline}</p>
              <p className="text-sm text-zinc-300 leading-relaxed max-w-2xl">
                {item.synopsis}
              </p>

              <div className="flex flex-wrap items-center gap-6 text-xs text-zinc-300 pt-1">
                <span>Director: <strong className="text-white">{item.director}</strong></span>
                <span>Producer: <strong className="text-white">{item.producer}</strong></span>
                <span>Release: <strong className="text-white tabular-nums">{item.releaseDate}</strong></span>
                {item.rating > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold tabular-nums">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    {item.rating.toFixed(1)} ({item.reviewCount} reviews)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {!item.comingSoon && firstScreening ? (
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('showtimes-section');
                      el?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="px-6 py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center gap-2"
                  >
                    <Ticket className="w-4 h-4" />
                    <span>Book Tickets</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user) {
                        navigate('/auth');
                        return;
                      }
                      await toggleReminder(item);
                    }}
                    className="px-6 py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center gap-2"
                  >
                    <Bell className="w-4 h-4" />
                    <span>{isReminded ? 'Release Reminder Active' : 'Notify Me on Release'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowTrailer((v) => !v)}
                  className="px-5 py-3 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-white text-sm font-medium hover:bg-white/20 transition-colors inline-flex items-center gap-2"
                >
                  <Film className="w-4 h-4" />
                  <span>{showTrailer ? 'Hide Trailer' : 'Watch Trailer'}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const url = window.location.href;
                    if (navigator.share) {
                      await navigator.share({ title: item.title, url }).catch(() => {});
                    } else {
                      await navigator.clipboard?.writeText(url).catch(() => {});
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }
                  }}
                  className="px-4 py-3 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-white text-sm font-medium hover:bg-white/20 transition-colors inline-flex items-center gap-2"
                >
                  {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
                  <span>{copiedLink ? 'Link Copied' : 'Share'}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (!user) {
                      navigate('/auth');
                      return;
                    }
                    await toggleWatchlist(item);
                  }}
                  className="px-4 py-3 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-white text-sm font-medium hover:bg-white/20 transition-colors inline-flex items-center gap-2"
                >
                  {isSaved ? <BookmarkCheck className="w-4 h-4 text-amber-400" /> : <Bookmark className="w-4 h-4" />}
                  <span>{isSaved ? 'In Watchlist' : 'Watchlist'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14">
        {/* Screening Schedule Overview: Start Time, End Time & Next Show */}
        {!item.comingSoon && firstScreening && (
          <section className="rounded-2xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-zinc-900/70 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <CalendarClock className="w-5 h-5 text-amber-600 dark:text-amber-500 shrink-0" />
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">Schedule & Show Timings</h2>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Next available screening ({firstScreening.screenName})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/seats/${firstScreening.id}`)}
                className="px-5 py-2.5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Ticket className="w-4 h-4" />
                <span>Book Next Show ({firstScreening.startTime})</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-amber-200/80 dark:border-zinc-800">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Start Time</div>
                <div className="font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white mt-0.5">
                  {firstScreening.startTime}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">End Time</div>
                <div className="font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white mt-0.5">
                  {firstScreening.endTime}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Schedule Date & Format</div>
                <div className="text-sm font-semibold tabular-nums mt-0.5 text-slate-900 dark:text-zinc-100">
                  {firstScreening.showDate} · {firstScreening.format}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Total Duration</div>
                <div className="text-sm font-semibold tabular-nums mt-0.5 inline-flex items-center gap-1.5 text-slate-900 dark:text-zinc-100">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  {formatDurationLong(item.durationMinutes)}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Story & Details */}
        <section className="rounded-2xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 sm:p-8 space-y-5 shadow-[0_8px_28px_-12px_rgba(15,23,42,0.07)] dark:shadow-none">
          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">Story & Details</h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-zinc-300 leading-relaxed max-w-4xl">
              {item.synopsis}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-slate-200 dark:border-zinc-800 text-xs">
            <div>
              <span className="text-slate-500 dark:text-zinc-400 block">Category</span>
              <span className="font-semibold text-slate-900 dark:text-zinc-100">{item.category}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-zinc-400 block">Duration</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">{formatDurationLong(item.durationMinutes)}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-zinc-400 block">Genres</span>
              <span className="font-semibold text-slate-900 dark:text-zinc-100">{item.genres.join(', ')}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-zinc-400 block">Release Date</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">{item.releaseDate}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-zinc-400 block">Director</span>
              <span className="font-semibold text-slate-900 dark:text-zinc-100">{item.director}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-zinc-400 block">Formats</span>
              <span className="font-semibold text-slate-900 dark:text-zinc-100">{item.formats.join(' · ')}</span>
            </div>
          </div>
        </section>

        {/* Embedded Trailer */}
        {showTrailer && (
          <section className="rounded-2xl overflow-hidden border border-stone-200 dark:border-zinc-800 bg-black aspect-video max-w-4xl">
            <iframe
              src={item.trailerEmbedUrl}
              title={`${item.title} trailer`}
              className="w-full h-full"
              allowFullScreen
            />
          </section>
        )}

        {/* Actors Involved & Creative Team */}
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold">Actors Involved & Creative Team</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {item.cast.map((member) => (
              <div
                key={member.name}
                className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 flex items-center gap-3.5"
              >
                <div className="w-11 h-11 rounded-full bg-stone-200 dark:bg-zinc-800 flex items-center justify-center font-display font-bold text-sm text-stone-800 dark:text-amber-400 shrink-0">
                  {member.initials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{member.name}</div>
                  <div className="text-xs text-stone-500 dark:text-zinc-400 truncate">{member.role}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Seasons & Episodes (for Cartoons) */}
        {item.seasons && item.seasons.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold">
                  {item.type === 'tv' ? 'Seasons & Episodes (TV Series)' : 'Seasons & Episodes'}
                </h2>
                <p className="text-xs text-stone-500 dark:text-zinc-400">
                  Full episode guide — theatrical fan screenings and finale marathons available to book below.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800">
                {item.seasons.map((s) => (
                  <button
                    key={s.season}
                    type="button"
                    onClick={() => setActiveSeason(s.season)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                      activeSeason === s.season
                        ? 'bg-white dark:bg-zinc-800 text-stone-950 dark:text-white shadow-sm'
                        : 'text-stone-500 dark:text-zinc-400'
                    }`}
                  >
                    Season {s.season}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {item.seasons
                .find((s) => s.season === activeSeason)
                ?.episodes.map((ep) => (
                  <div
                    key={ep.number}
                    className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs text-stone-500 dark:text-zinc-400">
                      <span className="font-medium text-amber-500">Episode {ep.number}</span>
                      <span className="tabular-nums">{ep.duration}</span>
                    </div>
                    <h3 className="font-display font-semibold text-base">{ep.title}</h3>
                    <p className="text-xs text-stone-600 dark:text-zinc-400">{ep.synopsis}</p>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Showtimes Section */}
        {!item.comingSoon && (
          <section id="showtimes-section" className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold">Select Showtime</h2>
                <p className="text-xs text-stone-500 dark:text-zinc-400">
                  Live seat counts update automatically across all auditoriums.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 self-start">
                {availableDates.map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => setSelectedDate(dt)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums ${
                      selectedDate === dt
                        ? 'bg-white dark:bg-zinc-800 text-stone-950 dark:text-white shadow-sm'
                        : 'text-stone-500 dark:text-zinc-400'
                    }`}
                  >
                    {dt}
                  </button>
                ))}
              </div>
            </div>

            {waitlistMsg && (
              <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
                {waitlistMsg}
              </div>
            )}

            {showtimesForDate.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-sm text-stone-500">
                No screenings scheduled on this date. Select another date above.
              </div>
            ) : (
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div>
                  <h3 className="font-display font-bold text-lg">Available Showtimes</h3>
                  <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                    {showtimesForDate[0].screenName} · From ₹{showtimesForDate[0].priceMap.Standard}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  {showtimesForDate.map((slot) => {
                        const isSoldOut = slot.availableCount === 0;
                        const isPausedOrCancelled = Boolean(slot.paused || slot.cancelled);
                        const isWaitlisted = Boolean(joinedWaitlists[slot.id]);
                        return (
                          <div key={slot.id} className="flex flex-col gap-1.5">
                            <button
                              type="button"
                              disabled={isPausedOrCancelled}
                              onClick={() => navigate(`/seats/${slot.id}`)}
                              className={`px-4 py-2.5 rounded-xl border transition-colors text-left ${
                                isPausedOrCancelled
                                  ? 'border-zinc-300 dark:border-zinc-800 opacity-55 cursor-not-allowed'
                                  : isSoldOut
                                  ? 'border-rose-500/40 bg-rose-500/5 hover:border-rose-500'
                                  : 'border-stone-300 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-500/10'
                              }`}
                            >
                              <div className="font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-white">
                                {slot.startTime} – {slot.endTime}
                              </div>
                              <div className="text-[11px] text-stone-500 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5">
                                <span>{slot.format}</span>
                                <span>·</span>
                                {slot.cancelled ? (
                                  <span className="text-rose-500 font-semibold">Cancelled</span>
                                ) : slot.paused ? (
                                  <span className="text-amber-500 font-semibold">Paused</span>
                                ) : isSoldOut ? (
                                  <span className="text-rose-500 font-semibold">Sold Out</span>
                                ) : (
                                  <span className={slot.availableCount <= 10 ? 'text-amber-500 font-semibold' : ''}>
                                    {slot.availableCount} left
                                  </span>
                                )}
                              </div>
                            </button>
                            {isSoldOut && !isPausedOrCancelled && (
                              <button
                                type="button"
                                disabled={isWaitlisted}
                                onClick={() => handleJoinWaitlist(slot.id)}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                                  isWaitlisted
                                    ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                                    : 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                                }`}
                              >
                                {isWaitlisted ? 'Waitlist Active' : 'Join Waitlist'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Public Reviews & Community Feedback */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold">Audience Reviews & Feedback</h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                Share your feedback below — every submission sends a confirmation notification to your inbox.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 self-start">
              {(['newest', 'highest', 'helpful'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setReviewSort(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                    reviewSort === s
                      ? 'bg-white dark:bg-zinc-800 text-stone-950 dark:text-white shadow-sm'
                      : 'text-stone-500 dark:text-zinc-400'
                  }`}
                >
                  {s === 'highest' ? 'Highest Rated' : s === 'helpful' ? 'Most Helpful' : 'Newest'}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSubmitReview}
            className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Your Rating:</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`Rate ${n} stars`}
                    className="p-1"
                  >
                    <Star
                      className={`w-5 h-5 ${
                        n <= rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-400'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-stone-600 dark:text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasSpoiler}
                  onChange={(e) => setHasSpoiler(e.target.checked)}
                  className="rounded border-zinc-400 text-amber-500 focus:ring-amber-500"
                />
                <span>Contains plot spoilers</span>
              </label>
            </div>

            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={user ? 'Share your review on direction, story, or performances…' : 'Sign in to submit feedback…'}
              className="w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {reviewMsg && <div className="text-xs text-rose-500">{reviewMsg}</div>}
            {feedbackThanks && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                {feedbackThanks}
              </div>
            )}
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
            >
              Submit Feedback
            </button>
          </form>

          <div className="space-y-4">
            {reviews.length === 0 ? (
              <div className="text-sm text-stone-500 dark:text-zinc-400">Be the first to review {item.title}.</div>
            ) : (
              reviews.map((rev) => {
                const isSpoilerHidden = rev.hasSpoiler && !revealedSpoilers[rev.id];
                return (
                  <div
                    key={rev.id}
                    className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 p-5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-sm text-stone-950 dark:text-white">
                          {rev.userName}
                        </span>
                        {rev.verifiedBooking && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            · Verified Ticket Holder
                          </span>
                        )}
                        <span className="text-stone-500 dark:text-zinc-400">
                          · {new Date(rev.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-500 tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {rev.rating}/5
                        </span>
                        {user && (user.uid === rev.userId || user.role === 'admin') && (
                          <button
                            type="button"
                            onClick={() => handleDeleteReview(rev.id)}
                            aria-label="Delete review"
                            className="p-1 text-stone-400 hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isSpoilerHidden ? (
                      <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-stone-100 dark:bg-zinc-900">
                        <span className="text-xs text-stone-500 dark:text-zinc-400">
                          This review contains spoilers.
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSpoilers((p) => ({ ...p, [rev.id]: true }))
                          }
                          className="text-xs font-semibold text-amber-500 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Reveal</span>
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-stone-700 dark:text-zinc-300 leading-relaxed">
                        {rev.comment}
                      </p>
                    )}

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => handleHelpful(rev.id)}
                        className="text-xs text-stone-500 dark:text-zinc-400 hover:text-amber-500 inline-flex items-center gap-1.5 tabular-nums"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>Helpful ({rev.helpfulCount})</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Similar Titles */}
        {similar.length > 0 && (
          <section className="space-y-5">
            <h2 className="font-display text-2xl font-bold">More Like This</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
              {similar.map((s) => (
                <ContentCard key={s.id} item={s} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
