import { CalendarPlus, Printer, Share2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Booking } from '../types/cineverse';

interface Props {
  booking: Booking;
  onClose: () => void;
}

export function DigitalTicketModal({ booking, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleAddToCalendar = () => {
    const start = new Date(booking.startsAtIso);
    const end = new Date(start.getTime() + 140 * 60000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      `SUMMARY:${booking.contentTitle} (${booking.format})`,
      `DESCRIPTION:${booking.screenName} | Booking Ref ${booking.reference} | Seats: ${booking.seats.join(', ')}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${booking.reference}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShare = async () => {
    const text = `Booked ${booking.contentTitle} (${booking.seats.join(', ')}) on ${booking.showDate} ${booking.showTime}. Ref: ${booking.reference}`;
    if (navigator.share) {
      await navigator.share({ title: `CineVerse Ticket · ${booking.contentTitle}`, text }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Digital Ticket Receipt"
        className="w-full max-w-lg rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden shadow-2xl cinema-hero-glow"
      >
        <div className="px-6 py-4 border-b border-dashed border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-gradient-to-r from-amber-500/10 via-transparent to-transparent">
          <div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 font-mono font-semibold tracking-wider">{booking.reference}</div>
            <h2 className="font-display text-lg font-bold">Digital Pass</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 print:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-amber-600 dark:text-amber-400">
                {booking.format} · {booking.bookingStatus}
              </div>
              <h3 className="font-display text-2xl font-bold mt-0.5">
                {booking.contentTitle}
              </h3>
              <p className="text-xs text-zinc-500 mt-1">{booking.screenName}</p>
            </div>

            {booking.qrCodeDataUrl && (
              <img
                src={booking.qrCodeDataUrl}
                alt={`QR Code for ${booking.reference}`}
                className="w-24 h-24 rounded-xl border-2 border-amber-500/30 bg-white p-1.5 shadow-sm shrink-0"
              />
            )}
          </div>

          <div className="grid grid-cols-3 gap-4 py-4 border-y border-dashed border-zinc-300 dark:border-zinc-800 text-sm">
            <div>
              <div className="text-xs text-zinc-500">Date</div>
              <div className="font-semibold tabular-nums mt-0.5">{booking.showDate}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Showtime</div>
              <div className="font-semibold tabular-nums mt-0.5">{booking.showTime}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Seats ({booking.seats.length})</div>
              <div className="font-mono font-semibold mt-0.5">{booking.seats.join(', ')}</div>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
            <div className="flex justify-between">
              <span>Tickets Subtotal</span>
              <span className="tabular-nums">₹{booking.subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Convenience & GST</span>
              <span className="tabular-nums">₹{booking.convenienceFee + booking.tax}</span>
            </div>
            {booking.discount > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Promo ({booking.promoCode})</span>
                <span className="tabular-nums">-₹{booking.discount}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-zinc-200 dark:border-zinc-800 text-sm font-bold text-zinc-950 dark:text-white">
              <span>Total Paid ({booking.paymentMethod})</span>
              <span className="tabular-nums">₹{booking.totalAmount}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 px-3 py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Save / Print PDF</span>
            </button>
            <button
              type="button"
              onClick={handleAddToCalendar}
              className="px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Add to Calendar</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{copied ? 'Copied' : 'Share'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
