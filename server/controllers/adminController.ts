import crypto from 'node:crypto';
import { Response } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config/env.ts';
import { AuthRequest } from '../middleware/auth.ts';
import {
  announcementCampaigns,
  auditLogs,
  bookings,
  contents,
  dynamicPricingRules,
  loginAttempts,
  promoOffers,
  reviews,
  screenings,
  seatLayoutTemplates,
  securityAlerts,
  storeState,
  theatres,
  users,
} from '../models/store.ts';
import { dispatchAutomatedEmail, pushNotification } from '../services/emailService.ts';
import {
  broadcastAdminBookingEvent,
  broadcastSeatUpdate,
  getIO,
  getOnlineUsersCount,
  getScreeningSeatSnapshot,
} from '../socket/index.ts';
import {
  AdminSubRole,
  AnnouncementCampaign,
  ContentCategory,
  ContentItem,
  ContentType,
  Screening,
  SeatTemplate,
  SeatTier,
} from '../types/index.ts';
import { notifyWaitlistForScreening } from './screeningController.ts';

function logAdminAction(
  actor: { uid: string; email: string },
  action: string,
  targetType: string,
  targetId: string,
  details: string
) {
  auditLogs.unshift({
    id: `aud_${crypto.randomBytes(5).toString('hex')}`,
    actorId: actor.uid,
    actorEmail: actor.email,
    action,
    targetType,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  });
}

function buildSeatLayout(
  priceMap: Record<SeatTier, number>,
  templateId?: string
): SeatTemplate[] {
  const tpl = seatLayoutTemplates.find((t) => t.id === templateId) || seatLayoutTemplates[0];
  const layout: SeatTemplate[] = [];
  for (const r of tpl.rows) {
    const mid = Math.floor(r.cols / 2);
    for (let col = 1; col <= r.cols; col++) {
      layout.push({
        id: `${r.row}${col}`,
        row: r.row,
        number: col,
        tier: r.tier,
        price: priceMap[r.tier],
        aisleAfter: col === mid,
      });
    }
  }
  return layout;
}

export function getAnalytics(req: AuthRequest, res: Response) {
  const rangeDays = Math.min(30, Math.max(7, Number(req.query.days || 7)));
  const confirmedOrCompleted = bookings.filter(
    (b) => b.bookingStatus === 'Confirmed' || b.bookingStatus === 'Completed'
  );
  const cancellations = bookings.filter(
    (b) => b.bookingStatus === 'Cancelled' || b.bookingStatus === 'Refund Initiated'
  );
  const totalRevenue = confirmedOrCompleted.reduce((sum, b) => sum + b.totalAmount, 0);
  const ticketsSold = confirmedOrCompleted.reduce((sum, b) => sum + b.seats.length, 0);
  const totalSeatsCapacity = screenings.reduce((sum, s) => sum + s.seatLayout.length, 0);
  const totalSeatsBooked = screenings.reduce((sum, s) => sum + s.bookedSeats.length, 0);
  const occupancyRate =
    totalSeatsCapacity > 0
      ? Number(((totalSeatsBooked / totalSeatsCapacity) * 100).toFixed(1))
      : 0;

  const genreMap = new Map<string, number>();
  for (const c of contents) {
    for (const g of c.genres) {
      genreMap.set(g, (genreMap.get(g) || 0) + 1);
    }
  }
  const popularGenres = Array.from(genreMap.entries()).map(([genre, count]) => ({
    genre,
    count,
  }));

  const titleBookingsMap = new Map<string, { title: string; bookings: number; revenue: number }>();
  for (const b of confirmedOrCompleted) {
    const cur = titleBookingsMap.get(b.contentId) || {
      title: b.contentTitle,
      bookings: 0,
      revenue: 0,
    };
    cur.bookings += b.seats.length;
    cur.revenue += b.totalAmount;
    titleBookingsMap.set(b.contentId, cur);
  }
  const topTitles = Array.from(titleBookingsMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const cityMap = new Map<string, { city: string; bookings: number; revenue: number }>();
  for (const b of confirmedOrCompleted) {
    const cur = cityMap.get(b.city) || { city: b.city, bookings: 0, revenue: 0 };
    cur.bookings += b.seats.length;
    cur.revenue += b.totalAmount;
    cityMap.set(b.city, cur);
  }
  const cityDemand = Array.from(cityMap.values()).sort((a, b) => b.revenue - a.revenue);

  const tierMap: Record<SeatTier, { tier: SeatTier; sold: number; revenue: number }> = {
    Standard: { tier: 'Standard', sold: 0, revenue: 0 },
    Premium: { tier: 'Premium', sold: 0, revenue: 0 },
    Recliner: { tier: 'Recliner', sold: 0, revenue: 0 },
  };
  for (const b of confirmedOrCompleted) {
    for (const s of b.seatDetails) {
      if (tierMap[s.tier]) {
        tierMap[s.tier].sold += 1;
        tierMap[s.tier].revenue += s.price;
      }
    }
  }
  const seatOccupancyByTier = Object.values(tierMap);

  const paymentMap = new Map<string, { method: string; count: number; amount: number }>();
  for (const b of confirmedOrCompleted) {
    const cur = paymentMap.get(b.paymentMethod) || {
      method: b.paymentMethod,
      count: 0,
      amount: 0,
    };
    cur.count += 1;
    cur.amount += b.totalAmount;
    paymentMap.set(b.paymentMethod, cur);
  }
  const paymentMethodStats = Array.from(paymentMap.values());

  const hourMap = new Map<string, number>();
  for (const b of bookings) {
    const slot = b.showTime || '18:30';
    hourMap.set(slot, (hourMap.get(slot) || 0) + b.seats.length);
  }
  const peakHours = Array.from(hourMap.entries())
    .map(([time, tickets]) => ({ time, tickets }))
    .sort((a, b) => a.time.localeCompare(b.time));

  const userBookingCounts = new Map<string, number>();
  for (const b of bookings) {
    userBookingCounts.set(b.userId, (userBookingCounts.get(b.userId) || 0) + 1);
  }
  const repeatCustomers = Array.from(userBookingCounts.values()).filter((c) => c > 1).length;
  const singleCustomers = Array.from(userBookingCounts.values()).filter((c) => c === 1).length;

  const dailyTrends = Array.from({ length: rangeDays }).map((_, idx) => {
    const d = new Date(Date.now() - (rangeDays - 1 - idx) * 86400000);
    const dateKey = d.toISOString().slice(0, 10);
    const dayBookings = confirmedOrCompleted.filter((b) => b.createdAt.startsWith(dateKey));
    const revenue = dayBookings.reduce((sum, b) => sum + b.totalAmount, 0);
    return {
      date: dateKey.slice(5),
      tickets: dayBookings.reduce((sum, b) => sum + b.seats.length, 0),
      bookings: dayBookings.length,
      revenue,
    };
  });

  res.json({
    metrics: {
      totalUsers: users.size,
      totalBookings: bookings.length,
      confirmedBookings: confirmedOrCompleted.length,
      totalRevenue,
      ticketsSold,
      occupancyRate,
      cancellationsCount: cancellations.length,
      activeTitles: contents.filter((c) => !c.archived).length,
      totalScreenings: screenings.filter((s) => !s.cancelled).length,
      onlineUsersCount: getOnlineUsersCount(),
    },
    popularGenres,
    topTitles,
    cityDemand,
    seatOccupancyByTier,
    paymentMethodStats,
    peakHours,
    dailyTrends,
    conversionFunnel: [
      { stage: 'Catalog Visits', count: Math.max(120, users.size * 18) },
      { stage: 'Showtimes Viewed', count: Math.max(85, bookings.length * 14) },
      { stage: 'Seats Selected', count: Math.max(40, bookings.length * 5) },
      { stage: 'Confirmed Bookings', count: confirmedOrCompleted.length },
    ],
    retentionStats: {
      repeatCustomers,
      singleCustomers,
      repeatRate:
        userBookingCounts.size > 0
          ? Number(((repeatCustomers / userBookingCounts.size) * 100).toFixed(1))
          : 0,
    },
  });
}

export function adminGlobalSearch(req: AuthRequest, res: Response) {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    return res.json({ results: [] });
  }

  const results: { kind: string; id: string; title: string; subtitle: string; tab: string }[] = [];

  for (const u of users.values()) {
    if (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.city.toLowerCase().includes(q)
    ) {
      results.push({
        kind: 'User',
        id: u.uid,
        title: u.displayName,
        subtitle: `${u.email} · ${u.role}${u.adminSubRole ? ` (${u.adminSubRole})` : ''}`,
        tab: 'users',
      });
    }
  }

  for (const b of bookings) {
    if (
      b.reference.toLowerCase().includes(q) ||
      b.userName.toLowerCase().includes(q) ||
      b.contentTitle.toLowerCase().includes(q)
    ) {
      results.push({
        kind: 'Booking',
        id: b.id,
        title: `${b.reference} · ${b.contentTitle}`,
        subtitle: `${b.userName} · ₹${b.totalAmount} · ${b.bookingStatus}`,
        tab: 'bookings',
      });
    }
  }

  for (const c of contents) {
    if (
      c.title.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.director.toLowerCase().includes(q)
    ) {
      results.push({
        kind: 'Content',
        id: c.id,
        title: c.title,
        subtitle: `${c.type.toUpperCase()} · ${c.category}`,
        tab: 'catalog',
      });
    }
  }

  for (const s of screenings.slice(0, 80)) {
    if (
      s.theatreName.toLowerCase().includes(q) ||
      s.city.toLowerCase().includes(q) ||
      s.format.toLowerCase().includes(q)
    ) {
      results.push({
        kind: 'Screening',
        id: s.id,
        title: `${s.theatreName} · ${s.showDate} ${s.startTime}`,
        subtitle: `${s.city} · ${s.format}`,
        tab: 'screenings',
      });
    }
  }

  for (const r of reviews) {
    if (r.comment.toLowerCase().includes(q) || r.userName.toLowerCase().includes(q)) {
      results.push({
        kind: 'Review',
        id: r.id,
        title: `${r.userName} (${r.rating}★)`,
        subtitle: r.comment.slice(0, 72),
        tab: 'reviews',
      });
    }
  }

  res.json({ results: results.slice(0, 18) });
}

