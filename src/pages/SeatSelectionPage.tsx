import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Clock, MessageCircle, Send, Sparkles, Users } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../lib/api';
import {
  ChatMessage,
  ContentItem,
  SeatAvailabilitySnapshot,
  SeatTemplate,
  SeatTier,
} from '../types/cineverse';

interface ScreeningDetail {
  id: string;
  contentId: string;
  theatreName: string;
  city: string;
  screenName: string;
  format: string;
  showDate: string;
  startTime: string;
  endTime: string;
  paused?: boolean;
  cancelled?: boolean;
  priceMap: Record<SeatTier, number>;
  seatLayout: SeatTemplate[];
}

export function SeatSelectionPage() {
  const { screeningId } = useParams<{ screeningId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, connected } = useSocket();

  const [screening, setScreening] = useState<ScreeningDetail | null>(null);
  const [content, setContent] = useState<ContentItem | null>(null);
  const [availability, setAvailability] = useState<SeatAvailabilitySnapshot | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [hoveredSeat, setHoveredSeat] = useState<SeatTemplate | null>(null);
  const [bestCount, setBestCount] = useState(2);
  const [holdExpiresAt, setHoldExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [holding, setHolding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live Showtime Chat
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');

  // Waitlist for sold-out shows
  const [waitlistCount, setWaitlistCount] = useState(0);
  const [waitlistJoined, setWaitlistJoined] = useState(false);
  const [waitlistNotice, setWaitlistNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!screeningId) return;
      setLoading(true);
      try {
        const [res, wl] = await Promise.all([
          apiRequest<{
            screening: ScreeningDetail;
            content: ContentItem;
            availability: SeatAvailabilitySnapshot;
          }>(`/api/screenings/${screeningId}`),
          apiRequest<{ count: number; joined: boolean }>(`/api/screenings/${screeningId}/waitlist`).catch(
            () => ({ count: 0, joined: false })
          ),
        ]);
        if (!cancelled) {
          setScreening(res.screening);
          setContent(res.content);
          setAvailability(res.availability);
          setWaitlistCount(wl.count);
          setWaitlistJoined(wl.joined);
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load seat map');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [screeningId]);

  useEffect(() => {
    if (!socket || !screeningId) return;
    socket.emit('screening:join', screeningId);
    socket.emit('chat:join', {
      screeningId,
      userName: user?.displayName || 'Guest',
    });

    const onSeatUpdated = (snap: SeatAvailabilitySnapshot) => {
      if (snap.screeningId === screeningId) {
        setAvailability(snap);
        setSelectedSeats((prev) =>
          prev.filter(
            (id) =>
              !snap.bookedSeats.includes(id) &&
              !snap.unavailableSeats.includes(id) &&
              (!snap.heldSeats[id] || snap.heldSeats[id].userId === user?.uid)
          )
        );
      }
    };

    const onChatHistory = (msgs: ChatMessage[]) => setChatMessages(msgs);
    const onChatMessage = (msg: ChatMessage) => {
      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    const onPresence = (p: { screeningId: string; onlineCount: number }) => {
      if (p.screeningId === screeningId) setOnlineCount(p.onlineCount);
    };
    const onTyping = (p: { userName: string; isTyping: boolean }) => {
      setTypingUser(p.isTyping ? p.userName : null);
    };

    socket.on('seat:updated', onSeatUpdated);
    socket.on('chat:history', onChatHistory);
    socket.on('chat:message', onChatMessage);
    socket.on('chat:presence', onPresence);
    socket.on('chat:typing', onTyping);

    return () => {
      socket.emit('screening:leave', screeningId);
      socket.emit('chat:leave', screeningId);
      socket.off('seat:updated', onSeatUpdated);
      socket.off('chat:history', onChatHistory);
      socket.off('chat:message', onChatMessage);
      socket.off('chat:presence', onPresence);
      socket.off('chat:typing', onTyping);
    };
  }, [socket, screeningId, user?.uid, user?.displayName]);

  useEffect(() => {
    if (!holdExpiresAt) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0) {
        setHoldExpiresAt(null);
        setSelectedSeats([]);
        setError('Your 5-minute seat hold expired and seats were released.');
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [holdExpiresAt]);

  const rowsGrouped = useMemo(() => {
    if (!screening) return [];
    const map = new Map<string, SeatTemplate[]>();
    for (const s of screening.seatLayout) {
      const list = map.get(s.row) || [];
      list.push(s);
      map.set(s.row, list);
    }
    return Array.from(map.entries());
  }, [screening]);

  const runningTotal = useMemo(() => {
    if (!screening) return 0;
    return selectedSeats.reduce((sum, id) => {
      const seat = screening.seatLayout.find((s) => s.id === id);
      return sum + (seat?.price || 0);
    }, 0);
  }, [screening, selectedSeats]);

  const toggleSeat = (seat: SeatTemplate) => {
    if (!availability) return;
    const isBooked = availability.bookedSeats.includes(seat.id);
    const isUnavailable = availability.unavailableSeats.includes(seat.id);
    const heldByOther =
      availability.heldSeats[seat.id] &&
      availability.heldSeats[seat.id].userId !== user?.uid &&
      availability.heldSeats[seat.id].expiresAt > Date.now();

    if (isBooked || isUnavailable || heldByOther) return;
    setError(null);

    setSelectedSeats((prev) => {
      if (prev.includes(seat.id)) return prev.filter((x) => x !== seat.id);
      if (prev.length >= 8) {
        setError('Maximum 8 seats allowed per booking.');
        return prev;
      }
      return [...prev, seat.id];
    });
  };

  const handleBestSeats = async () => {
    if (!screeningId) return;
    setError(null);
    try {
      const res = await apiRequest<{ seats: string[] }>(
        `/api/screenings/${screeningId}/best-seats`,
        {
          method: 'POST',
          body: JSON.stringify({ count: bestCount }),
        }
      );
      setSelectedSeats(res.seats);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to locate adjacent seats');
    }
  };

  const handleProceedToCheckout = async () => {
    if (!user) {
      navigate('/auth', { state: { redirectTo: `/seats/${screeningId}` } });
      return;
    }
    if (!screeningId || selectedSeats.length === 0) return;

    setHolding(true);
    setError(null);
    try {
      const res = await apiRequest<{ holdId: string; seats: string[]; expiresAt: number }>(
        `/api/screenings/${screeningId}/hold`,
        {
          method: 'POST',
          body: JSON.stringify({ seats: selectedSeats }),
        }
      );
      setHoldExpiresAt(res.expiresAt);
      navigate('/checkout', {
        state: {
          screeningId,
          seats: res.seats,
          expiresAt: res.expiresAt,
        },
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not hold selected seats');
    } finally {
      setHolding(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!user) {
      navigate('/auth', { state: { redirectTo: `/seats/${screeningId}` } });
      return;
    }
    if (!screeningId) return;
    setError(null);
    try {
      const res = await apiRequest<{ joined: boolean; totalWaitlist: number; message: string }>(
        `/api/screenings/${screeningId}/waitlist`,
        {
          method: 'POST',
          body: JSON.stringify({ desiredSeats: bestCount }),
        }
      );
      setWaitlistJoined(res.joined);
      setWaitlistCount(res.totalWaitlist);
      setWaitlistNotice(res.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to join waitlist');
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket || !screeningId || !chatInput.trim()) return;
    socket.emit('chat:message', {
      screeningId,
      userId: user?.uid || 'guest',
      userName: user?.displayName || 'Guest Viewer',
      text: chatInput.trim(),
      isAdmin: user?.role === 'admin',
    });
    socket.emit('chat:typing', {
      screeningId,
      userName: user?.displayName || 'Guest Viewer',
      isTyping: false,
    });
    setChatInput('');
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="h-[520px] rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
      </div>
    );
  }

  if (!screening || !availability) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="flex justify-center">
          <BackButton fallbackTo="/" />
        </div>
        <p className="text-sm text-rose-500">{error || 'Screening not found.'}</p>
      </div>
    );
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Screening Bar */}
      <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <BackButton fallbackTo={`/title/${screening.contentId}`} className="mt-0.5" />
          <div>
            <div className="text-xs text-amber-600 dark:text-amber-400 font-medium">
              {screening.format} · {screening.showDate} · {screening.startTime} – {screening.endTime}
            </div>
            <h1 className="font-display text-2xl font-bold mt-0.5">
              {content?.title || 'Select Your Seats'}
            </h1>
            <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
              {screening.screenName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {availability.availableCount <= 10 && (
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              Only {availability.availableCount} seats left
            </span>
          )}

          {holdExpiresAt && (
            <div className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-xs font-mono font-semibold inline-flex items-center gap-1.5 tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              <span>Hold expires {mm}:{ss}</span>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <select
              value={bestCount}
              onChange={(e) => setBestCount(Number(e.target.value))}
              aria-label="Number of adjacent seats"
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n} {n === 1 ? 'Seat' : 'Seats'}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBestSeats}
              className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Best Available</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Show Chat ({onlineCount})</span>
          </button>
        </div>
      </div>

      {(screening.paused || screening.cancelled) && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-xs font-medium">
          {screening.cancelled
            ? 'This screening has been cancelled by venue management.'
            : 'Booking for this screening is temporarily paused by venue management.'}
        </div>
      )}

      {availability.availableCount === 0 && !screening.cancelled && (
        <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-rose-600 dark:text-rose-300">
              House Full — Waitlist Open ({waitlistCount} waiting)
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              {waitlistNotice ||
                'All seats are currently booked. Join the priority waitlist to receive an instant notification if seats open up.'}
            </p>
          </div>
          <button
            type="button"
            disabled={waitlistJoined}
            onClick={handleJoinWaitlist}
            className={`px-5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              waitlistJoined
                ? 'bg-emerald-500/20 text-emerald-500 border border-emerald-500/40'
                : 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
            }`}
          >
            {waitlistJoined ? 'On Priority Waitlist' : 'Join Waitlist'}
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Auditorium Seat Map */}
        <div className={`${chatOpen ? 'lg:col-span-8' : 'lg:col-span-12'} min-w-0 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 sm:p-8 space-y-6 overflow-x-auto`}>
          {/* Curved Theatre Screen */}
          <div className="max-w-xl mx-auto text-center space-y-2.5">
            <div className="h-3 rounded-t-full bg-gradient-to-r from-transparent via-amber-500/85 to-transparent shadow-[0_12px_32px_rgba(245,158,11,0.28)]" />
            <div className="text-[11px] font-mono tracking-[0.22em] text-zinc-500 dark:text-zinc-400 uppercase">
              Screen This Way · {screening.format}
            </div>
          </div>

          {/* Seat Hover Inspector */}
          <div className="h-6 text-center text-xs font-medium text-zinc-600 dark:text-zinc-300">
            {hoveredSeat ? (
              <span>
                {hoveredSeat.tier} · Row {hoveredSeat.row} · Seat {hoveredSeat.number} · ₹{hoveredSeat.price}
              </span>
            ) : (
              <span className="text-zinc-500">Hover or select seats below (max 8 seats per order)</span>
            )}
          </div>

          <div className="min-w-[540px] max-w-2xl mx-auto space-y-2.5">
            {rowsGrouped.map(([rowLabel, seats], rIdx) => {
              const tier = seats[0].tier;
              const prevTier = rIdx > 0 ? rowsGrouped[rIdx - 1][1][0].tier : null;
              return (
                <div key={rowLabel} className="space-y-2">
                  {tier !== prevTier && (
                    <div className="pt-2 pb-1 text-[11px] font-medium text-zinc-500 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/70">
                      <span>{tier} Section</span>
                      <span className="tabular-nums font-mono">₹{seats[0].price}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-center gap-2">
                    <span className="w-5 text-xs font-mono text-zinc-500 text-right">{rowLabel}</span>
                    <div className="flex items-center gap-1.5">
                      {seats.map((seat) => {
                        const isBooked = availability.bookedSeats.includes(seat.id);
                        const isUnavailable = availability.unavailableSeats.includes(seat.id);
                        const heldByOther = Boolean(
                          availability.heldSeats[seat.id] &&
                            availability.heldSeats[seat.id].userId !== user?.uid &&
                            availability.heldSeats[seat.id].expiresAt > Date.now()
                        );
                        const isSelected = selectedSeats.includes(seat.id);

                        let styleClass =
                          'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:border-amber-500';
                        if (seat.tier === 'Recliner') {
                          styleClass =
                            'border-sky-500/40 bg-sky-500/5 text-sky-600 dark:text-sky-300 hover:border-amber-500';
                        } else if (seat.tier === 'Premium') {
                          styleClass =
                            'border-amber-500/30 bg-amber-500/5 text-zinc-800 dark:text-amber-200 hover:border-amber-500';
                        }

                        if (isSelected) {
                          styleClass =
                            'border-amber-500 bg-amber-500 text-zinc-950 font-bold scale-105 shadow-md';
                        } else if (isBooked || isUnavailable) {
                          styleClass =
                            'border-zinc-200 dark:border-zinc-800 bg-zinc-200 dark:bg-zinc-800/80 text-zinc-400 dark:text-zinc-600 cursor-not-allowed';
                        } else if (heldByOther) {
                          styleClass =
                            'border-rose-500/40 bg-rose-500/15 text-rose-500 cursor-not-allowed';
                        }

                        return (
                          <div key={seat.id} className={`flex items-center ${seat.aisleAfter ? 'mr-5' : ''}`}>
                            <button
                              type="button"
                              disabled={isBooked || isUnavailable || heldByOther}
                              onMouseEnter={() => setHoveredSeat(seat)}
                              onMouseLeave={() => setHoveredSeat(null)}
                              onFocus={() => setHoveredSeat(seat)}
                              onClick={() => toggleSeat(seat)}
                              aria-label={`${seat.tier} Row ${seat.row} Seat ${seat.number}, ₹${seat.price}, ${
                                isBooked ? 'Booked' : isUnavailable ? 'Unavailable' : heldByOther ? 'Held' : isSelected ? 'Selected' : 'Available'
                              }`}
                              className={`${
                                seat.tier === 'Recliner' ? 'w-10 h-9 rounded-lg' : 'w-8 h-8 rounded-md'
                              } border text-[11px] font-mono tabular-nums transition-transform duration-150 flex items-center justify-center ${styleClass}`}
                            >
                              {isBooked || isUnavailable ? '×' : seat.number}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Seat Legend (Color + Text/Symbol) */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-center gap-5 text-xs text-zinc-600 dark:text-zinc-400">
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-zinc-400 dark:border-zinc-600 inline-block" />
              Available
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-amber-500/40 bg-amber-500/10 inline-block" />
              Premium (₹{screening.priceMap.Premium})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-5 h-4 rounded border border-sky-500/40 bg-sky-500/10 inline-block" />
              Recliner (₹{screening.priceMap.Recliner})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded bg-amber-500 inline-block" />
              Selected
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded bg-rose-500/20 border border-rose-500/40 inline-block" />
              Held
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded bg-zinc-300 dark:bg-zinc-800 text-[10px] flex items-center justify-center">×</span>
              Booked
            </span>
          </div>
        </div>

        {/* Live Showtime Chat Room */}
        {chatOpen && (
          <aside className="lg:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 flex flex-col h-[540px]">
            <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-sm">Showtime Lounge</h2>
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  {connected && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
                  <Users className="w-3 h-3" />
                  <span className="tabular-nums">{onlineCount} online in this room</span>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {chatMessages.length === 0 ? (
                <div className="text-xs text-zinc-500 text-center py-8">
                  Say hello to fellow viewers attending this screening.
                </div>
              ) : (
                chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3 text-xs ${
                      m.isAdmin
                        ? 'bg-amber-500/15 border border-amber-500/30'
                        : 'bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-zinc-900 dark:text-white">
                        {m.userName} {m.isAdmin ? '· Staff' : ''}
                      </span>
                      <span className="text-[10px] text-zinc-500 tabular-nums">
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-zinc-700 dark:text-zinc-300">{m.text}</p>
                  </div>
                ))
              )}
              {typingUser && (
                <div className="text-[11px] text-zinc-500 italic">{typingUser} is typing…</div>
              )}
            </div>

            <form
              onSubmit={sendChat}
              className="p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => {
                  setChatInput(e.target.value);
                  socket?.emit('chat:typing', {
                    screeningId,
                    userName: user?.displayName || 'Guest',
                    isTyping: e.target.value.length > 0,
                  });
                }}
                placeholder="Message this screening room…"
                className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                aria-label="Send chat message"
                className="p-2 rounded-lg bg-amber-500 text-zinc-950 hover:bg-amber-400"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </aside>
        )}
      </div>

      {/* Bottom Checkout Bar */}
      <div className="sticky bottom-4 z-30 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xl">
        <div className="flex items-center gap-6">
          <div>
            <div className="text-xs text-zinc-500">Selected Seats</div>
            <div className="font-mono font-semibold text-sm">
              {selectedSeats.length > 0 ? selectedSeats.join(', ') : 'None selected'}
            </div>
          </div>
          <div>
            <div className="text-xs text-zinc-500">Ticket Subtotal</div>
            <div className="font-display font-bold text-lg tabular-nums">
              ₹{runningTotal}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={selectedSeats.length === 0 || holding}
          onClick={handleProceedToCheckout}
          className="px-6 py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-40 transition-colors whitespace-nowrap"
        >
          {holding
            ? 'Locking Seats…'
            : user
            ? `Proceed to Payment (${selectedSeats.length})`
            : 'Sign In to Book Seats'}
        </button>
      </div>
    </div>
  );
}
