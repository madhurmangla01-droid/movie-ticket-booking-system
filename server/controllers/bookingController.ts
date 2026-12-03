import crypto from 'node:crypto';
import { Response } from 'express';
import QRCode from 'qrcode';
import { AuthRequest } from '../middleware/auth.ts';
import {
  bookings,
  contents,
  notifications,
  promoOffers,
  screenings,
  seatHolds,
} from '../models/store.ts';
import { dispatchAutomatedEmail, pushNotification } from '../services/emailService.ts';
import {
  broadcastAdminBookingEvent,
  broadcastSeatUpdate,
  getScreeningSeatSnapshot,
} from '../socket/index.ts';
import { Booking, PaymentMethod, SeatTier } from '../types/index.ts';
import { notifyWaitlistForScreening } from './screeningController.ts';

function computePricing(
  seatDetails: { id: string; tier: SeatTier; price: number }[],
  promoCode?: string
) {
  const subtotal = seatDetails.reduce((sum, s) => sum + s.price, 0);
  const convenienceFee = Math.max(35, Math.round(subtotal * 0.08));
  const tax = Math.round(convenienceFee * 0.18);

  let discount = 0;
  let appliedPromo: string | undefined;

  if (promoCode && promoCode.trim()) {
    const code = promoCode.trim().toUpperCase();
    const offer = promoOffers.find((p) => p.code === code && p.active);
    if (!offer) {
      throw new Error(`Promo code "${code}" is invalid or expired.`);
    }
    if (offer.usageLimit && (offer.usedCount || 0) >= offer.usageLimit) {
      throw new Error(`Promo code "${code}" has reached its redemption limit.`);
    }
    if (subtotal < offer.minSubtotal) {
      throw new Error(
        `Promo code "${code}" requires a minimum ticket subtotal of ₹${offer.minSubtotal}.`
      );
    }
    if (offer.discountType === 'percent') {
      discount = Math.round((subtotal * offer.value) / 100);
    } else {
      discount = Math.min(offer.value, subtotal + convenienceFee + tax);
    }
    appliedPromo = code;
  }

  const totalAmount = Math.max(0, subtotal + convenienceFee + tax - discount);
  return { subtotal, convenienceFee, tax, discount, totalAmount, appliedPromo };
}

export function previewQuote(req: AuthRequest, res: Response) {
  const { screeningId, seats, promoCode } = req.body || {};
  const screening = screenings.find((s) => s.id === screeningId);
  if (!screening) return res.status(404).json({ error: 'Screening not found.' });
  if (!Array.isArray(seats) || seats.length === 0) {
    return res.status(400).json({ error: 'Select at least 1 seat.' });
  }

  try {
    const seatDetails = seats.map((id: string) => {
      const seat = screening.seatLayout.find((s) => s.id === id);
      if (!seat) throw new Error(`Invalid seat ${id}`);
      return { id: seat.id, tier: seat.tier, price: seat.price };
    });
    const pricing = computePricing(seatDetails, promoCode);
    res.json({ seatDetails, ...pricing });
  } catch (err: unknown) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to calculate pricing.',
    });
  }
}