// Security & Threat Monitoring
export function adminGetSecurityDashboard(_req: AuthRequest, res: Response) {
  const suspiciousAttempts = loginAttempts.filter((a) => a.suspicious || a.status !== 'success');
  const blockedUsers = Array.from(users.values()).filter((u) => u.blocked);
  const suspendedUsers = Array.from(users.values()).filter((u) => u.suspended && !u.blocked);
  const unresolvedAlerts = securityAlerts.filter((a) => !a.resolved);

  // Build suspect profiles grouped by email/IP
  const suspectMap = new Map<
    string,
    {
      key: string;
      email: string;
      userId?: string;
      displayName: string;
      ipAddresses: string[];
      devices: string[];
      failedAttempts: number;
      lastAttemptAt: string;
      blocked: boolean;
      suspended: boolean;
    }
  >();

  for (const att of loginAttempts) {
    if (att.status === 'success' && !att.suspicious) continue;
    const actorUser = att.actorUserId ? users.get(att.actorUserId) : undefined;
    const email = (actorUser?.email || att.actorEmail || att.attemptedEmail).toLowerCase();
    let linkedUser = actorUser || (att.userId ? users.get(att.userId) : undefined);
    if (!linkedUser) {
      for (const u of users.values()) {
        if (u.email.toLowerCase() === email) {
          linkedUser = u;
          break;
        }
      }
    }
    const existing = suspectMap.get(email) || {
      key: email,
      email,
      userId: linkedUser?.uid,
      displayName: linkedUser?.displayName || att.actorName || att.attemptedName || 'Unknown Actor',
      ipAddresses: [],
      devices: [],
      failedAttempts: 0,
      lastAttemptAt: att.createdAt,
      blocked: Boolean(linkedUser?.blocked),
      suspended: Boolean(linkedUser?.suspended),
    };
    if (!existing.ipAddresses.includes(att.ipAddress)) existing.ipAddresses.push(att.ipAddress);
    if (!existing.devices.includes(att.deviceInfo)) existing.devices.push(att.deviceInfo);
    existing.failedAttempts += 1;
    if (att.createdAt > existing.lastAttemptAt) existing.lastAttemptAt = att.createdAt;
    existing.blocked = Boolean(linkedUser?.blocked);
    existing.suspended = Boolean(linkedUser?.suspended);
    suspectMap.set(email, existing);
  }

  res.json({
    summary: {
      totalAttempts: loginAttempts.length,
      suspiciousCount: suspiciousAttempts.length,
      blockedCount: blockedUsers.length,
      suspendedCount: suspendedUsers.length,
      unresolvedAlertsCount: unresolvedAlerts.length,
    },
    loginAttempts: loginAttempts.slice(0, 120),
    securityAlerts: securityAlerts.slice(0, 60),
    suspects: Array.from(suspectMap.values()).sort((a, b) => b.failedAttempts - a.failedAttempts),
  });
}

export function adminInspectUser(req: AuthRequest, res: Response) {
  const u = users.get(req.params.uid);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const { passwordHash: _ph, ...safeUser } = u;
  const userBookings = bookings.filter((b) => b.userId === u.uid);
  const userAttempts = loginAttempts.filter(
    (a) => a.userId === u.uid || a.attemptedEmail.toLowerCase() === u.email.toLowerCase()
  );
  const userReviews = reviews.filter((r) => r.userId === u.uid);

  res.json({
    user: safeUser,
    bookings: userBookings,
    loginAttempts: userAttempts,
    reviews: userReviews,
  });
}

