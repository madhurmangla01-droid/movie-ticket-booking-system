export type UserRole = 'guest' | 'user' | 'admin';

export type AdminSubRole =
  | 'Super Admin'
  | 'Content Manager'
  | 'Support Agent'
  | 'Analyst';

export type ContentType = 'movie' | 'tv' | 'cartoon' | 'event';

export type ContentCategory =
  | 'Trending Movies'
  | 'New Movies'
  | 'TV Shows'
  | 'South Indian Movies'
  | 'Bollywood'
  | 'Hollywood'
  | 'Funny Movies'
  | 'Cartoon'
  | 'Action & Adventure'
  | 'Sci-Fi & Thrillers';

export interface CastMember {
  name: string;
  role: string;
  initials: string;
}

export interface EpisodeInfo {
  number: number;
  title: string;
  duration: string;
  synopsis: string;
}

export interface SeasonInfo {
  season: number;
  title: string;
  episodes: EpisodeInfo[];
}

export interface ContentItem {
  id: string;
  title: string;
  tagline: string;
  type: ContentType;
  category: ContentCategory;
  categories?: ContentCategory[];
  genres: string[];
  language: string;
  ageRating: string;
  durationMinutes: number;
  releaseDate: string;
  rating: number;
  reviewCount: number;
  featured: boolean;
  trending: boolean;
  comingSoon: boolean;
  editorsChoice?: boolean;
  isNewRelease?: boolean;
  visibleFrom?: string;
  archived?: boolean;
  posterUrl?: string;
  backdropUrl?: string;
  artPalette: {
    primary: string;
    secondary: string;
    accent: string;
    motif:
      | 'monolith'
      | 'noir'
      | 'orbit'
      | 'bento'
      | 'comedy'
      | 'folklore'
      | 'savanna'
      | 'martial'
      | 'lantern'
      | 'dragon'
      | 'kestrel'
      | 'express';
  };
  formats: string[];
  director: string;
  producer: string;
  synopsis: string;
  trailerEmbedUrl: string;
  cast: CastMember[];
  seasons?: SeasonInfo[];
}

export type SeatTier = 'Standard' | 'Premium' | 'Recliner';

export interface SeatTemplate {
  id: string;
  row: string;
  number: number;
  tier: SeatTier;
  price: number;
  aisleAfter?: boolean;
}

export interface SeatLayoutTemplate {
  id: string;
  name: string;
  description: string;
  rows: { row: string; tier: SeatTier; cols: number }[];
}

export interface Theatre {
  id: string;
  name: string;
  city: string;
  address: string;
  screens: {
    id: string;
    name: string;
    formats: string[];
    totalSeats: number;
  }[];
}

export interface SeatHold {
  holdId: string;
  screeningId: string;
  userId: string;
  seats: string[];
  expiresAt: number;
}

export interface Screening {
  id: string;
  contentId: string;
  theatreId: string;
  theatreName: string;
  city: string;
  screenId: string;
  screenName: string;
  format: string;
  showDate: string; // YYYY-MM-DD
  startTime: string; // e.g. "18:30"
  endTime: string;
  startsAtIso: string;
  priceMap: Record<SeatTier, number>;
  seatLayout: SeatTemplate[];
  bookedSeats: string[];
  unavailableSeats: string[];
  paused?: boolean;
  cancelled?: boolean;
  cancelReason?: string;
}

export type BookingStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Cancelled'
  | 'Completed'
  | 'Refund Initiated';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type PaymentMethod = 'UPI' | 'QR' | 'Card' | 'NetBanking' | 'Wallet';

export interface BookingRescheduleRequest {
  targetScreeningId: string;
  targetDate: string;
  targetTime: string;
  targetTheatreName: string;
  reason: string;
  requestedAt: string;
}

export interface Booking {
  id: string;
  reference: string;
  userId: string;
  userEmail: string;
  userName: string;
  screeningId: string;
  contentId: string;
  contentTitle: string;
  posterUrl?: string;
  theatreName: string;
  city: string;
  screenName: string;
  format: string;
  showDate: string;
  showTime: string;
  startsAtIso: string;
  seats: string[];
  seatDetails: { id: string; tier: SeatTier; price: number }[];
  subtotal: number;
  convenienceFee: number;
  tax: number;
  discount: number;
  totalAmount: number;
  promoCode?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  bookingStatus: BookingStatus;
  rescheduleStatus?: 'none' | 'requested' | 'approved' | 'rejected';
  rescheduleRequest?: BookingRescheduleRequest;
  qrCodeDataUrl: string;
  reminder2hSent: boolean;
  reminder1hSent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewItem {
  id: string;
  contentId: string;
  userId: string;
  userName: string;
  userPhoto?: string;
  rating: number;
  comment: string;
  hasSpoiler: boolean;
  verifiedBooking: boolean;
  helpfulCount: number;
  helpfulVoters: string[];
  status: 'approved' | 'hidden';
  pinned?: boolean;
  flagged?: boolean;
  spamScore?: number;
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PromoOffer {
  code: string;
  description: string;
  discountType: 'percent' | 'flat';
  value: number;
  maxDiscount?: number;
  minSubtotal: number;
  active: boolean;
  expiresAt: string;
  usageLimit?: number;
  usedCount?: number;
  eligibility?: string;
  isFlashSale?: boolean;
}

export interface DynamicPricingRule {
  id: string;
  name: string;
  multiplier: number;
  condition: string;
  active: boolean;
}

export interface AnnouncementCampaign {
  id: string;
  title: string;
  message: string;
  targetType: 'ALL' | 'CITY' | 'USER';
  targetValue?: string;
  channels: ('in-app' | 'email')[];
  templateName?: string;
  scheduledFor?: string;
  status: 'sent' | 'scheduled';
  recipientCount: number;
  createdAt: string;
}

export interface WaitlistEntry {
  id: string;
  screeningId: string;
  contentId: string;
  contentTitle: string;
  userId: string;
  userEmail: string;
  userName: string;
  seatsRequested: number;
  notified: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string; // or 'ALL'
  title: string;
  message: string;
  type: 'booking' | 'reminder' | 'announcement' | 'promo' | 'feedback' | 'security' | 'waitlist';
  read: boolean;
  createdAt: string;
}

export interface UserRecord {
  uid: string;
  email: string;
  displayName: string;
  passwordHash?: string;
  credentialPassword?: string;
  role: 'user' | 'admin';
  adminSubRole?: AdminSubRole;
  city: string;
  phone: string;
  bio: string;
  photoURL?: string;
  theme: 'dark' | 'light' | 'system';
  emailReminders: boolean;
  marketingEmails: boolean;
  suspended: boolean;
  suspendedUntil?: string;
  blocked?: boolean;
  blockReason?: string;
  forcePasswordReset?: boolean;
  emailVerified: boolean;
  watchlist: string[];
  reminders: string[];
  recentlyViewed: string[];
  recentSearches: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LoginAttemptRecord {
  id: string;
  portal: 'user' | 'admin' | 'credentials';
  attemptedName: string;
  attemptedEmail: string;
  userId?: string;
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
  ipAddress: string;
  userAgent: string;
  deviceInfo: string;
  status: 'success' | 'failed' | 'locked' | 'blocked';
  reason?: string;
  suspicious: boolean;
  createdAt: string;
}

export interface SecurityAlert {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  message: string;
  ipAddress: string;
  targetEmail?: string;
  targetUserId?: string;
  resolved: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  screeningId: string;
  userId: string;
  userName: string;
  text: string;
  isAdmin?: boolean;
  createdAt: string;
}