export async function checkoutAndConfirm(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required to complete booking.' });
  }

  const {
    screeningId,
    seats,
    promoCode,
    paymentMethod = 'UPI',
    simulateOutcome = 'success',
  } = req.body || {};

  const screening = screenings.find((s) => s.id === screeningId);
  if (!screening) return res.status(404).json({ error: 'Screening not found.' });
  if (screening.cancelled) return res.status(400).json({ error: 'This screening has been cancelled.' });
  if (screening.paused) return res.status(400).json({ error: 'Bookings for this screening are temporarily paused.' });

  const content = contents.find((c) => c.id === screening.contentId);
  if (!content) return res.status(404).json({ error: 'Title not found.' });

  if (!Array.isArray(seats) || seats.length === 0 || seats.length > 8) {
    return res.status(400).json({ error: 'Please select between 1 and 8 seats.' });
  }
  const uniqueSeats = Array.from(new Set(seats.map((s: unknown) => String(s))));

  const snapshot = getScreeningSeatSnapshot(screeningId)!;
  const now = Date.now();
  for (const seatId of uniqueSeats) {
    if (
      snapshot.bookedSeats.includes(seatId) ||
      snapshot.unavailableSeats.includes(seatId)
    ) {
      return res.status(409).json({ error: `Seat ${seatId} is no longer available.` });
    }
    const hold = snapshot.heldSeats[seatId];
    if (hold && hold.userId !== req.user.uid && hold.expiresAt > now) {
      return res.status(409).json({ error: `Seat ${seatId} is held by another customer.` });
    }
  }

  let seatDetails: { id: string; tier: SeatTier; price: number }[];
  try {
    seatDetails = uniqueSeats.map((id) => {
      const found = screening.seatLayout.find((s) => s.id === id);
      if (!found) throw new Error(`Invalid seat ${id}`);
      return { id: found.id, tier: found.tier, price: found.price };
    });
  } catch (err: unknown) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid seat.' });
  }

  let pricing;
  try {
    pricing = computePricing(seatDetails, promoCode);
  } catch (err: unknown) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid promo code.',
    });
  }

  if (simulateOutcome === 'failure') {
    // Release any held seats automatically on failed payment as requested
    for (const [holdId, hold] of seatHolds.entries()) {
      if (hold.screeningId === screeningId && hold.userId === req.user.uid) {
        seatHolds.delete(holdId);
      }
    }
    broadcastSeatUpdate(screeningId);
    return res.status(402).json({
      error: 'Payment authorization declined by issuer. Selected seats have been released so you can pick seats and retry.',
      paymentStatus: 'failed',
    });
  }

  if (simulateOutcome === 'pending') {
    return res.status(202).json({
      paymentStatus: 'pending',
      message: 'Awaiting UPI / bank confirmation. Complete payment within your seat hold window.',
    });
  }

  for (const seatId of uniqueSeats) {
    if (!screening.bookedSeats.includes(seatId)) {
      screening.bookedSeats.push(seatId);
    }
  }
  for (const [holdId, hold] of seatHolds.entries()) {
    if (hold.screeningId === screeningId && hold.userId === req.user.uid) {
      seatHolds.delete(holdId);
    }
  }
  if (pricing.appliedPromo) {
    const offer = promoOffers.find((p) => p.code === pricing.appliedPromo);
    if (offer) offer.usedCount = (offer.usedCount || 0) + 1;
  }

  const bookingId = `bk_${crypto.randomBytes(6).toString('hex')}`;
  const reference = `CV-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${new Date().getFullYear()}`;
  const qrPayload = JSON.stringify({
    ref: reference,
    title: content.title,
    theatre: screening.theatreName,
    screen: screening.screenName,
    date: screening.showDate,
    time: screening.startTime,
    seats: uniqueSeats,
  });
  const qrCodeDataUrl = await QRCode.toDataURL(qrPayload, {
    margin: 1,
    width: 240,
    color: { dark: '#09090B', light: '#FFFFFF' },
  });

  const nowIso = new Date().toISOString();
  const validMethod: PaymentMethod = (
    ['UPI', 'QR', 'Card', 'NetBanking', 'Wallet'].includes(paymentMethod)
      ? paymentMethod
      : 'UPI'
  ) as PaymentMethod;

  const booking: Booking = {
    id: bookingId,
    reference,
    userId: req.user.uid,
    userEmail: req.user.email,
    userName: req.user.displayName,
    screeningId: screening.id,
    contentId: content.id,
    contentTitle: content.title,
    posterUrl: content.posterUrl,
    theatreName: screening.theatreName,
    city: screening.city,
    screenName: screening.screenName,
    format: screening.format,
    showDate: screening.showDate,
    showTime: screening.startTime,
    startsAtIso: screening.startsAtIso,
    seats: uniqueSeats,
    seatDetails,
    subtotal: pricing.subtotal,
    convenienceFee: pricing.convenienceFee,
    tax: pricing.tax,
    discount: pricing.discount,
    totalAmount: pricing.totalAmount,
    promoCode: pricing.appliedPromo,
    paymentMethod: validMethod,
    paymentStatus: 'paid',
    bookingStatus: 'Confirmed',
    rescheduleStatus: 'none',
    qrCodeDataUrl,
    reminder2hSent: false,
    reminder1hSent: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  bookings.unshift(booking);
  broadcastSeatUpdate(screeningId);
  broadcastAdminBookingEvent(booking, 'confirmed');

  void dispatchAutomatedEmail({
    userId: req.user.uid,
    toEmail: req.user.email,
    subject: `Booking Confirmed: ${content.title} (${reference})`,
    body: `Your seats (${uniqueSeats.join(', ')}) at ${screening.theatreName} on ${screening.showDate} at ${screening.startTime} are confirmed.`,
    notificationType: 'booking',
  });

  res.status(201).json({ booking });
}