export function adminSuspendOrBlockUser(req: AuthRequest, res: Response) {
  const u = users.get(req.params.uid);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  if (u.uid === req.user?.uid) {
    return res.status(400).json({ error: 'You cannot suspend or block your own active session.' });
  }

  const { action, reason = 'Suspicious account activity detected', durationHours = 24 } = req.body || {};
  const cleanReason = String(reason).trim().slice(0, 240) || 'Security policy violation';

  if (action === 'block') {
    u.blocked = true;
    u.suspended = true;
    u.blockReason = cleanReason;
    u.suspendedUntil = undefined;
    logAdminAction(req.user!, 'PERMANENT_BLOCK_USER', 'user', u.uid, `Blocked ${u.email}: ${cleanReason}`);
  } else if (action === 'suspend') {
    u.blocked = false;
    u.suspended = true;
    u.blockReason = cleanReason;
    u.suspendedUntil = new Date(Date.now() + Math.max(1, Number(durationHours)) * 3600000).toISOString();
    logAdminAction(req.user!, 'TEMPORARY_SUSPEND_USER', 'user', u.uid, `Suspended ${u.email} (${durationHours}h): ${cleanReason}`);
  } else if (action === 'restore') {
    u.blocked = false;
    u.suspended = false;
    u.blockReason = undefined;
    u.suspendedUntil = undefined;
    logAdminAction(req.user!, 'RESTORE_USER_ACCESS', 'user', u.uid, `Restored account access for ${u.email}`);
  } else {
    return res.status(400).json({ error: 'Invalid action. Use "suspend", "block", or "restore".' });
  }

  u.updatedAt = new Date().toISOString();
  const { passwordHash: _ph, ...safe } = u;
  res.json({ user: safe });
}

export function adminResolveSecurityAlert(req: AuthRequest, res: Response) {
  const alert = securityAlerts.find((a) => a.id === req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found.' });
  alert.resolved = true;
  logAdminAction(req.user!, 'RESOLVE_SECURITY_ALERT', 'security', alert.id, alert.title);
  res.json({ alert });
}

export function adminForcePasswordReset(req: AuthRequest, res: Response) {
  const u = users.get(req.params.uid);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  u.forcePasswordReset = true;
  u.updatedAt = new Date().toISOString();
  pushNotification(
    u.uid,
    'Password Reset Requested',
    'An administrator has requested a security password update on your CineVerse account. Please update your password from Profile.',
    'security'
  );
  logAdminAction(req.user!, 'FORCE_PASSWORD_RESET', 'user', u.uid, `Required password reset for ${u.email}`);
  const { passwordHash: _ph, ...safe } = u;
  res.json({ user: safe });
}

export function adminSendUserMessage(req: AuthRequest, res: Response) {
  const u = users.get(req.params.uid);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const { title = 'Message from CineVerse Support', message } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Message text is required.' });
  }
  void dispatchAutomatedEmail({
    userId: u.uid,
    toEmail: u.email,
    subject: String(title).slice(0, 120),
    body: message.slice(0, 500),
    notificationType: 'announcement',
  });
  logAdminAction(req.user!, 'SEND_USER_MESSAGE', 'user', u.uid, `Sent message to ${u.email}: ${title}`);
  res.json({ ok: true });
}

// Content Management
export function adminListContent(_req: AuthRequest, res: Response) {
  res.json({ items: contents });
}

export function adminCreateContent(req: AuthRequest, res: Response) {
  const {
    title,
    tagline,
    type = 'movie',
    category,
    categories,
    genres = ['Action'],
    language = 'Hindi',
    ageRating = 'UA 13+',
    durationMinutes = 125,
    releaseDate,
    formats = ['2D'],
    director = 'CineVerse Studios',
    producer = 'CineVerse Originals',
    synopsis,
    trailerEmbedUrl,
    posterUrl,
    backdropUrl,
    cast,
    featured = false,
    trending = true,
    comingSoon = false,
    editorsChoice = false,
    isNewRelease = false,
    visibleFrom,
  } = req.body || {};

  if (!title || typeof title !== 'string' || title.trim().length < 2) {
    return res.status(400).json({ error: 'Title is required.' });
  }

  const id =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    crypto.randomBytes(2).toString('hex');

  const resolvedType: ContentType = ['movie', 'tv', 'cartoon', 'event'].includes(type)
    ? type
    : 'movie';
  const resolvedCategory: ContentCategory =
    category ||
    (resolvedType === 'cartoon'
      ? 'Cartoon'
      : resolvedType === 'tv'
      ? 'TV Shows'
      : 'Bollywood');
  const resolvedCategories =
    Array.isArray(categories) && categories.length > 0 ? categories : [resolvedCategory];

  const item: ContentItem = {
    id,
    title: title.trim(),
    tagline: String(tagline || 'Now in theatres everywhere.'),
    type: resolvedType,
    category: resolvedCategory,
    categories: resolvedCategories,
    genres: Array.isArray(genres) ? genres : String(genres).split(',').map((s) => s.trim()).filter(Boolean),
    language: String(language),
    ageRating: String(ageRating),
    durationMinutes: Number(durationMinutes) || 120,
    releaseDate: String(releaseDate || new Date().toISOString().slice(0, 10)),
    rating: comingSoon ? 0 : 4.6,
    reviewCount: 0,
    featured: Boolean(featured),
    trending: Boolean(trending),
    comingSoon: Boolean(comingSoon),
    editorsChoice: Boolean(editorsChoice),
    isNewRelease: Boolean(isNewRelease),
    visibleFrom: visibleFrom ? String(visibleFrom) : undefined,
    posterUrl: posterUrl ? String(posterUrl) : undefined,
    backdropUrl: backdropUrl ? String(backdropUrl) : undefined,
    artPalette: { primary: '#18181B', secondary: '#D97706', accent: '#F59E0B', motif: 'monolith' },
    formats: Array.isArray(formats) ? formats : ['2D'],
    director: String(director),
    producer: String(producer),
    synopsis: String(synopsis || 'An exclusive theatrical experience on CineVerse.'),
    trailerEmbedUrl: String(trailerEmbedUrl || 'https://www.youtube.com/embed/Way9Dexny3w'),
    cast: Array.isArray(cast) && cast.length > 0 ? cast : [{ name: 'Lead Ensemble', role: 'Principal Cast', initials: 'LE' }],
  };

  contents.unshift(item);
  logAdminAction(req.user!, 'CREATE_CONTENT', 'content', item.id, `Created "${item.title}"`);
  res.status(201).json({ item });
}

