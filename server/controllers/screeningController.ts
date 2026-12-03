import crypto from 'node:crypto';
import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth.ts';
import { contents, screenings, seatHolds, theatres, waitlistEntries } from '../models/store.ts';
import { dispatchAutomatedEmail } from '../services/emailService.ts';
import { broadcastSeatUpdate, getScreeningSeatSnapshot } from '../socket/index.ts';

export function listTheatres(_req: Request, res: Response) {
  res.json({
    theatres,
  });
}

export function listScreenings(req: Request, res: Response) {
  const { contentId, date, format, theatreId, city } = req.query as Record<
    string,
    string | undefined
  >;

  let list = screenings.filter((s) => !s.cancelled);
  if (contentId) list = list.filter((s) => s.contentId === contentId);
  if (date) list = list.filter((s) => s.showDate === date);
  if (format && format !== 'all') list = list.filter((s) => s.format === format);
  if (theatreId) list = list.filter((s) => s.theatreId === theatreId);
  if (city && city !== 'all') list = list.filter((s) => s.city.toLowerCase() === city.toLowerCase());

  const enriched = list.map((s) => {
    const snap = getScreeningSeatSnapshot(s.id);
    const content = contents.find((c) => c.id === s.contentId);
    return {
      id: s.id,
      contentId: s.contentId,
      contentTitle: content?.title || '',
      theatreId: s.theatreId,
      theatreName: s.theatreName,
      city: s.city,
      screenId: s.screenId,
      screenName: s.screenName,
      format: s.format,
      showDate: s.showDate,
      startTime: s.startTime,
      endTime: s.endTime,
      startsAtIso: s.startsAtIso,
      priceMap: s.priceMap,
      availableCount: snap?.availableCount ?? 0,
      totalSeats: snap?.totalSeats ?? s.seatLayout.length,
      paused: Boolean(s.paused),
      cancelled: Boolean(s.cancelled),
      cancelReason: s.cancelReason,
    };
  });

  res.json({ screenings: enriched });
}

export function getScreeningDetails(req: Request, res: Response) {
  const { id } = req.params;
  const screening = screenings.find((s) => s.id === id);
  if (!screening) {
    return res.status(404).json({ error: 'Screening not found.' });
  }
  const content = contents.find((c) => c.id === screening.contentId);
  const snapshot = getScreeningSeatSnapshot(id);
  res.json({
    screening: {
      id: screening.id,
      contentId: screening.contentId,
      theatreId: screening.theatreId,
      theatreName: screening.theatreName,
      city: screening.city,
      screenId: screening.screenId,
      screenName: screening.screenName,
      format: screening.format,
      showDate: screening.showDate,
      startTime: screening.startTime,
      endTime: screening.endTime,
      startsAtIso: screening.startsAtIso,
      priceMap: screening.priceMap,
      seatLayout: screening.seatLayout,
      paused: Boolean(screening.paused),
      cancelled: Boolean(screening.cancelled),
      cancelReason: screening.cancelReason,
    },
    content,
    availability: snapshot,
  });
}

export function holdSeats(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to select and hold seats.' });
  }
  const { id } = req.params;
  const { seats } = req.body || {};
  if (!Array.isArray(seats) || seats.length === 0 || seats.length > 8) {
    return res.status(400).json({ error: 'Select between 1 and 8 seats per booking.' });
  }
  const uniqueSeats = Array.from(new Set(seats.map((s) => String(s))));

  const screening = screenings.find((s) => s.id === id);
  if (!screening) {
    return res.status(404).json({ error: 'Screening not found.' });
  }
  if (screening.cancelled) {
    return res.status(400).json({ error: 'This screening has been cancelled.' });
  }
  if (screening.paused) {
    return res.status(400).json({ error: 'Bookings for this showtime are temporarily paused by the theatre.' });
  }

  for (const [holdId, hold] of seatHolds.entries()) {
    if (hold.screeningId === id && hold.userId === req.user.uid) {
      seatHolds.delete(holdId);
    }
  }

  const now = Date.now();
  const validSeatIds = new Set(screening.seatLayout.map((s) => s.id));
  const snapshot = getScreeningSeatSnapshot(id)!;

  for (const seatId of uniqueSeats) {
    if (!validSeatIds.has(seatId)) {
      return res.status(400).json({ error: `Invalid seat identifier: ${seatId}` });
    }
    if (
      snapshot.bookedSeats.includes(seatId) ||
      snapshot.unavailableSeats.includes(seatId)
    ) {
      return res.status(409).json({ error: `Seat ${seatId} is already booked or unavailable.` });
    }
    const existingHold = snapshot.heldSeats[seatId];
    if (existingHold && existingHold.userId !== req.user.uid && existingHold.expiresAt > now) {
      return res.status(409).json({ error: `Seat ${seatId} is currently held by another viewer.` });
    }
  }

  const holdId = `hold_${crypto.randomBytes(6).toString('hex')}`;
  const expiresAt = now + 5 * 60 * 1000;
  seatHolds.set(holdId, {
    holdId,
    screeningId: id,
    userId: req.user.uid,
    seats: uniqueSeats,
    expiresAt,
  });

  broadcastSeatUpdate(id);
  res.json({
    holdId,
    seats: uniqueSeats,
    expiresAt,
  });
}

