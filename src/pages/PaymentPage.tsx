import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock, CreditCard, RefreshCw, Tag } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { DigitalTicketModal } from '../components/DigitalTicketModal';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../lib/api';
import { syncBookingToFirestore } from '../lib/firebase';
import { Booking, ContentItem, PaymentMethod, SeatTier } from '../types/cineverse';

interface QuoteResponse {
  seatDetails: { id: string; tier: SeatTier; price: number }[];
  subtotal: number;
  convenienceFee: number;
  tax: number;
  discount: number;
  totalAmount: number;
  appliedPromo?: string;
}

export function PaymentPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isFirebaseSession } = useAuth();
  const { refreshNotifications } = useSocket();

  const state = location.state as {
    screeningId: string;
    seats: string[];
    expiresAt: number;
  } | null;

  const [screeningMeta, setScreeningMeta] = useState<{
    theatreName: string;
    city: string;
    screenName: string;
    format: string;
    showDate: string;
    startTime: string;
  } | null>(null);
  const [content, setContent] = useState<ContentItem | null>(null);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [simulateOutcome, setSimulateOutcome] = useState<'success' | 'failure' | 'pending'>('success');
  const [secondsLeft, setSecondsLeft] = useState(300);

  const [submitting, setSubmitting] = useState(false);
  const [paymentState, setPaymentState] = useState<'idle' | 'failed' | 'pending' | 'confirmed'>('idle');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [ticketModalOpen, setTicketModalOpen] = useState(false);

  useEffect(() => {
    if (!state?.screeningId || !state.seats?.length) return;
    async function load() {
      const [scrRes, quoteRes] = await Promise.all([
        apiRequest<{
          screening: {
            theatreName: string;
            city: string;
            screenName: string;
            format: string;
            showDate: string;
            startTime: string;
          };
          content: ContentItem;
        }>(`/api/screenings/${state!.screeningId}`),
        apiRequest<QuoteResponse>('/api/bookings/quote', {
          method: 'POST',
          body: JSON.stringify({
            screeningId: state!.screeningId,
            seats: state!.seats,
            promoCode: appliedPromo || undefined,
          }),
        }),
      ]);
      setScreeningMeta(scrRes.screening);
      setContent(scrRes.content);
      setQuote(quoteRes);
    }
    void load();
  }, [state, appliedPromo]);

  useEffect(() => {
    if (!state?.expiresAt) return;
    const tick = () => {
      const rem = Math.max(0, Math.floor((state.expiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0 && paymentState !== 'confirmed') {
        navigate(`/seats/${state.screeningId}`);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [state, navigate, paymentState]);

  if (!state?.screeningId || !state.seats?.length) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="flex justify-center">
          <BackButton fallbackTo="/" />
        </div>
        <h1 className="font-display text-2xl font-bold">No Active Checkout Session</h1>
        <p className="text-sm text-zinc-500">Select a movie and seats to begin checkout.</p>
        <Link
          to="/"
          className="inline-block px-5 py-2.5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm"
        >
          Browse Movies
        </Link>
      </div>
    );
  }

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoError(null);
    try {
      const res = await apiRequest<QuoteResponse>('/api/bookings/quote', {
        method: 'POST',
        body: JSON.stringify({
          screeningId: state.screeningId,
          seats: state.seats,
          promoCode: promoInput.trim(),
        }),
      });
      setQuote(res);
      setAppliedPromo(promoInput.trim().toUpperCase());
    } catch (err: unknown) {
      setPromoError(err instanceof Error ? err.message : 'Invalid promo code');
    }
  };

  const handleConfirmPayment = async (outcomeOverride?: 'success' | 'failure' | 'pending') => {
    const mode = outcomeOverride || simulateOutcome;
    setSubmitting(true);
    setPaymentError(null);
    try {
      const res = await apiRequest<{ booking?: Booking; paymentStatus?: string; message?: string }>(
        '/api/bookings/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            screeningId: state.screeningId,
            seats: state.seats,
            promoCode: appliedPromo || undefined,
            paymentMethod,
            simulateOutcome: mode,
          }),
        }
      );

      if (res.paymentStatus === 'pending') {
        setPaymentState('pending');
        setPaymentError(res.message || 'Payment authorization pending.');
        return;
      }

      if (res.booking) {
        setConfirmedBooking(res.booking);
        setPaymentState('confirmed');
        void refreshNotifications();
        if (isFirebaseSession && user) {
          void syncBookingToFirestore(user.uid, res.booking).catch(() => {});
        }
      }
    } catch (err: unknown) {
      setPaymentState('failed');
      setPaymentError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (paymentState === 'confirmed' && confirmedBooking) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-xl w-full rounded-3xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 backdrop-blur-xl p-8 text-center space-y-6 shadow-2xl">
          <div className="flex justify-start">
            <BackButton fallbackTo="/" />
          </div>
          <div className="w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-mono text-amber-500">{confirmedBooking.reference}</div>
            <h1 className="font-display text-3xl font-bold text-zinc-950 dark:text-white text-balance">
              Congratulations! Your seat has been booked.
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Confirmation sent and added to My Bookings. Present your QR code at the venue.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-5 text-left flex items-center justify-between gap-4">
            <div>
              <div className="font-display font-bold text-lg">{confirmedBooking.contentTitle}</div>
              <div className="text-xs text-zinc-500 mt-0.5">
                {confirmedBooking.showDate} · {confirmedBooking.showTime} · {confirmedBooking.screenName}
              </div>
              <div className="text-xs font-mono font-semibold text-amber-500 mt-2">
                Seats: {confirmedBooking.seats.join(', ')}
              </div>
            </div>
            {confirmedBooking.qrCodeDataUrl && (
              <img
                src={confirmedBooking.qrCodeDataUrl}
                alt="Ticket QR Code"
                className="w-20 h-20 rounded-lg bg-white p-1 shrink-0"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setTicketModalOpen(true)}
              className="px-6 py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
            >
              View Digital Ticket & QR
            </button>
            <Link
              to="/bookings"
              className="px-5 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Go to My Bookings
            </Link>
          </div>
        </div>

        {ticketModalOpen && (
          <DigitalTicketModal
            booking={confirmedBooking}
            onClose={() => setTicketModalOpen(false)}
          />
        )}
      </div>
    );
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <BackButton fallbackTo={`/seats/${state.screeningId}`} className="mt-1" />
          <div>
            <h1 className="font-display text-3xl font-bold">Checkout & Payment</h1>
            <p className="text-xs text-stone-500 dark:text-zinc-400">
              Review your seats, apply promo codes, and complete payment before the hold timer expires.
            </p>
          </div>
        </div>

        <div className="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-300 font-mono text-xs font-semibold inline-flex items-center gap-2 tabular-nums">
          <Clock className="w-4 h-4" />
          <span>Complete payment within {mm}:{ss}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Payment Method & Gateway */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 space-y-5">
            <h2 className="font-display text-lg font-bold">Select Payment Method</h2>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(['UPI', 'QR', 'Card', 'NetBanking', 'Wallet'] as PaymentMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                    paymentMethod === method
                      ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>

            {paymentMethod === 'Card' && (
              <div className="space-y-3 pt-2">
                <input
                  type="text"
                  defaultValue="4242 •••• •••• 4242"
                  aria-label="Card number"
                  className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-mono"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    defaultValue="09/29"
                    aria-label="Expiry"
                    className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-mono"
                  />
                  <input
                    type="password"
                    defaultValue="424"
                    aria-label="CVV"
                    className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
              </div>
            )}

            {paymentMethod === 'UPI' && (
              <div className="pt-2">
                <label className="block text-xs text-zinc-500 mb-1">UPI ID</label>
                <input
                  type="text"
                  defaultValue="viewer@okaxis"
                  className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            {paymentMethod === 'QR' && (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
                Scan the generated UPI QR order upon pressing Pay Now. Test-mode verification completes automatically.
              </div>
            )}

            {/* Gateway Outcome Test Controls */}
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <label className="block text-xs font-medium text-zinc-500">
                Sandbox Gateway Test Mode
              </label>
              <select
                value={simulateOutcome}
                onChange={(e) => setSimulateOutcome(e.target.value as 'success' | 'failure' | 'pending')}
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              >
                <option value="success">Simulate Payment Success</option>
                <option value="failure">Simulate Declined Authorization (Test Retry)</option>
                <option value="pending">Simulate Pending Confirmation</option>
              </select>
            </div>

            {paymentError && (
              <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs space-y-2">
                <p>{paymentError}</p>
                <button
                  type="button"
                  onClick={() => handleConfirmPayment('success')}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Approved Payment</span>
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={submitting || !quote}
              onClick={() => handleConfirmPayment()}
              className="w-full py-3.5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <CreditCard className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Processing Payment…'
                  : `Pay ₹${quote?.totalAmount ?? 0} via ${paymentMethod}`}
              </span>
            </button>
          </div>
        </div>

        {/* Order Summary */}
        <div className="lg:col-span-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold">{content?.title}</h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1">
                {screeningMeta?.screenName}
              </p>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                {screeningMeta?.showDate} · {screeningMeta?.startTime} · {screeningMeta?.format}
              </p>
            </div>
            <Link
              to={`/seats/${state.screeningId}`}
              className="text-xs font-semibold text-amber-500 hover:underline shrink-0"
            >
              Edit Seats
            </Link>
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2 text-xs">
            {quote?.seatDetails.map((s) => (
              <div key={s.id} className="flex justify-between text-zinc-700 dark:text-zinc-300">
                <span>Seat {s.id} ({s.tier})</span>
                <span className="tabular-nums font-mono">₹{s.price}</span>
              </div>
            ))}
          </div>

          <form onSubmit={handleApplyPromo} className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value)}
                placeholder="Promo code (e.g. CINEFIRST)"
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs uppercase"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
            >
              Apply
            </button>
          </form>
          {promoError && <div className="text-xs text-rose-500">{promoError}</div>}

          {quote && (
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">₹{quote.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Convenience Fee</span>
                <span className="tabular-nums">₹{quote.convenienceFee}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (18% on fee)</span>
                <span className="tabular-nums">₹{quote.tax}</span>
              </div>
              {quote.discount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                  <span>Discount ({quote.appliedPromo})</span>
                  <span className="tabular-nums">-₹{quote.discount}</span>
                </div>
              )}
              <div className="flex justify-between pt-3 border-t border-zinc-200 dark:border-zinc-800 text-base font-bold text-zinc-950 dark:text-white">
                <span>Total Payable</span>
                <span className="tabular-nums font-mono">₹{quote.totalAmount}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