export function adminBulkUploadContent(req: AuthRequest, res: Response) {
  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Provide a non-empty JSON array of titles.' });
  }
  const created: ContentItem[] = [];
  for (const raw of items.slice(0, 25)) {
    if (!raw?.title) continue;
    const type: ContentType = ['movie', 'tv', 'cartoon', 'event'].includes(raw.type)
      ? raw.type
      : 'movie';
    const category: ContentCategory = raw.category || (type === 'tv' ? 'TV Shows' : type === 'cartoon' ? 'Cartoon' : 'Bollywood');
    const entry: ContentItem = {
      id:
        String(raw.title)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') +
        '-' +
        crypto.randomBytes(2).toString('hex'),
      title: String(raw.title).trim(),
      tagline: String(raw.tagline || 'Special theatrical presentation.'),
      type,
      category,
      categories: Array.isArray(raw.categories) ? raw.categories : [category],
      genres: Array.isArray(raw.genres) ? raw.genres : ['Drama'],
      language: String(raw.language || 'Hindi'),
      ageRating: String(raw.ageRating || 'UA 13+'),
      durationMinutes: Number(raw.durationMinutes) || 130,
      releaseDate: String(raw.releaseDate || new Date().toISOString().slice(0, 10)),
      rating: 4.5,
      reviewCount: 0,
      featured: Boolean(raw.featured),
      trending: Boolean(raw.trending),
      comingSoon: Boolean(raw.comingSoon),
      editorsChoice: Boolean(raw.editorsChoice),
      isNewRelease: Boolean(raw.isNewRelease),
      artPalette: { primary: '#1E293B', secondary: '#D97706', accent: '#F59E0B', motif: 'monolith' },
      formats: Array.isArray(raw.formats) ? raw.formats : ['2D'],
      director: String(raw.director || 'Guest Director'),
      producer: String(raw.producer || 'CineVerse Studios'),
      synopsis: String(raw.synopsis || 'Added via CineVerse bulk catalog import.'),
      trailerEmbedUrl: String(raw.trailerEmbedUrl || 'https://www.youtube.com/embed/Way9Dexny3w'),
      cast: [{ name: 'Featured Cast', role: 'Lead', initials: 'FC' }],
    };
    contents.unshift(entry);
    created.push(entry);
  }
  logAdminAction(req.user!, 'BULK_UPLOAD_CONTENT', 'content', 'batch', `Bulk imported ${created.length} titles`);
  res.status(201).json({ createdCount: created.length, items: created });
}

export function adminUpdateContent(req: AuthRequest, res: Response) {
  const item = contents.find((c) => c.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Content not found.' });

  const fields = [
    'title',
    'tagline',
    'type',
    'category',
    'categories',
    'featured',
    'trending',
    'comingSoon',
    'editorsChoice',
    'isNewRelease',
    'visibleFrom',
    'archived',
    'synopsis',
    'ageRating',
    'language',
    'director',
    'trailerEmbedUrl',
  ];
  for (const f of fields) {
    if (req.body[f] !== undefined) {
      (item as unknown as Record<string, unknown>)[f] = req.body[f];
    }
  }
  logAdminAction(req.user!, 'UPDATE_CONTENT', 'content', item.id, `Updated "${item.title}"`);
  res.json({ item });
}

export function adminDeleteContent(req: AuthRequest, res: Response) {
  const idx = contents.findIndex((c) => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Content not found.' });
  const [removed] = contents.splice(idx, 1);
  logAdminAction(req.user!, 'DELETE_CONTENT', 'content', removed.id, `Deleted "${removed.title}"`);
  res.json({ ok: true });
}

// Theatres, Seat Templates & Screenings
export function adminListSeatTemplates(_req: AuthRequest, res: Response) {
  res.json({ templates: seatLayoutTemplates });
}

export function adminCreateSeatTemplate(req: AuthRequest, res: Response) {
  const { name, description, rows } = req.body || {};
  if (!name || !Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'Template name and rows are required.' });
  }
  const tpl = {
    id: `tpl-${crypto.randomBytes(3).toString('hex')}`,
    name: String(name),
    description: String(description || 'Custom auditorium template'),
    rows,
  };
  seatLayoutTemplates.push(tpl);
  logAdminAction(req.user!, 'CREATE_SEAT_TEMPLATE', 'template', tpl.id, tpl.name);
  res.status(201).json({ template: tpl });
}

export function adminCreateTheatre(req: AuthRequest, res: Response) {
  const { name, city, address, screenName = 'Audi 1 · Dolby Atmos' } = req.body || {};
  if (!name || !city) {
    return res.status(400).json({ error: 'Theatre name and city are required.' });
  }
  const t = {
    id: `th-${crypto.randomBytes(3).toString('hex')}`,
    name: String(name).trim(),
    city: String(city).trim(),
    address: String(address || 'Central Avenue').trim(),
    screens: [
      {
        id: `scrn-${crypto.randomBytes(3).toString('hex')}`,
        name: String(screenName),
        formats: ['Dolby Atmos', 'IMAX 2D', '2D'],
        totalSeats: 86,
      },
    ],
  };
  theatres.push(t);
  logAdminAction(req.user!, 'CREATE_THEATRE', 'theatre', t.id, `${t.name} (${t.city})`);
  res.status(201).json({ theatre: t });
}

export function adminListScreenings(_req: AuthRequest, res: Response) {
  const list = screenings.slice(0, 120).map((s) => {
    const snap = getScreeningSeatSnapshot(s.id);
    const content = contents.find((c) => c.id === s.contentId);
    return {
      id: s.id,
      contentId: s.contentId,
      contentTitle: content?.title || s.contentId,
      theatreId: s.theatreId,
      theatreName: s.theatreName,
      city: s.city,
      screenName: s.screenName,
      format: s.format,
      showDate: s.showDate,
      startTime: s.startTime,
      endTime: s.endTime,
      availableCount: snap?.availableCount ?? 0,
      totalSeats: snap?.totalSeats ?? s.seatLayout.length,
      bookedSeats: s.bookedSeats,
      unavailableSeats: s.unavailableSeats,
      paused: Boolean(s.paused),
      cancelled: Boolean(s.cancelled),
      cancelReason: s.cancelReason,
    };
  });
  res.json({ screenings: list });
}

