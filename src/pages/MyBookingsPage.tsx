import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QrCode, Search, XCircle } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { DigitalTicketModal } from '../components/DigitalTicketModal';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { syncBookingToFirestore } from '../lib/firebase';
import { Booking } from '../types/cineverse';

export function MyBookingsPage() {
  const { user, isFirebaseSession } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tab, setTab] = useState<'upcoming' | 'completed' | 'cancelled'>('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTicket, setActiveTicket] = useState<Booking | null>(null);

  const loadBookings = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ bookings: Booking[] }>('/api/bookings');
      setBookings(res.bookings);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load bookings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      void loadBookings();
    } else {
      setLoading(false);
    }
  }, [user?.uid]);

  const handleCancel = async (booking: Booking) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ booking: Booking }>(`/api/bookings/${booking.id}/cancel`, {
        method: 'POST',
      });
      setBookings((prev) => prev.map((b) => (b.id === booking.id ? res.booking : b)));
      setConfirmCancelId(null);
      setNotice(`Booking ${booking.reference} cancelled. Refund initiated.`);
      if (isFirebaseSession && user) {
        void syncBookingToFirestore(user.uid, res.booking).catch(() => {});
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Cancellation failed');
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="flex justify-center">
          <BackButton fallbackTo="/" />
        </div>
        <h1 className="font-display text-2xl font-bold">Sign In to View Your Bookings</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Access your QR tickets, booking history, and cancellations.
        </p>
        <Link
          to="/auth"
          className="inline-block px-6 py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm"
        >
          Sign In
        </Link>
      </div>
    );
  }

  const filtered = bookings.filter((b) => {
    const matchesTab =
      tab === 'upcoming'
        ? b.bookingStatus === 'Confirmed' || b.bookingStatus === 'Pending'
        : tab === 'completed'
        ? b.bookingStatus === 'Completed'
        : b.bookingStatus === 'Cancelled' || b.bookingStatus === 'Refund Initiated';
    if (!matchesTab) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      b.reference.toLowerCase().includes(q) ||
      b.contentTitle.toLowerCase().includes(q) ||
      b.seats.some((s) => s.toLowerCase().includes(q))
    );
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <BackButton fallbackTo="/" className="mt-1" />
          <div>
            <h1 className="font-display text-3xl font-bold text-slate-950 dark:text-white">My Bookings</h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              View upcoming passes, download QR tickets, or manage cancellations.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 self-start">
          {(['upcoming', 'completed', 'cancelled'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize ${
                tab === t
                  ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-medium">
          {notice}
        </div>
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by booking reference, movie title, or seat…"
          aria-label="Search bookings"
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
        />
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="h-32 rounded-2xl cinema-shimmer border border-slate-200/70 dark:border-zinc-800/70" />
          <div className="h-32 rounded-2xl cinema-shimmer border border-slate-200/70 dark:border-zinc-800/70" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/40 p-12 text-center space-y-3">
          <p className="font-medium text-slate-900 dark:text-zinc-100">No {tab} bookings found</p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs"
          >
            Explore Movies & Shows
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((b) => (
            <div
              key={b.id}
              className="rounded-2xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-[0_6px_22px_-10px_rgba(15,23,42,0.08)] dark:shadow-none"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-amber-600 dark:text-amber-400 font-semibold">{b.reference}</span>
                  <span>·</span>
                  <span className="font-medium text-slate-700 dark:text-zinc-300">{b.bookingStatus}</span>
                  <span>·</span>
                  <span className="text-slate-500 dark:text-zinc-400">Payment: {b.paymentStatus}</span>
                  {b.rescheduleStatus && b.rescheduleStatus !== 'none' && (
                    <>
                      <span>·</span>
                      <span
                        className={`font-semibold ${
                          b.rescheduleStatus === 'approved'
                            ? 'text-emerald-500'
                            : b.rescheduleStatus === 'rejected'
                            ? 'text-rose-500'
                            : 'text-amber-500'
                        }`}
                      >
                        Reschedule {b.rescheduleStatus === 'requested' ? 'Pending Admin Approval' : b.rescheduleStatus}
                      </span>
                    </>
                  )}
                </div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">{b.contentTitle}</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {b.screenName} · {b.format}
                </p>
                <div className="text-xs text-slate-700 dark:text-zinc-300 pt-1 flex flex-wrap items-center gap-3 tabular-nums">
                  <span>{b.showDate} at {b.showTime}</span>
                  <span>·</span>
                  <span className="font-mono font-semibold">Seats: {b.seats.join(', ')}</span>
                  <span>·</span>
                  <span className="font-semibold">₹{b.totalAmount}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTicket(b)}
                  className="px-4 py-2 rounded-xl bg-slate-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Ticket & QR</span>
                </button>

                {b.bookingStatus === 'Confirmed' && (
                  confirmCancelId === b.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCancel(b)}
                        className="px-3 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600 transition-colors"
                      >
                        Confirm Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(null)}
                        className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmCancelId(b.id)}
                      className="px-3.5 py-2 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-rose-500/10"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTicket && (
        <DigitalTicketModal booking={activeTicket} onClose={() => setActiveTicket(null)} />
      )}
    </div>
  );
}