export function listMyBookings(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const myBookings = bookings.filter((b) => b.userId === req.user!.uid);
  res.json({ bookings: myBookings });
}

export function getBookingById(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const booking = bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.userId !== req.user.uid && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You cannot access another user’s booking.' });
  }
  res.json({ booking });
}

export function cancelMyBooking(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const booking = bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.userId !== req.user.uid && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Cannot cancel another user’s booking.' });
  }
  if (booking.bookingStatus === 'Cancelled' || booking.bookingStatus === 'Refund Initiated') {
    return res.status(400).json({ error: 'Booking has already been cancelled.' });
  }

  const msRemaining = new Date(booking.startsAtIso).getTime() - Date.now();
  if (req.user.role !== 'admin' && msRemaining < 30 * 60 * 1000 && msRemaining > -99999999) {
    if (msRemaining <= 30 * 60 * 1000) {
      return res.status(400).json({
        error: 'Online cancellation closes 30 minutes before showtime.',
      });
    }
  }

  booking.bookingStatus = 'Refund Initiated';
  booking.paymentStatus = 'refunded';
  booking.updatedAt = new Date().toISOString();

  const screening = screenings.find((s) => s.id === booking.screeningId);
  if (screening) {
    screening.bookedSeats = screening.bookedSeats.filter(
      (s) => !booking.seats.includes(s)
    );
    broadcastSeatUpdate(screening.id);
    notifyWaitlistForScreening(screening.id);
  }
  broadcastAdminBookingEvent(booking, 'cancelled');

  void dispatchAutomatedEmail({
    userId: booking.userId,
    toEmail: booking.userEmail,
    subject: `Cancellation & Refund Initiated (${booking.reference})`,
    body: `Your tickets for ${booking.contentTitle} have been cancelled. Refund of ₹${booking.totalAmount} has been initiated to your ${booking.paymentMethod} account.`,
    notificationType: 'booking',
  });

  res.json({ booking });
}

export function requestRescheduleBooking(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const booking = bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.userId !== req.user.uid && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (booking.bookingStatus !== 'Confirmed') {
    return res.status(400).json({ error: 'Only confirmed bookings can request rescheduling.' });
  }

  const { targetScreeningId, reason = 'Schedule change' } = req.body || {};
  const target = screenings.find((s) => s.id === targetScreeningId && !s.cancelled && !s.paused);
  if (!target) {
    return res.status(400).json({ error: 'Select a valid active showtime to reschedule to.' });
  }

  booking.rescheduleStatus = 'requested';
  booking.rescheduleRequest = {
    targetScreeningId: target.id,
    targetDate: target.showDate,
    targetTime: target.startTime,
    targetTheatreName: target.theatreName,
    reason: String(reason).slice(0, 240),
    requestedAt: new Date().toISOString(),
  };
  booking.updatedAt = new Date().toISOString();

  pushNotification(
    req.user.uid,
    `Reschedule Requested (${booking.reference})`,
    `Your request to move ${booking.contentTitle} to ${target.showDate} at ${target.startTime} (${target.theatreName}) has been sent to support.`,
    'booking'
  );
  broadcastAdminBookingEvent(booking, 'rescheduled');
  res.json({ booking });
}

export function listOffers(_req: AuthRequest, res: Response) {
  res.json({ offers: promoOffers.filter((p) => p.active) });
}

export function listNotifications(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.json({
      notifications: notifications.filter((n) => n.userId === 'ALL'),
    });
  }
  const list = notifications.filter(
    (n) => n.userId === req.user!.uid || n.userId === 'ALL'
  );
  res.json({ notifications: list });
}

export function markNotificationRead(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const item = notifications.find((n) => n.id === req.params.id);
  if (item && (item.userId === req.user.uid || item.userId === 'ALL')) {
    item.read = true;
  }
  res.json({ ok: true });
}

export function deleteNotification(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const idx = notifications.findIndex(
    (n) => n.id === req.params.id && n.userId === req.user!.uid
  );
  if (idx !== -1) notifications.splice(idx, 1);
  res.json({ ok: true });
}