export function adminCreateRecurringScreenings(req: AuthRequest, res: Response) {
  const {
    contentId,
    theatreId,
    templateId,
    format = '2D',
    startDate,
    days = 3,
    times = ['14:00', '18:30', '21:30'],
    standardPrice = 240,
    premiumPrice = 360,
    reclinerPrice = 520,
  } = req.body || {};

  const content = contents.find((c) => c.id === contentId);
  const theatre = theatres.find((t) => t.id === theatreId);
  if (!content || !theatre) {
    return res.status(400).json({ error: 'Valid contentId and theatreId are required.' });
  }

  const screen = theatre.screens[0];
  const priceMap: Record<SeatTier, number> = {
    Standard: Number(standardPrice) || 240,
    Premium: Number(premiumPrice) || 360,
    Recliner: Number(reclinerPrice) || 520,
  };

  const baseDate = startDate ? new Date(startDate) : new Date();
  const created: Screening[] = [];

  for (let d = 0; d < Math.min(14, Math.max(1, Number(days))); d++) {
    const dt = new Date(baseDate.getTime() + d * 86400000);
    const showDate = dt.toISOString().slice(0, 10);
    for (const startTime of Array.isArray(times) ? times : ['18:30']) {
      const [h, m] = String(startTime).split(':').map(Number);
      const endMins = h * 60 + m + content.durationMinutes;
      const endTime = `${String(Math.floor(endMins / 60) % 24).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;
      const scr: Screening = {
        id: `scr_${crypto.randomBytes(5).toString('hex')}`,
        contentId: content.id,
        theatreId: theatre.id,
        theatreName: theatre.name,
        city: theatre.city,
        screenId: screen.id,
        screenName: screen.name,
        format: String(format),
        showDate,
        startTime: String(startTime),
        endTime,
        startsAtIso: new Date(`${showDate}T${startTime}:00`).toISOString(),
        priceMap,
        seatLayout: buildSeatLayout(priceMap, templateId),
        bookedSeats: [],
        unavailableSeats: ['A1'],
        paused: false,
        cancelled: false,
      };
      screenings.unshift(scr);
      created.push(scr);
    }
  }

  logAdminAction(
    req.user!,
    'CREATE_SCREENINGS',
    'screening',
    content.id,
    `Added ${created.length} recurring screenings at ${theatre.name}`
  );
  res.status(201).json({ createdCount: created.length, screenings: created });
}

export function adminToggleScreeningPause(req: AuthRequest, res: Response) {
  const scr = screenings.find((s) => s.id === req.params.id);
  if (!scr) return res.status(404).json({ error: 'Screening not found.' });
  scr.paused = typeof req.body?.paused === 'boolean' ? req.body.paused : !scr.paused;
  logAdminAction(
    req.user!,
    scr.paused ? 'PAUSE_SCREENING' : 'RESUME_SCREENING',
    'screening',
    scr.id,
    `${scr.theatreName} ${scr.showDate} ${scr.startTime}`
  );
  res.json({ screening: scr });
}

export function adminCancelOrRescheduleScreening(req: AuthRequest, res: Response) {
  const scr = screenings.find((s) => s.id === req.params.id);
  if (!scr) return res.status(404).json({ error: 'Screening not found.' });
  const { action = 'cancel', reason = 'Operational adjustment', newDate, newTime } = req.body || {};

  const affected = bookings.filter(
    (b) => b.screeningId === scr.id && b.bookingStatus === 'Confirmed'
  );

  if (action === 'reschedule' && newDate && newTime) {
    scr.showDate = String(newDate);
    scr.startTime = String(newTime);
    scr.startsAtIso = new Date(`${scr.showDate}T${scr.startTime}:00`).toISOString();
    for (const b of affected) {
      b.showDate = scr.showDate;
      b.showTime = scr.startTime;
      b.startsAtIso = scr.startsAtIso;
      b.updatedAt = new Date().toISOString();
      void dispatchAutomatedEmail({
        userId: b.userId,
        toEmail: b.userEmail,
        subject: `Showtime Updated: ${b.contentTitle} (${b.reference})`,
        body: `Your screening at ${scr.theatreName} has been rescheduled to ${scr.showDate} at ${scr.startTime}. Reason: ${reason}.`,
        notificationType: 'announcement',
      });
    }
    logAdminAction(req.user!, 'RESCHEDULE_SCREENING', 'screening', scr.id, `Moved to ${scr.showDate} ${scr.startTime}; notified ${affected.length} users`);
    return res.json({ screening: scr, affectedCount: affected.length });
  }

  scr.cancelled = true;
  scr.cancelReason = String(reason);
  for (const b of affected) {
    b.bookingStatus = 'Refund Initiated';
    b.paymentStatus = 'refunded';
    b.updatedAt = new Date().toISOString();
    void dispatchAutomatedEmail({
      userId: b.userId,
      toEmail: b.userEmail,
      subject: `Show Cancelled & Refund Initiated (${b.reference})`,
      body: `We regret to inform you that ${b.contentTitle} at ${scr.theatreName} (${scr.showDate} ${scr.startTime}) was cancelled (${reason}). Full refund of ₹${b.totalAmount} has been initiated.`,
      notificationType: 'booking',
    });
  }
  logAdminAction(req.user!, 'CANCEL_SCREENING', 'screening', scr.id, `Cancelled (${reason}); refunded ${affected.length} bookings`);
  res.json({ screening: scr, affectedCount: affected.length });
}

export function adminBlockScreeningSeats(req: AuthRequest, res: Response) {
  const scr = screenings.find((s) => s.id === req.params.id);
  if (!scr) return res.status(404).json({ error: 'Screening not found.' });
  const { seats, block = true } = req.body || {};
  if (!Array.isArray(seats) || seats.length === 0) {
    return res.status(400).json({ error: 'Select seat IDs to block/unblock.' });
  }
  for (const seatId of seats) {
    const id = String(seatId);
    if (block) {
      if (!scr.unavailableSeats.includes(id) && !scr.bookedSeats.includes(id)) {
        scr.unavailableSeats.push(id);
      }
    } else {
      scr.unavailableSeats = scr.unavailableSeats.filter((x) => x !== id);
    }
  }
  broadcastSeatUpdate(scr.id);
  logAdminAction(
    req.user!,
    block ? 'BLOCK_SEATS' : 'UNBLOCK_SEATS',
    'screening',
    scr.id,
    `${block ? 'Blocked' : 'Unblocked'} seats: ${seats.join(', ')}`
  );
  res.json({ unavailableSeats: scr.unavailableSeats });
}

// Bookings Management
export function adminListBookings(_req: AuthRequest, res: Response) {
  res.json({ bookings });
}

export function adminManualConfirmBooking(req: AuthRequest, res: Response) {
  const booking = bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  booking.bookingStatus = 'Confirmed';
  booking.paymentStatus = 'paid';
  booking.updatedAt = new Date().toISOString();
  broadcastAdminBookingEvent(booking, 'confirmed');
  logAdminAction(req.user!, 'CONFIRM_BOOKING', 'booking', booking.id, `Manually confirmed ${booking.reference}`);
  res.json({ booking });
}

export function adminRefundBooking(req: AuthRequest, res: Response) {
  const booking = bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  booking.bookingStatus = 'Refund Initiated';
  booking.paymentStatus = 'refunded';
  booking.updatedAt = new Date().toISOString();

  const scr = screenings.find((s) => s.id === booking.screeningId);
  if (scr) {
    scr.bookedSeats = scr.bookedSeats.filter((s) => !booking.seats.includes(s));
    broadcastSeatUpdate(scr.id);
    notifyWaitlistForScreening(scr.id);
  }
  broadcastAdminBookingEvent(booking, 'refunded');
  void dispatchAutomatedEmail({
    userId: booking.userId,
    toEmail: booking.userEmail,
    subject: `Refund Approved (${booking.reference})`,
    body: `An administrator has processed your refund of ₹${booking.totalAmount} for ${booking.contentTitle}.`,
    notificationType: 'booking',
  });
  logAdminAction(req.user!, 'REFUND_BOOKING', 'booking', booking.id, `Refunded ${booking.reference}`);
  res.json({ booking });
}

export function adminApproveReschedule(req: AuthRequest, res: Response) {
  const booking = bookings.find((b) => b.id === req.params.id);
  if (!booking || !booking.rescheduleRequest) {
    return res.status(404).json({ error: 'Reschedule request not found.' });
  }
  const oldScr = screenings.find((s) => s.id === booking.screeningId);
  const newScr = screenings.find((s) => s.id === booking.rescheduleRequest!.targetScreeningId);
  if (!newScr) return res.status(404).json({ error: 'Target screening no longer exists.' });

  if (oldScr) {
    oldScr.bookedSeats = oldScr.bookedSeats.filter((s) => !booking.seats.includes(s));
    broadcastSeatUpdate(oldScr.id);
    notifyWaitlistForScreening(oldScr.id);
  }
  for (const s of booking.seats) {
    if (!newScr.bookedSeats.includes(s)) newScr.bookedSeats.push(s);
  }
  broadcastSeatUpdate(newScr.id);

  booking.screeningId = newScr.id;
  booking.theatreName = newScr.theatreName;
  booking.screenName = newScr.screenName;
  booking.showDate = newScr.showDate;
  booking.showTime = newScr.startTime;
  booking.startsAtIso = newScr.startsAtIso;
  booking.rescheduleStatus = 'approved';
  booking.updatedAt = new Date().toISOString();

  broadcastAdminBookingEvent(booking, 'rescheduled');
  void dispatchAutomatedEmail({
    userId: booking.userId,
    toEmail: booking.userEmail,
    subject: `Reschedule Approved (${booking.reference})`,
    body: `Your booking for ${booking.contentTitle} has been moved to ${newScr.showDate} at ${newScr.startTime} (${newScr.theatreName}).`,
    notificationType: 'booking',
  });
  logAdminAction(req.user!, 'APPROVE_RESCHEDULE', 'booking', booking.id, `Approved reschedule for ${booking.reference}`);
  res.json({ booking });
}

export function adminRejectReschedule(req: AuthRequest, res: Response) {
  const booking = bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  booking.rescheduleStatus = 'rejected';
  booking.updatedAt = new Date().toISOString();
  void dispatchAutomatedEmail({
    userId: booking.userId,
    toEmail: booking.userEmail,
    subject: `Reschedule Declined (${booking.reference})`,
    body: `Your reschedule request for ${booking.contentTitle} could not be accommodated. Your original showtime remains active.`,
    notificationType: 'booking',
  });
  logAdminAction(req.user!, 'REJECT_RESCHEDULE', 'booking', booking.id, `Rejected reschedule for ${booking.reference}`);
  res.json({ booking });
}

export function adminExportBookingsCsv(_req: AuthRequest, res: Response) {
  const header = 'Reference,Customer,Email,Title,Theatre,City,Date,Time,Seats,Amount,PaymentMethod,Status\n';
  const rows = bookings
    .map((b) =>
      [
        b.reference,
        `"${b.userName.replace(/"/g, '""')}"`,
        b.userEmail,
        `"${b.contentTitle.replace(/"/g, '""')}"`,
        `"${b.theatreName.replace(/"/g, '""')}"`,
        b.city,
        b.showDate,
        b.showTime,
        `"${b.seats.join(' ')}"`,
        b.totalAmount,
        b.paymentMethod,
        b.bookingStatus,
      ].join(',')
    )
    .join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="cineverse-bookings.csv"');
  res.send(header + rows);
}

