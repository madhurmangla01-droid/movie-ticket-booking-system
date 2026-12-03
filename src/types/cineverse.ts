export type ContentType = 'movie' | 'tv' | 'cartoon' | 'event';
export type AdminSubRole = 'Super Admin' | 'Content Manager' | 'Support Agent' | 'Analyst';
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
export type SeatTier = 'Standard' | 'Premium' | 'Recliner';
export type BookingStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Cancelled'
  | 'Completed'
  | 'Refund Initiated';
export type PaymentMethod = 'UPI' | 'QR' | 'Card' | 'NetBanking' | 'Wallet';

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

export interface ScreeningSummary {
  id: string;
  contentId: string;
  contentTitle?: string;
  theatreId: string;
  theatreName: string;
  city: string;
  screenId: string;
  screenName: string;
  format: string;
  showDate: string;
  startTime: string;
  endTime: string;
  startsAtIso: string;
  priceMap: Record<SeatTier, number>;
  availableCount: number;
  totalSeats: number;
  paused?: boolean;
  cancelled?: boolean;
  cancelReason?: string;
}

export interface SeatTemplate {
  id: string;
  row: string;
  number: number;
  tier: SeatTier;
  price: number;
  aisleAfter?: boolean;
}

export interface SeatAvailabilitySnapshot {
  screeningId: string;
  bookedSeats: string[];
  unavailableSeats: string[];
  heldSeats: Record<string, { userId: string; expiresAt: number }>;
  availableCount: number;
  totalSeats: number;
}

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
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  bookingStatus: BookingStatus;
  rescheduleStatus?: 'none' | 'requested' | 'approved' | 'rejected';
  rescheduleRequest?: BookingRescheduleRequest;
  qrCodeDataUrl: string;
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

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'booking' | 'reminder' | 'announcement' | 'promo' | 'feedback' | 'security' | 'waitlist';
  read: boolean;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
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
  portal: 'user' | 'admin';
  attemptedName: string;
  attemptedEmail: string;
  userId?: string;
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

export interface ChatMessage {
  id: string;
  screeningId: string;
  userId: string;
  userName: string;
  text: string;
  isAdmin?: boolean;
  createdAt: string;
}