export function releaseSeats(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { id } = req.params;
  let released = false;
  for (const [holdId, hold] of seatHolds.entries()) {
    if (hold.screeningId === id && hold.userId === req.user.uid) {
      seatHolds.delete(holdId);
      released = true;
    }
  }
  if (released) broadcastSeatUpdate(id);
  res.json({ released });
}

export function bestAvailableSeats(req: Request, res: Response) {
  const { id } = req.params;
  const count = Math.min(8, Math.max(1, Number(req.body?.count || 2)));
  const screening = screenings.find((s) => s.id === id);
  if (!screening) return res.status(404).json({ error: 'Screening not found.' });

  const snapshot = getScreeningSeatSnapshot(id)!;
  const occupied = new Set([
    ...snapshot.bookedSeats,
    ...snapshot.unavailableSeats,
    ...Object.keys(snapshot.heldSeats),
  ]);

  const preferredOrder = ['F', 'E', 'G', 'H', 'J', 'D', 'C', 'B', 'A'];
  for (const row of preferredOrder) {
    const rowSeats = screening.seatLayout
      .filter((s) => s.row === row)
      .sort((a, b) => a.number - b.number);
    const center = Math.ceil(rowSeats.length / 2);
    const candidates: { seats: string[]; dist: number }[] = [];
    for (let i = 0; i <= rowSeats.length - count; i++) {
      const slice = rowSeats.slice(i, i + count);
      if (slice.every((s) => !occupied.has(s.id))) {
        const blockMid = (slice[0].number + slice[slice.length - 1].number) / 2;
        candidates.push({
          seats: slice.map((s) => s.id),
          dist: Math.abs(blockMid - center),
        });
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.dist - b.dist);
      return res.json({ seats: candidates[0].seats });
    }
  }

  const anySeats = screening.seatLayout
    .filter((s) => !occupied.has(s.id))
    .slice(0, count)
    .map((s) => s.id);
  if (anySeats.length < count) {
    return res.status(409).json({ error: `Only ${anySeats.length} seats remain in this screening.` });
  }
  res.json({ seats: anySeats });
}

export function getWaitlistStatus(req: AuthRequest, res: Response) {
  const { id } = req.params;
  const entries = waitlistEntries.filter((w) => w.screeningId === id);
  const joined = req.user ? entries.some((w) => w.userId === req.user!.uid) : false;
  res.json({ count: entries.length, joined });
}

export function joinWaitlist(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to join the showtime waitlist.' });
  }
  const { id } = req.params;
  const screening = screenings.find((s) => s.id === id);
  if (!screening) return res.status(404).json({ error: 'Screening not found.' });
  const content = contents.find((c) => c.id === screening.contentId);

  const existing = waitlistEntries.find(
    (w) => w.screeningId === id && w.userId === req.user!.uid
  );
  if (existing) {
    const total = waitlistEntries.filter((w) => w.screeningId === id).length;
    return res.json({
      entry: existing,
      joined: true,
      alreadyJoined: true,
      count: total,
      totalWaitlist: total,
      message: `You are already on the priority waitlist (#${total} waiting). We will notify you as soon as seats open up.`,
    });
  }

  const seatsRequested = Math.min(
    8,
    Math.max(1, Number(req.body?.desiredSeats || req.body?.seatsRequested || 2))
  );
  const entry = {
    id: `wl_${crypto.randomBytes(5).toString('hex')}`,
    screeningId: id,
    contentId: screening.contentId,
    contentTitle: content?.title || 'Showtime',
    userId: req.user.uid,
    userEmail: req.user.email,
    userName: req.user.displayName,
    seatsRequested,
    notified: false,
    createdAt: new Date().toISOString(),
  };
  waitlistEntries.push(entry);

  const total = waitlistEntries.filter((w) => w.screeningId === id).length;
  void dispatchAutomatedEmail({
    userId: req.user.uid,
    toEmail: req.user.email,
    subject: `Waitlist Confirmed: ${entry.contentTitle}`,
    body: `You are #${total} on the waitlist for ${entry.contentTitle} (${screening.showDate} at ${screening.startTime}, ${screening.theatreName}). We will notify you immediately if seats open up.`,
    notificationType: 'waitlist',
  });

  res.status(201).json({
    entry,
    joined: true,
    alreadyJoined: false,
    count: total,
    totalWaitlist: total,
    message: `Added to priority waitlist for ${entry.contentTitle} (${screening.startTime}). You are #${total} in line.`,
  });
}

export function notifyWaitlistForScreening(screeningId: string) {
  const screening = screenings.find((s) => s.id === screeningId);
  if (!screening) return;
  const pending = waitlistEntries.filter((w) => w.screeningId === screeningId && !w.notified);
  for (const entry of pending) {
    entry.notified = true;
    void dispatchAutomatedEmail({
      userId: entry.userId,
      toEmail: entry.userEmail,
      subject: `Seats Available Now: ${entry.contentTitle}`,
      body: `Good news! Seats have opened up for ${entry.contentTitle} at ${screening.theatreName} (${screening.showDate} ${screening.startTime}). Book now before they sell out.`,
      notificationType: 'waitlist',
    });
  }
}