export function adminExportReportsExcel(_req: AuthRequest, res: Response) {
  const escapeXml = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const rowsXml = bookings
    .map(
      (b) =>
        `<Row><Cell><Data ss:Type="String">${escapeXml(b.reference)}</Data></Cell><Cell><Data ss:Type="String">${escapeXml(
          b.userName
        )}</Data></Cell><Cell><Data ss:Type="String">${escapeXml(
          b.contentTitle
        )}</Data></Cell><Cell><Data ss:Type="String">${escapeXml(
          b.city
        )}</Data></Cell><Cell><Data ss:Type="Number">${b.totalAmount}</Data></Cell><Cell><Data ss:Type="String">${escapeXml(
          b.bookingStatus
        )}</Data></Cell></Row>`
    )
    .join('');

  const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Bookings"><Table><Row><Cell><Data ss:Type="String">Reference</Data></Cell><Cell><Data ss:Type="String">Customer</Data></Cell><Cell><Data ss:Type="String">Title</Data></Cell><Cell><Data ss:Type="String">City</Data></Cell><Cell><Data ss:Type="String">Amount</Data></Cell><Cell><Data ss:Type="String">Status</Data></Cell></Row>${rowsXml}</Table></Worksheet></Workbook>`;

  res.setHeader('Content-Type', 'application/vnd.ms-excel');
  res.setHeader('Content-Disposition', 'attachment; filename="cineverse-report.xls"');
  res.send(xml);
}

// Users & RBAC
export function adminListUsers(_req: AuthRequest, res: Response) {
  const list = Array.from(users.values()).map(
    ({ passwordHash: _ph, credentialPassword: _cp, ...safe }) => safe
  );
  res.json({ users: list });
}

const consumedCredentialTokens = new Set<string>();

