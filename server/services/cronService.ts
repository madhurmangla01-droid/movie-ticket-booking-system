import cron from 'node-cron';
import { bookings, seatHolds } from '../models/store.ts';
import { broadcastSeatUpdate } from '../socket/index.ts';
import { dispatchAutomatedEmail } from './emailService.ts';

let started = false;

export function startScheduledJobs() {
  if (started) return;
  started = true;

  // Every 30 seconds: expire overdue 5-minute seat holds and broadcast real-time availability
  cron.schedule('*/30 * * * * *', () => {
    const now = Date.now();
    const touchedScreenings = new Set<string>();
    for (const [holdId, hold] of seatHolds.entries()) {
      if (hold.expiresAt <= now) {
        seatHolds.delete(holdId);
        touchedScreenings.add(hold.screeningId);
      }
    }
    for (const screeningId of touchedScreenings) {
      broadcastSeatUpdate(screeningId);
    }
  });

  // Every minute: dispatch automated 2-hour and 1-hour showtime reminders
  cron.schedule('* * * * *', () => {
    const nowMs = Date.now();
    for (const booking of bookings) {
      // Never send reminders for cancelled or non-confirmed bookings
      if (booking.bookingStatus !== 'Confirmed') continue;

      const showMs = new Date(booking.startsAtIso).getTime();
      if (Number.isNaN(showMs)) continue;
      const diffMinutes = (showMs - nowMs) / 60000;

      // 2-hour reminder window (between 65 and 125 minutes before showtime)
      if (!booking.reminder2hSent && diffMinutes <= 125 && diffMinutes > 65) {
        booking.reminder2hSent = true;
        void dispatchAutomatedEmail({
          userId: booking.userId,
          toEmail: booking.userEmail,
          subject: `2 Hours Until ${booking.contentTitle}`,
          body: `Your screening at ${booking.theatreName} (${booking.screenName}) begins at ${booking.showTime}. Seats: ${booking.seats.join(', ')}. Ref: ${booking.reference}.`,
          notificationType: 'reminder',
          isReminder: true,
        });
      }

      // 1-hour reminder window (between 0 and 65 minutes before showtime)
      if (!booking.reminder1hSent && diffMinutes <= 65 && diffMinutes > 0) {
        booking.reminder1hSent = true;
        void dispatchAutomatedEmail({
          userId: booking.userId,
          toEmail: booking.userEmail,
          subject: `1 Hour Until ${booking.contentTitle}`,
          body: `Doors open soon at ${booking.theatreName} (${booking.screenName}) for the ${booking.showTime} show. Have your QR ticket (${booking.reference}) ready.`,
          notificationType: 'reminder',
          isReminder: true,
        });
      }

      // Mark completed if showtime has passed by 3 hours
      if (diffMinutes < -180) {
        booking.bookingStatus = 'Completed';
      }
    }
  });
}