export function adminGetSingleUserCredentials(req: AuthRequest, res: Response) {
  const credToken = String(req.headers['x-credentials-token'] || '').trim();
  if (!credToken) {
    return res.status(401).json({ error: 'Credentials vault authentication is required.' });
  }
  try {
    const decoded = jwt.verify(credToken, JWT_SECRET) as {
      purpose?: string;
      targetUid?: string;
      jti?: string;
    };
    if (decoded?.purpose !== 'view_user_credentials' || !decoded.jti) {
      return res.status(403).json({ error: 'Invalid credentials vault token.' });
    }
    if (consumedCredentialTokens.has(decoded.jti)) {
      return res.status(401).json({
        error: 'This credentials unlock has already been used. Please log in again.',
      });
    }
    if (decoded.targetUid && decoded.targetUid !== req.params.uid) {
      return res.status(403).json({
        error: 'Token is not valid for this user. Please log in again for this user.',
      });
    }
    consumedCredentialTokens.add(decoded.jti);
  } catch {
    return res.status(401).json({ error: 'Credentials vault session expired. Please sign in again.' });
  }

  const u = users.get(req.params.uid);
  if (!u) return res.status(404).json({ error: 'User not found.' });

  logAdminAction(
    req.user!,
    'VIEW_SINGLE_USER_CREDENTIALS',
    'security',
    u.uid,
    `Revealed login email and password for ${u.displayName}`
  );

  res.json({
    user: {
      uid: u.uid,
      displayName: u.displayName,
      email: u.email,
      password: u.credentialPassword || 'OAuth / External',
    },
  });
}

export function adminListUserCredentials(req: AuthRequest, res: Response) {
  const credToken = String(req.headers['x-credentials-token'] || '').trim();
  if (!credToken) {
    return res.status(401).json({ error: 'Credentials vault authentication is required.' });
  }
  try {
    const decoded = jwt.verify(credToken, JWT_SECRET) as { purpose?: string };
    if (decoded?.purpose !== 'view_user_credentials') {
      return res.status(403).json({ error: 'Invalid credentials vault token.' });
    }
  } catch {
    return res.status(401).json({ error: 'Credentials vault session expired. Please sign in again.' });
  }

  logAdminAction(
    req.user!,
    'VIEW_USER_CREDENTIALS',
    'security',
    'users',
    'Revealed user login email and password details'
  );

  const list = Array.from(users.values()).map((u) => ({
    uid: u.uid,
    displayName: u.displayName,
    email: u.email,
    password: u.credentialPassword || 'OAuth / External',
    role: u.role,
    adminSubRole: u.adminSubRole,
    city: u.city,
    blocked: Boolean(u.blocked),
    suspended: Boolean(u.suspended),
  }));

  res.json({ users: list });
}

export function adminGetSeatBookings(req: AuthRequest, res: Response) {
  const screeningId = typeof req.query.screeningId === 'string' ? req.query.screeningId : undefined;
  const activeBookings = bookings.filter(
    (b) =>
      (b.bookingStatus === 'Confirmed' || b.bookingStatus === 'Completed' || b.bookingStatus === 'Pending') &&
      (!screeningId || b.screeningId === screeningId)
  );

  const seatBookings = activeBookings.flatMap((b) =>
    b.seats.map((seatId) => ({
      bookingId: b.id,
      bookingReference: b.reference,
      screeningId: b.screeningId,
      contentId: b.contentId,
      contentTitle: b.contentTitle,
      theatreName: b.theatreName,
      city: b.city,
      showDate: b.showDate,
      showTime: b.showTime,
      seatId,
      userId: b.userId,
      userName: b.userName,
      userEmail: b.userEmail,
      bookedAt: b.createdAt,
      bookingStatus: b.bookingStatus,
    }))
  );

  res.json({ seatBookings });
}

export function adminUpdateUserRoleOrStatus(req: AuthRequest, res: Response) {
  const u = users.get(req.params.uid);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  if (req.body.role === 'admin' || req.body.role === 'user') {
    u.role = req.body.role;
    if (u.role === 'user') u.adminSubRole = undefined;
  }
  const validSubRoles: AdminSubRole[] = ['Super Admin', 'Content Manager', 'Support Agent', 'Analyst'];
  if (validSubRoles.includes(req.body.adminSubRole)) {
    u.role = 'admin';
    u.adminSubRole = req.body.adminSubRole;
  }
  if (typeof req.body.suspended === 'boolean') {
    u.suspended = req.body.suspended;
  }
  if (typeof req.body.blocked === 'boolean') {
    u.blocked = req.body.blocked;
    if (!u.blocked) u.blockReason = undefined;
  }
  u.updatedAt = new Date().toISOString();
  logAdminAction(
    req.user!,
    'UPDATE_USER',
    'user',
    u.uid,
    `Role=${u.role}${u.adminSubRole ? ` (${u.adminSubRole})` : ''}, Suspended=${u.suspended}, Blocked=${Boolean(u.blocked)}`
  );
  const { passwordHash: _ph, ...safe } = u;
  res.json({ user: safe });
}

// Reviews & Moderation
export function adminListReviews(_req: AuthRequest, res: Response) {
  const ratingDist = [5, 4, 3, 2, 1].map((stars) => ({
    stars: `${stars}★`,
    count: reviews.filter((r) => r.rating === stars).length,
  }));
  res.json({
    reviews,
    ratingDistribution: ratingDist,
    flaggedCount: reviews.filter((r) => r.flagged).length,
    negativeCount: reviews.filter((r) => r.rating <= 2).length,
  });
}

export function adminModerateReview(req: AuthRequest, res: Response) {
  const rev = reviews.find((r) => r.id === req.params.id);
  if (!rev) return res.status(404).json({ error: 'Review not found.' });
  if (req.body.status === 'approved' || req.body.status === 'hidden') {
    rev.status = req.body.status;
  }
  if (typeof req.body.pinned === 'boolean') rev.pinned = req.body.pinned;
  if (typeof req.body.flagged === 'boolean') rev.flagged = req.body.flagged;
  if (typeof req.body.adminReply === 'string') rev.adminReply = req.body.adminReply.trim().slice(0, 500);
  rev.updatedAt = new Date().toISOString();
  logAdminAction(
    req.user!,
    'MODERATE_REVIEW',
    'review',
    rev.id,
    `Status=${rev.status}, Pinned=${Boolean(rev.pinned)}, Flagged=${Boolean(rev.flagged)}`
  );
  res.json({ review: rev });
}

export function adminDeleteReview(req: AuthRequest, res: Response) {
  const idx = reviews.findIndex((r) => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Review not found.' });
  const [removed] = reviews.splice(idx, 1);
  logAdminAction(req.user!, 'DELETE_REVIEW', 'review', removed.id, `Deleted review by ${removed.userName}`);
  res.json({ ok: true });
}

// Offers, Dynamic Pricing & Campaigns
export function adminListOffers(_req: AuthRequest, res: Response) {
  res.json({ offers: promoOffers });
}

export function adminCreatePromo(req: AuthRequest, res: Response) {
  const {
    code,
    description,
    discountType = 'flat',
    value = 100,
    maxDiscount = 0,
    minSubtotal = 0,
    expiresAt,
    usageLimit = 500,
    eligibility = 'All CineVerse members',
    isFlashSale = false,
  } = req.body || {};
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'Promo code is required.' });
  }
  const normalized = code.trim().toUpperCase();
  const type = discountType === 'flat' ? ('flat' as const) : ('percent' as const);
  const numericValue = Math.max(1, Number(value) || 100);
  const offer = {
    code: normalized,
    description: String(
      description ||
        (type === 'flat'
          ? `₹${numericValue} flat off on tickets`
          : `${numericValue}% off tickets`)
    ),
    discountType: type,
    value: numericValue,
    maxDiscount: type === 'percent' ? Math.max(0, Number(maxDiscount) || 0) : 0,
    minSubtotal: Math.max(0, Number(minSubtotal) || 0),
    active: true,
    expiresAt: String(expiresAt || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
    usageLimit: Math.max(1, Number(usageLimit) || 500),
    usedCount: 0,
    eligibility: String(eligibility),
    isFlashSale: Boolean(isFlashSale),
  };
  promoOffers.unshift(offer);
  logAdminAction(req.user!, 'CREATE_PROMO', 'promo', normalized, offer.description);
  res.status(201).json({ offer });
}

export function adminTogglePromo(req: AuthRequest, res: Response) {
  const offer = promoOffers.find((p) => p.code === req.params.code);
  if (!offer) return res.status(404).json({ error: 'Offer not found.' });
  offer.active = !offer.active;
  logAdminAction(req.user!, 'TOGGLE_PROMO', 'promo', offer.code, `Active=${offer.active}`);
  res.json({ offer });
}

export function adminListPricingRules(_req: AuthRequest, res: Response) {
  res.json({ rules: dynamicPricingRules });
}

export function adminCreatePricingRule(req: AuthRequest, res: Response) {
  const { name, multiplier = 1.15, condition } = req.body || {};
  if (!name || !condition) {
    return res.status(400).json({ error: 'Rule name and condition are required.' });
  }
  const rule = {
    id: `dpr-${crypto.randomBytes(3).toString('hex')}`,
    name: String(name),
    multiplier: Number(multiplier) || 1.1,
    condition: String(condition),
    active: true,
  };
  dynamicPricingRules.unshift(rule);
  logAdminAction(req.user!, 'CREATE_PRICING_RULE', 'pricing', rule.id, `${rule.name} (${rule.multiplier}x)`);
  res.status(201).json({ rule });
}

export function adminTogglePricingRule(req: AuthRequest, res: Response) {
  const rule = dynamicPricingRules.find((r) => r.id === req.params.id);
  if (!rule) return res.status(404).json({ error: 'Rule not found.' });
  rule.active = !rule.active;
  logAdminAction(req.user!, 'TOGGLE_PRICING_RULE', 'pricing', rule.id, `Active=${rule.active}`);
  res.json({ rule });
}

export function adminListCampaigns(_req: AuthRequest, res: Response) {
  res.json({ campaigns: announcementCampaigns });
}

export function adminBroadcastAnnouncement(req: AuthRequest, res: Response) {
  const {
    title,
    message,
    screeningId,
    targetType = 'ALL',
    targetValue,
    channels = ['in-app', 'email'],
    templateName = 'Custom Campaign',
    scheduledFor,
  } = req.body || {};
  if (!title || !message) {
    return res.status(400).json({ error: 'Title and announcement message are required.' });
  }

  let recipientCount = users.size;
  if (targetType === 'CITY' && targetValue) {
    const matches = Array.from(users.values()).filter(
      (u) => u.city.toLowerCase() === String(targetValue).toLowerCase()
    );
    recipientCount = matches.length;
    for (const u of matches) {
      void dispatchAutomatedEmail({
        userId: u.uid,
        toEmail: u.email,
        subject: String(title),
        body: String(message),
        notificationType: 'announcement',
      });
    }
  } else if (targetType === 'USER' && targetValue) {
    recipientCount = 1;
    const u = users.get(String(targetValue));
    if (u) {
      void dispatchAutomatedEmail({
        userId: u.uid,
        toEmail: u.email,
        subject: String(title),
        body: String(message),
        notificationType: 'announcement',
      });
    }
  } else {
    pushNotification('ALL', String(title), String(message), 'announcement');
  }

  const io = getIO();
  if (io && targetType === 'ALL') {
    io.emit('announcement:broadcast', {
      title: String(title),
      message: String(message),
      createdAt: new Date().toISOString(),
    });
  }
  if (io && screeningId) {
    io.to(`chat:${screeningId}`).emit('chat:message', {
      id: `sys-${Date.now()}`,
      screeningId: String(screeningId),
      userId: 'admin',
      userName: 'Theatre Staff',
      text: `${title}: ${message}`,
      isAdmin: true,
      createdAt: new Date().toISOString(),
    });
  }

  const campaign: AnnouncementCampaign = {
    id: `cmp_${crypto.randomBytes(4).toString('hex')}`,
    title: String(title),
    message: String(message),
    targetType: ['ALL', 'CITY', 'USER'].includes(targetType) ? targetType : 'ALL',
    targetValue: targetValue ? String(targetValue) : undefined,
    channels: Array.isArray(channels) ? channels : ['in-app'],
    templateName: String(templateName),
    scheduledFor: scheduledFor ? String(scheduledFor) : undefined,
    status: scheduledFor ? 'scheduled' : 'sent',
    recipientCount,
    createdAt: new Date().toISOString(),
  };
  announcementCampaigns.unshift(campaign);

  logAdminAction(req.user!, 'BROADCAST_ANNOUNCEMENT', 'platform', targetValue || 'ALL', String(title));
  res.status(201).json({ campaign });
}

export function adminListAuditLogs(_req: AuthRequest, res: Response) {
  res.json({ logs: auditLogs.slice(0, 150) });
}

export function adminGetMaintenanceStatus(_req: AuthRequest, res: Response) {
  res.json({
    maintenanceMode: storeState.maintenanceMode,
    maintenanceMessage: storeState.maintenanceMessage,
    updatedAt: storeState.maintenanceUpdatedAt,
  });
}

export function adminSetMaintenanceStatus(req: AuthRequest, res: Response) {
  const { enabled, message } = req.body || {};
  storeState.maintenanceMode = Boolean(enabled);
  if (typeof message === 'string' && message.trim()) {
    storeState.maintenanceMessage = message.trim().slice(0, 240);
  }
  storeState.maintenanceUpdatedAt = new Date().toISOString();
  logAdminAction(
    req.user!,
    storeState.maintenanceMode ? 'ENABLE_MAINTENANCE' : 'DISABLE_MAINTENANCE',
    'platform',
    'maintenance',
    storeState.maintenanceMessage
  );
  res.json({
    maintenanceMode: storeState.maintenanceMode,
    maintenanceMessage: storeState.maintenanceMessage,
    updatedAt: storeState.maintenanceUpdatedAt,
  });
}
