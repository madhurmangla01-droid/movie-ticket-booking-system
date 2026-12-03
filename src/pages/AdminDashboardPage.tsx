import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  Film,
  Flag,
  KeyRound,
  LayoutDashboard,
  Lock,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  Printer,
  Radio,
  Search,
  ShieldAlert,
  Tag,
  Ticket,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { ContentCard } from '../components/ContentCard';
import {
  AdminAnalyticsData,
  AdminOverviewTab,
  LiveFeedEvent,
} from '../components/admin/AdminOverviewTab';
import {
  AdminReportsTab,
  AuditLogEntry,
} from '../components/admin/AdminReportsTab';
import {
  AdminSecurityTab,
  InspectedUserDetail,
  SecurityDashboardPayload,
} from '../components/admin/AdminSecurityTab';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import {
  apiRequest,
  CREDENTIALS_LOCK_EVENT,
  getLocalCredentialsLockUntil,
  setLocalCredentialsLockUntil,
} from '../lib/api';
import {
  AdminSubRole,
  AnnouncementCampaign,
  Booking,
  ContentCategory,
  ContentItem,
  ContentType,
  DynamicPricingRule,
  PromoOffer,
  ReviewItem,
  SeatAvailabilitySnapshot,
  SeatLayoutTemplate,
  SeatTemplate,
  Theatre,
  UserProfile,
} from '../types/cineverse';

type AdminTab =
  | 'overview'
  | 'security'
  | 'content'
  | 'screenings'
  | 'bookings'
  | 'users'
  | 'reviews'
  | 'offers'
  | 'reports';

interface AdminScreeningRow {
  id: string;
  contentId: string;
  contentTitle: string;
  theatreId: string;
  theatreName: string;
  city: string;
  screenName: string;
  format: string;
  showDate: string;
  startTime: string;
  endTime: string;
  availableCount: number;
  totalSeats: number;
  paused: boolean;
  cancelled: boolean;
}

const ALL_CATEGORIES: ContentCategory[] = [
  'Trending Movies',
  'New Movies',
  'TV Shows',
  'Bollywood',
  'Hollywood',
  'South Indian Movies',
  'Funny Movies',
  'Cartoon',
  'Action & Adventure',
  'Sci-Fi & Thrillers',
];

const SUBROLE_ALLOWED_TABS: Record<AdminSubRole, AdminTab[]> = {
  'Super Admin': [
    'overview',
    'security',
    'content',
    'screenings',
    'bookings',
    'users',
    'reviews',
    'offers',
    'reports',
  ],
  'Content Manager': ['overview', 'content', 'screenings', 'offers'],
  'Support Agent': ['overview', 'bookings', 'users', 'reviews', 'offers'],
  Analyst: ['overview', 'bookings', 'reports'],
};

const NAV_CONFIG: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview & Live', icon: LayoutDashboard },
  { id: 'security', label: 'Security & Threats', icon: ShieldAlert },
  { id: 'content', label: 'Content Catalog', icon: Film },
  { id: 'screenings', label: 'Theatres & Shows', icon: Building2 },
  { id: 'bookings', label: 'Bookings & Refunds', icon: Ticket },
  { id: 'users', label: 'Users & RBAC', icon: Users },
  { id: 'reviews', label: 'Reviews & Spam', icon: MessageSquare },
  { id: 'offers', label: 'Offers & Campaigns', icon: Tag },
  { id: 'reports', label: 'Reports & Audit', icon: BarChart3 },
];

interface SeatBookingRow {
  bookingId: string;
  bookingReference: string;
  screeningId: string;
  contentId: string;
  contentTitle: string;
  theatreName: string;
  city: string;
  showDate: string;
  showTime: string;
  seatId: string;
  userId: string;
  userName: string;
  userEmail: string;
  bookedAt: string;
  bookingStatus: string;
}

export function AdminDashboardPage() {
  const { user } = useAuth();
  const { socket, connected } = useSocket();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const subRole: AdminSubRole = user?.adminSubRole || 'Super Admin';
  const allowedTabs = SUBROLE_ALLOWED_TABS[subRole] || SUBROLE_ALLOWED_TABS['Super Admin'];

  const initialTabParam = searchParams.get('tab') as AdminTab | null;
  const [tab, setTab] = useState<AdminTab>(
    initialTabParam && allowedTabs.includes(initialTabParam) ? initialTabParam : 'overview'
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rangeDays, setRangeDays] = useState(7);

  // Live telemetry
  const [onlineUsersCount, setOnlineUsersCount] = useState(1);
  const [liveFeed, setLiveFeed] = useState<LiveFeedEvent[]>([]);

  // Global Command Search
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchResults, setSearchResults] = useState<
    { kind: string; id: string; title: string; subtitle: string; tab: string }[]
  >([]);

  // Domain Data
  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [securityData, setSecurityData] = useState<SecurityDashboardPayload | null>(null);
  const [catalog, setCatalog] = useState<ContentItem[]>([]);
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [seatTemplates, setSeatTemplates] = useState<SeatLayoutTemplate[]>([]);
  const [screeningsList, setScreeningsList] = useState<AdminScreeningRow[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [reviewsList, setReviewsList] = useState<ReviewItem[]>([]);
  const [ratingDist, setRatingDist] = useState<{ stars: string; count: number }[]>([]);
  const [offers, setOffers] = useState<PromoOffer[]>([]);
  const [pricingRules, setPricingRules] = useState<DynamicPricingRule[]>([]);
  const [campaigns, setCampaigns] = useState<AnnouncementCampaign[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Content states & modals
  const [contentFilter, setContentFilter] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<ContentType>('movie');
  const [newCategory, setNewCategory] = useState<ContentCategory>('Bollywood');
  const [newGenre, setNewGenre] = useState('Action');
  const [newLanguage, setNewLanguage] = useState('Hindi');
  const [newTagline, setNewTagline] = useState('');
  const [newPosterUrl, setNewPosterUrl] = useState('');
  const [newShowTimes, setNewShowTimes] = useState('14:00, 18:30, 21:45');
  const [newShowTheatreId, setNewShowTheatreId] = useState('');
  const [newShowDays, setNewShowDays] = useState(3);
  const [editingContent, setEditingContent] = useState<ContentItem | null>(null);
  const [previewContent, setPreviewContent] = useState<ContentItem | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkJson, setBulkJson] = useState(
    JSON.stringify(
      [
        {
          title: 'Special Midnight Premiere',
          type: 'movie',
          category: 'New Movies',
          genres: ['Thriller'],
          language: 'Hindi',
          durationMinutes: 135,
        },
      ],
      null,
      2
    )
  );

  // Theatre & Screening forms + Seat Block Inspector
  const [thName, setThName] = useState('');
  const [thCity, setThCity] = useState('Mumbai');
  const [thAddress, setThAddress] = useState('');
  const [tplName, setTplName] = useState('');
  const [scrContentId, setScrContentId] = useState('');
  const [scrTheatreId, setScrTheatreId] = useState('');
  const [scrTemplateId, setScrTemplateId] = useState('');
  const [scrFormat, setScrFormat] = useState('IMAX 2D');
  const [scrDays, setScrDays] = useState(3);
  const [scrTimes, setScrTimes] = useState('14:00, 18:30, 21:45');
  const [seatInspectScreening, setSeatInspectScreening] = useState<{
    id: string;
    title: string;
    seatLayout: SeatTemplate[];
    availability: SeatAvailabilitySnapshot;
    seatHolders: Record<
      string,
      { userName: string; userEmail: string; bookingReference: string; bookedAt: string }
    >;
  } | null>(null);
  const [selectedSeatHolder, setSelectedSeatHolder] = useState<{
    seatId: string;
    userName: string;
    userEmail: string;
    bookingReference: string;
    bookedAt: string;
  } | null>(null);

  // Bookings filter & modal
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('all');
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [seatBookings, setSeatBookings] = useState<SeatBookingRow[]>([]);
  const [seatBookingSearch, setSeatBookingSearch] = useState('');

  // Users search, inspect & Credentials Vault
  const [userSearch, setUserSearch] = useState('');
  const [inspectedUser, setInspectedUser] = useState<InspectedUserDetail | null>(null);
  const [revealedCredentials, setRevealedCredentials] = useState<
    Record<string, { email: string; password: string }> | null
  >(null);
  const [credLockedUntil, setCredLockedUntil] = useState<number | null>(() =>
    getLocalCredentialsLockUntil()
  );
  const [credRemainingSeconds, setCredRemainingSeconds] = useState<number>(() => {
    const until = getLocalCredentialsLockUntil();
    return until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  });

  // Reviews reply & filter
  const [reviewFilter, setReviewFilter] = useState<'all' | 'flagged' | 'negative'>('all');
  const [replyTextById, setReplyTextById] = useState<Record<string, string>>({});

  // Offers, Dynamic Pricing & Campaigns
  const [promoCode, setPromoCode] = useState('');
  const [promoDiscountType, setPromoDiscountType] = useState<'flat' | 'percent'>('flat');
  const [promoVal, setPromoVal] = useState(100);
  const [promoMinSubtotal, setPromoMinSubtotal] = useState(0);
  const [promoLimit, setPromoLimit] = useState(250);
  const [promoFlash, setPromoFlash] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleMult, setRuleMult] = useState(1.2);
  const [ruleCond, setRuleCond] = useState('Friday–Sunday evening shows');
  const [annTitle, setAnnTitle] = useState('Weekend Showtime Alert');
  const [annMessage, setAnnMessage] = useState('');
  const [annTargetType, setAnnTargetType] = useState<'ALL' | 'CITY' | 'USER'>('ALL');
  const [annTargetValue, setAnnTargetValue] = useState('');
  const [annScheduledFor, setAnnScheduledFor] = useState('');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);

  useEffect(() => {
    if (!allowedTabs.includes(tab)) {
      setTab(allowedTabs[0]);
    }
  }, [allowedTabs, tab]);

  const loadAll = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setError(null);
    const has = (t: AdminTab) => allowedTabs.includes(t);

    try {
      const an = await apiRequest<AdminAnalyticsData>(`/api/admin/analytics?days=${rangeDays}`);
      setAnalytics(an);
      setOnlineUsersCount(an.metrics.onlineUsersCount);

      const tasks: Promise<void>[] = [
        apiRequest<{ maintenanceMode: boolean }>('/api/admin/maintenance')
          .then((m) => setMaintenanceMode(Boolean(m.maintenanceMode)))
          .catch(() => {}),
      ];

      if (has('security')) {
        tasks.push(
          apiRequest<SecurityDashboardPayload>('/api/admin/security').then((d) =>
            setSecurityData(d)
          )
        );
      }

      if (has('content') || has('screenings')) {
        tasks.push(
          apiRequest<{ items: ContentItem[] }>('/api/admin/content').then((res) => {
            setCatalog(res.items);
            if (res.items[0] && !scrContentId) setScrContentId(res.items[0].id);
          })
        );
      }

      if (has('screenings')) {
        tasks.push(
          apiRequest<{ theatres: Theatre[] }>('/api/theatres').then((res) => {
            setTheatres(res.theatres);
            if (res.theatres[0] && !scrTheatreId) setScrTheatreId(res.theatres[0].id);
            if (res.theatres[0] && !newShowTheatreId) setNewShowTheatreId(res.theatres[0].id);
          }),
          apiRequest<{ templates: SeatLayoutTemplate[] }>('/api/admin/seat-templates').then(
            (res) => {
              setSeatTemplates(res.templates);
              if (res.templates[0] && !scrTemplateId) setScrTemplateId(res.templates[0].id);
            }
          ),
          apiRequest<{ screenings: AdminScreeningRow[] }>('/api/admin/screenings').then((res) =>
            setScreeningsList(res.screenings)
          )
        );
      }

      if (has('bookings')) {
        tasks.push(
          apiRequest<{ bookings: Booking[] }>('/api/admin/bookings').then((res) =>
            setBookings(res.bookings)
          )
        );
      }

      if (has('bookings') || has('screenings')) {
        tasks.push(
          apiRequest<{ seatBookings: SeatBookingRow[] }>('/api/admin/seat-bookings').then((res) =>
            setSeatBookings(res.seatBookings)
          )
        );
      }

      if (has('users')) {
        tasks.push(
          apiRequest<{ users: UserProfile[] }>('/api/admin/users').then((res) =>
            setUsersList(res.users)
          ),
          apiRequest<{
            locked: boolean;
            lockedUntil: number | null;
            remainingSeconds: number;
          }>('/api/admin/credentials/lock-status').then((lockRes) => {
            if (lockRes.locked && lockRes.lockedUntil) {
              setLocalCredentialsLockUntil(lockRes.lockedUntil);
              setCredLockedUntil(lockRes.lockedUntil);
              setCredRemainingSeconds(lockRes.remainingSeconds);
            } else {
              setLocalCredentialsLockUntil(null);
              setCredLockedUntil(null);
              setCredRemainingSeconds(0);
            }
          })
        );
      }

      if (has('reviews')) {
        tasks.push(
          apiRequest<{
            reviews: ReviewItem[];
            ratingDistribution: { stars: string; count: number }[];
          }>('/api/admin/reviews').then((res) => {
            setReviewsList(res.reviews);
            setRatingDist(res.ratingDistribution);
          })
        );
      }

      if (has('offers')) {
        tasks.push(
          apiRequest<{ offers: PromoOffer[] }>('/api/admin/offers').then((res) =>
            setOffers(res.offers)
          ),
          apiRequest<{ rules: DynamicPricingRule[] }>('/api/admin/pricing-rules').then((res) =>
            setPricingRules(res.rules)
          ),
          apiRequest<{ campaigns: AnnouncementCampaign[] }>('/api/admin/campaigns').then((res) =>
            setCampaigns(res.campaigns)
          )
        );
      }

      if (has('reports')) {
        tasks.push(
          apiRequest<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs').then((res) =>
            setAuditLogs(res.logs)
          )
        );
      }

      await Promise.all(tasks);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load admin operations data');
    }
  }, [user, rangeDays, allowedTabs, scrContentId, scrTheatreId, scrTemplateId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const revealUid = searchParams.get('revealUid');
    const ct = searchParams.get('ct');
    if (!revealUid || !ct || !user || user.role !== 'admin') return;
    let cancelled = false;
    apiRequest<{
      user: { uid: string; email: string; password: string };
    }>(`/api/admin/users/${encodeURIComponent(revealUid)}/credentials`, {
      headers: { 'x-credentials-token': ct },
    })
      .then((res) => {
        if (!cancelled) {
          setRevealedCredentials({
            [res.user.uid]: { email: res.user.email, password: res.user.password },
          });
          setTab('users');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to reveal user credentials');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSearchParams({ tab: 'users' }, { replace: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, user]);

  useEffect(() => {
    const onCredLockChange = (e: Event) => {
      const detail = (e as CustomEvent<{ lockedUntil: number | null }>).detail;
      const until = detail?.lockedUntil ?? getLocalCredentialsLockUntil();
      setCredLockedUntil(until);
      setCredRemainingSeconds(until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0);
    };
    window.addEventListener(CREDENTIALS_LOCK_EVENT, onCredLockChange);
    return () => window.removeEventListener(CREDENTIALS_LOCK_EVENT, onCredLockChange);
  }, []);

  useEffect(() => {
    if (!credLockedUntil) {
      setCredRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((credLockedUntil - Date.now()) / 1000));
      setCredRemainingSeconds(rem);
      if (rem === 0) {
        setLocalCredentialsLockUntil(null);
        setCredLockedUntil(null);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [credLockedUntil]);

  const isCredentialsLocked = Boolean(credLockedUntil && credRemainingSeconds > 0);

  // Real-time Socket.IO room for Live Online Users, Booking Feed, Seat Monitor, and Security Alerts
  useEffect(() => {
    if (!socket || !user || user.role !== 'admin') return;
    socket.emit('admin:join', user.uid);

    const onOnlineCount = (p: { count: number }) => setOnlineUsersCount(p.count);
    const onBookingFeed = (ev: {
      eventType: string;
      reference: string;
      contentTitle: string;
      totalAmount: number;
      seats: string[];
      userName: string;
    }) => {
      setLiveFeed((prev) => [
        {
          id: `bf_${Date.now()}_${Math.random()}`,
          kind: 'booking',
          title: `Booking ${ev.eventType.toUpperCase()} · ${ev.reference}`,
          detail: `${ev.userName} · ${ev.contentTitle} (${ev.seats.join(', ')}) · ₹${ev.totalAmount}`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.slice(0, 24),
      ]);
      void loadAll();
    };
    const onSeatMonitor = (ev: {
      screeningId: string;
      availableCount: number;
      totalSeats: number;
    }) => {
      setLiveFeed((prev) => [
        {
          id: `sm_${Date.now()}_${Math.random()}`,
          kind: 'seat',
          title: 'Live Seat Update',
          detail: `Screening ${ev.screeningId} · ${ev.availableCount}/${ev.totalSeats} seats open`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.slice(0, 24),
      ]);
    };
    const onSecurityAlert = (a: { title: string; message: string }) => {
      setLiveFeed((prev) => [
        {
          id: `sec_${Date.now()}_${Math.random()}`,
          kind: 'security',
          title: a.title,
          detail: a.message,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.slice(0, 24),
      ]);
      void loadAll();
    };

    socket.on('platform:online_count', onOnlineCount);
    socket.on('admin:booking_feed', onBookingFeed);
    socket.on('admin:seat_monitor', onSeatMonitor);
    socket.on('security:alert', onSecurityAlert);

    return () => {
      socket.emit('admin:leave');
      socket.off('platform:online_count', onOnlineCount);
      socket.off('admin:booking_feed', onBookingFeed);
      socket.off('admin:seat_monitor', onSeatMonitor);
      socket.off('security:alert', onSecurityAlert);
    };
  }, [socket, user, loadAll]);

  // Global Command Search
  useEffect(() => {
    if (!globalSearch.trim() || !user || user.role !== 'admin') {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{
          results: { kind: string; id: string; title: string; subtitle: string; tab: string }[];
        }>(`/api/admin/search?q=${encodeURIComponent(globalSearch.trim())}`);
        setSearchResults(res.results);
      } catch {
        setSearchResults([]);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [globalSearch, user]);

  // Filtered lists
  const filteredCatalog = useMemo(() => {
    const q = contentFilter.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q)
    );
  }, [catalog, contentFilter]);

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (bookingStatusFilter === 'reschedule_requested' && b.rescheduleStatus !== 'requested') {
        return false;
      } else if (
        bookingStatusFilter !== 'all' &&
        bookingStatusFilter !== 'reschedule_requested' &&
        b.bookingStatus !== bookingStatusFilter
      ) {
        return false;
      }
      const q = bookingSearch.trim().toLowerCase();
      if (q) {
        return (
          b.reference.toLowerCase().includes(q) ||
          b.userName.toLowerCase().includes(q) ||
          b.contentTitle.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q)
    );
  }, [usersList, userSearch]);

  const filteredReviews = useMemo(() => {
    return reviewsList.filter((r) => {
      if (reviewFilter === 'flagged') return r.flagged || (r.spamScore ?? 0) >= 0.5;
      if (reviewFilter === 'negative') return r.rating <= 2;
      return true;
    });
  }, [reviewsList, reviewFilter]);

  const filteredSeatBookings = useMemo(() => {
    const q = seatBookingSearch.trim().toLowerCase();
    if (!q) return seatBookings;
    return seatBookings.filter(
      (sb) =>
        sb.contentTitle.toLowerCase().includes(q) ||
        sb.seatId.toLowerCase().includes(q) ||
        sb.userName.toLowerCase().includes(q) ||
        sb.userEmail.toLowerCase().includes(q) ||
        sb.showTime.toLowerCase().includes(q) ||
        sb.bookingReference.toLowerCase().includes(q)
    );
  }, [seatBookings, seatBookingSearch]);

  // Unauthenticated / non-admin guard — always redirect to Admin Login page
  if (!user || user.role !== 'admin') {
    return <Navigate to="/admin/login" replace />;
  }

  // Action Handlers
  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  };

  const handleInspectUser = async (uid: string): Promise<InspectedUserDetail | null> => {
    try {
      const res = await apiRequest<InspectedUserDetail>(`/api/admin/users/${uid}/inspect`);
      return res;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to inspect user');
      return null;
    }
  };

  const handleSecurityAction = async (
    uid: string,
    action: 'suspend' | 'block' | 'restore',
    reason: string,
    durationHours = 24
  ) => {
    await apiRequest(`/api/admin/users/${uid}/security-action`, {
      method: 'POST',
      body: JSON.stringify({ action, reason, durationHours }),
    });
    showToast(`Security action "${action}" applied cleanly.`);
    await loadAll();
  };

  const handleForceReset = async (uid: string) => {
    await apiRequest(`/api/admin/users/${uid}/force-reset`, { method: 'POST' });
    showToast('Password reset flag enforced and security email dispatched.');
    await loadAll();
  };

  const handleSendUserMessage = async (uid: string, title: string, message: string) => {
    await apiRequest(`/api/admin/users/${uid}/message`, {
      method: 'POST',
      body: JSON.stringify({ title, message }),
    });
    showToast('Direct message delivered to user.');
  };

  const handleCreateContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const created = await apiRequest<{ item: ContentItem }>('/api/admin/content', {
      method: 'POST',
      body: JSON.stringify({
        title: newTitle.trim(),
        type: newType,
        category: newCategory,
        genres: newGenre.split(',').map((g) => g.trim()).filter(Boolean),
        language: newLanguage,
        tagline: newTagline || 'Now playing across CineVerse screens.',
        posterUrl: newPosterUrl.trim() || undefined,
        trending: true,
      }),
    });

    const timesList = newShowTimes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const targetTheatre = newShowTheatreId || theatres[0]?.id;
    if (created.item?.id && targetTheatre && timesList.length > 0) {
      await apiRequest('/api/admin/screenings/recurring', {
        method: 'POST',
        body: JSON.stringify({
          contentId: created.item.id,
          theatreId: targetTheatre,
          templateId: scrTemplateId || seatTemplates[0]?.id,
          format: scrFormat,
          days: newShowDays,
          times: timesList,
        }),
      });
    }

    setNewTitle('');
    setNewTagline('');
    setNewPosterUrl('');
    showToast(
      timesList.length > 0
        ? `Published "${created.item?.title}" with ${timesList.length} start time(s).`
        : 'New catalog title published.'
    );
    await loadAll();
  };

  const handleBulkUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(bulkJson);
      const res = await apiRequest<{ createdCount: number }>('/api/admin/content/bulk', {
        method: 'POST',
        body: JSON.stringify({ items: Array.isArray(parsed) ? parsed : [parsed] }),
      });
      setBulkModalOpen(false);
      showToast(`Imported ${res.createdCount} titles cleanly.`);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid JSON format');
    }
  };

  const handleUpdateContentPatch = async (id: string, patch: Partial<ContentItem>) => {
    await apiRequest(`/api/admin/content/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await loadAll();
  };

  const handleSaveEditedContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContent) return;
    await apiRequest(`/api/admin/content/${editingContent.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: editingContent.title,
        tagline: editingContent.tagline,
        type: editingContent.type,
        category: editingContent.category,
        language: editingContent.language,
        ageRating: editingContent.ageRating,
        synopsis: editingContent.synopsis,
        visibleFrom: editingContent.visibleFrom,
      }),
    });
    setEditingContent(null);
    showToast('Catalog entry updated.');
    await loadAll();
  };

  const handleOpenSeatInspector = async (screening: AdminScreeningRow) => {
    const [res, sbRes] = await Promise.all([
      apiRequest<{
        screening: { id: string; seatLayout: SeatTemplate[] };
        availability: SeatAvailabilitySnapshot;
      }>(`/api/screenings/${screening.id}`),
      apiRequest<{ seatBookings: SeatBookingRow[] }>(
        `/api/admin/seat-bookings?screeningId=${screening.id}`
      ),
    ]);
    const seatHolders: Record<
      string,
      { userName: string; userEmail: string; bookingReference: string; bookedAt: string }
    > = {};
    for (const sb of sbRes.seatBookings) {
      seatHolders[sb.seatId] = {
        userName: sb.userName,
        userEmail: sb.userEmail,
        bookingReference: sb.bookingReference,
        bookedAt: sb.bookedAt,
      };
    }
    setSelectedSeatHolder(null);
    setSeatInspectScreening({
      id: screening.id,
      title: `${screening.contentTitle} · ${screening.theatreName} (${screening.showDate} ${screening.startTime})`,
      seatLayout: res.screening.seatLayout,
      availability: res.availability,
      seatHolders,
    });
  };

  const handleToggleBlockSeat = async (seatId: string, currentlyUnavailable: boolean) => {
    if (!seatInspectScreening) return;
    const res = await apiRequest<{ unavailableSeats: string[] }>(
      `/api/admin/screenings/${seatInspectScreening.id}/block-seats`,
      {
        method: 'POST',
        body: JSON.stringify({ seats: [seatId], block: !currentlyUnavailable }),
      }
    );
    setSeatInspectScreening((prev) =>
      prev
        ? {
            ...prev,
            availability: { ...prev.availability, unavailableSeats: res.unavailableSeats },
          }
        : null
    );
  };

  const handleExportCsv = async () => {
    const csv = await apiRequest<string>('/api/admin/bookings/export/csv');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cineverse-bookings.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = async () => {
    const xls = await apiRequest<string>('/api/admin/reports/export/excel');
    const blob = new Blob([xls], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cineverse-report.xls';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-slate-50/70 dark:bg-[#09090B]">
      {/* Collapsible SaaS Left Sidebar */}
      <aside
        className={`${
          sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'
        } shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 transition-all duration-200 flex flex-col print:hidden`}
      >
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <div className="font-display font-bold text-sm truncate">Control Center</div>
              <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 truncate">
                {subRole}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-500 hover:border-amber-500"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="p-2 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
          {NAV_CONFIG.filter((n) => allowedTabs.includes(n.id)).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                title={item.label}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="mt-auto p-4 border-t border-slate-200 dark:border-zinc-800 hidden lg:block space-y-2 text-[11px] text-slate-500">
            <div className="flex items-center justify-between">
              <span>Live Socket.IO</span>
              <span className={connected ? 'text-emerald-500 font-semibold' : 'text-rose-500'}>
                {connected ? 'Connected' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Active Sessions</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {onlineUsersCount}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Operations Workspace */}
      <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Command Search & Status Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3">
            <BackButton
              onClick={() => navigate('/')}
              fallbackTo="/"
            />
            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400 transition-colors shrink-0"
              title="Return to normal CineVerse page"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Normal Page</span>
            </Link>
            {subRole === 'Super Admin' && (
              <button
                type="button"
                disabled={maintenanceBusy}
                onClick={async () => {
                  setMaintenanceBusy(true);
                  try {
                    const res = await apiRequest<{ maintenanceMode: boolean }>('/api/admin/maintenance', {
                      method: 'POST',
                      body: JSON.stringify({ enabled: !maintenanceMode }),
                    });
                    setMaintenanceMode(res.maintenanceMode);
                    showToast(
                      res.maintenanceMode
                        ? 'Maintenance mode enabled for public writes.'
                        : 'Maintenance mode disabled; platform live.'
                    );
                  } finally {
                    setMaintenanceBusy(false);
                  }
                }}
                className={`hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors shrink-0 ${
                  maintenanceMode
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-500'
                    : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                }`}
                title="Toggle global platform maintenance mode"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    maintenanceMode ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
                  }`}
                />
                <span>{maintenanceMode ? 'Maintenance ON' : 'Platform Live'}</span>
              </button>
            )}
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
                CineVerse Operations
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Signed in as <strong>{user.displayName}</strong> · {user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-1 sm:max-w-md relative">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Global Search (users, bookings, titles, theatres)…"
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl p-2 max-h-72 overflow-y-auto space-y-1">
                  {searchResults.map((r) => (
                    <button
                      key={`${r.kind}-${r.id}`}
                      type="button"
                      onClick={() => {
                        const targetTab = (r.tab === 'catalog' ? 'content' : r.tab) as AdminTab;
                        if (allowedTabs.includes(targetTab)) setTab(targetTab);
                        setGlobalSearch('');
                        setSearchResults([]);
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{r.title}</div>
                        <div className="text-[11px] text-slate-500 truncate">{r.subtitle}</div>
                      </div>
                      <span className="text-[10px] font-semibold text-amber-500 shrink-0">
                        {r.kind}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 tabular-nums">
              <Radio className="w-3.5 h-3.5" />
              <span>{onlineUsersCount} online</span>
            </div>
          </div>
        </header>

        {error && (
          <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="font-semibold underline">
              Dismiss
            </button>
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {tab === 'overview' && (
          <AdminOverviewTab
            analytics={analytics}
            rangeDays={rangeDays}
            onRangeChange={setRangeDays}
            onlineUsersCount={onlineUsersCount}
            liveFeed={liveFeed}
          />
        )}

        {/* TAB 2: SECURITY & THREAT MONITORING */}
        {tab === 'security' && (
          <AdminSecurityTab
            data={securityData}
            onResolveAlert={async (id) => {
              await apiRequest(`/api/admin/security/alerts/${id}/resolve`, { method: 'POST' });
              showToast('Security alert marked resolved.');
              await loadAll();
            }}
            onInspectUser={handleInspectUser}
            onSecurityAction={handleSecurityAction}
            onForceReset={handleForceReset}
            onSendMessage={handleSendUserMessage}
          />
        )}

        {/* TAB 3: CONTENT CATALOG */}
        {tab === 'content' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">Content Catalog Management</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Publish movies, TV shows, or cartoons; manage visibility, flags, bulk JSON imports, and previews.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkModalOpen(true)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-amber-500"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Bulk JSON Import</span>
              </button>
            </div>

            <form
              onSubmit={handleCreateContent}
              className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Title name (Movie / TV Show / Cartoon)"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as ContentType)}
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              >
                <option value="movie">Movie</option>
                <option value="tv">TV Show</option>
                <option value="cartoon">Cartoon</option>
                <option value="event">Special Event</option>
              </select>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ContentCategory)}
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              >
                {ALL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <input
                type="text"
                value={newGenre}
                onChange={(e) => setNewGenre(e.target.value)}
                placeholder="Genres (comma-separated)"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={newLanguage}
                onChange={(e) => setNewLanguage(e.target.value)}
                placeholder="Language (e.g. Hindi, English)"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={newTagline}
                onChange={(e) => setNewTagline(e.target.value)}
                placeholder="Editorial tagline"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={newPosterUrl}
                onChange={(e) => setNewPosterUrl(e.target.value)}
                placeholder="Optional poster image URL"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <select
                value={newShowTheatreId}
                onChange={(e) => setNewShowTheatreId(e.target.value)}
                aria-label="Initial theatre for showtimes"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              >
                {theatres.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.city})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newShowTimes}
                onChange={(e) => setNewShowTimes(e.target.value)}
                placeholder="Start times (e.g. 14:00, 18:30, 21:45)"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={1}
                max={14}
                value={newShowDays}
                onChange={(e) => setNewShowDays(Number(e.target.value))}
                placeholder="Days"
                aria-label="Number of days for start times"
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-amber-400"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Publish Movie & Times</span>
              </button>
            </form>

            <div className="flex items-center justify-between gap-3">
              <input
                type="text"
                value={contentFilter}
                onChange={(e) => setContentFilter(e.target.value)}
                placeholder="Filter catalog titles…"
                className="w-full max-w-xs rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs"
              />
              <span className="text-xs text-slate-500">{filteredCatalog.length} titles</span>
            </div>

            {/* Filtered Bookings Revenue & KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Orders</div>
                <div className="font-display text-lg font-bold tabular-nums">{filteredBookings.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Confirmed Revenue</div>
                <div className="font-display text-lg font-bold tabular-nums text-emerald-500">
                  ₹{filteredBookings
                    .filter((b) => b.bookingStatus === 'Confirmed')
                    .reduce((acc, b) => acc + b.totalAmount, 0)
                    .toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Seats</div>
                <div className="font-display text-lg font-bold tabular-nums">
                  {filteredBookings.reduce((acc, b) => acc + b.seats.length, 0)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Reschedule Pending</div>
                <div className="font-display text-lg font-bold tabular-nums text-amber-500">
                  {filteredBookings.filter((b) => b.rescheduleStatus === 'requested').length}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500">
                  <tr>
                    <th className="p-3.5">Title</th>
                    <th className="p-3.5">Type / Category</th>
                    <th className="p-3.5">Discovery Flags</th>
                    <th className="p-3.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {filteredCatalog.map((c) => (
                    <tr key={c.id} className={c.archived ? 'opacity-50' : ''}>
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.title}</div>
                        <div className="text-[11px] text-slate-500">{c.language} · {c.durationMinutes} min</div>
                      </td>
                      <td className="p-3.5">
                        <span className="uppercase font-semibold text-amber-500">{c.type}</span> · {c.category}
                      </td>
                      <td className="p-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              ['trending', 'Trending'],
                              ['featured', 'Featured'],
                              ['editorsChoice', "Editor's Pick"],
                              ['isNewRelease', 'New'],
                              ['comingSoon', 'Coming Soon'],
                              ['archived', 'Archived'],
                            ] as const
                          ).map(([flag, label]) => (
                            <button
                              key={flag}
                              type="button"
                              onClick={() =>
                                handleUpdateContentPatch(c.id, {
                                  [flag]: !c[flag],
                                })
                              }
                              className={`px-2 py-0.5 rounded-md border text-[11px] ${
                                c[flag]
                                  ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300 font-semibold'
                                  : 'border-slate-300 dark:border-zinc-700 text-slate-500'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewContent(c)}
                            aria-label={`Preview ${c.title}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 hover:border-amber-500"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingContent(c)}
                            aria-label={`Edit ${c.title}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 hover:border-amber-500"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/admin/content/${c.id}`, { method: 'DELETE' });
                              showToast(`Deleted "${c.title}".`);
                              await loadAll();
                            }}
                            aria-label={`Delete ${c.title}`}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: THEATRES & SCREENINGS */}
        {tab === 'screenings' && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold">Theatres, Templates & Screenings</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Add venues, define auditorium seat layouts, schedule multi-day recurring showtimes, and block/unblock live seats.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Add Theatre */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!thName.trim()) return;
                  await apiRequest('/api/admin/theatres', {
                    method: 'POST',
                    body: JSON.stringify({ name: thName.trim(), city: thCity.trim(), address: thAddress.trim() }),
                  });
                  setThName('');
                  setThAddress('');
                  showToast('New theatre added.');
                  await loadAll();
                }}
                className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3"
              >
                <h3 className="font-display font-bold text-sm">Add Venue / Multiplex</h3>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={thName}
                    onChange={(e) => setThName(e.target.value)}
                    placeholder="Theatre Name (e.g. CineVerse LUXE)"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={thCity}
                    onChange={(e) => setThCity(e.target.value)}
                    placeholder="City"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={thAddress}
                    onChange={(e) => setThAddress(e.target.value)}
                    placeholder="Venue street address"
                    className="flex-1 rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold"
                  >
                    Add Venue
                  </button>
                </div>
              </form>

              {/* Create Seat Layout Template */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!tplName.trim()) return;
                  await apiRequest('/api/admin/seat-templates', {
                    method: 'POST',
                    body: JSON.stringify({
                      name: tplName.trim(),
                      description: 'Custom multi-tier layout (66 seats)',
                      rows: [
                        { row: 'A', tier: 'Standard', cols: 10 },
                        { row: 'B', tier: 'Standard', cols: 10 },
                        { row: 'C', tier: 'Premium', cols: 12 },
                        { row: 'D', tier: 'Premium', cols: 12 },
                        { row: 'E', tier: 'Recliner', cols: 8 },
                      ],
                    }),
                  });
                  setTplName('');
                  showToast('Seat layout template created.');
                  await loadAll();
                }}
                className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3"
              >
                <h3 className="font-display font-bold text-sm">
                  Reusable Seat Templates ({seatTemplates.length})
                </h3>
                <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                  {seatTemplates.map((t) => (
                    <span
                      key={t.id}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
                    >
                      {t.name}
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="New template name (e.g. Dolby Boutique Hall)"
                    className="flex-1 rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-slate-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
                  >
                    Create Template
                  </button>
                </div>
              </form>
            </div>

            {/* Recurring Showtime Generator */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiRequest<{ createdCount: number }>(
                  '/api/admin/screenings/recurring',
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      contentId: scrContentId,
                      theatreId: scrTheatreId,
                      templateId: scrTemplateId,
                      format: scrFormat,
                      days: scrDays,
                      times: scrTimes
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }),
                  }
                );
                showToast(`Generated ${res.createdCount} recurring showtimes.`);
                await loadAll();
              }}
              className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              <div className="lg:col-span-2">
                <label className="block text-[11px] text-slate-500 mb-1">Title</label>
                <select
                  value={scrContentId}
                  onChange={(e) => setScrContentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                >
                  {catalog.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Theatre</label>
                <select
                  value={scrTheatreId}
                  onChange={(e) => setScrTheatreId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                >
                  {theatres.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} ({t.city})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Layout / Format</label>
                <select
                  value={scrFormat}
                  onChange={(e) => setScrFormat(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                >
                  <option>IMAX 2D</option>
                  <option>IMAX 3D</option>
                  <option>Dolby Atmos</option>
                  <option>4DX</option>
                  <option>2D</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Days & Times</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={scrDays}
                    onChange={(e) => setScrDays(Number(e.target.value))}
                    className="w-16 rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={scrTimes}
                    onChange={(e) => setScrTimes(e.target.value)}
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2 py-2 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400"
              >
                Generate Showtimes
              </button>
            </form>

            {/* Screenings Table */}
            {/* Filtered Bookings Revenue & KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Orders</div>
                <div className="font-display text-lg font-bold tabular-nums">{filteredBookings.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Confirmed Revenue</div>
                <div className="font-display text-lg font-bold tabular-nums text-emerald-500">
                  ₹{filteredBookings
                    .filter((b) => b.bookingStatus === 'Confirmed')
                    .reduce((acc, b) => acc + b.totalAmount, 0)
                    .toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Seats</div>
                <div className="font-display text-lg font-bold tabular-nums">
                  {filteredBookings.reduce((acc, b) => acc + b.seats.length, 0)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Reschedule Pending</div>
                <div className="font-display text-lg font-bold tabular-nums text-amber-500">
                  {filteredBookings.filter((b) => b.rescheduleStatus === 'requested').length}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500">
                  <tr>
                    <th className="p-3.5">Title & Venue</th>
                    <th className="p-3.5">Date & Time</th>
                    <th className="p-3.5">Seats</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Operations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {screeningsList.slice(0, 35).map((s) => (
                    <tr key={s.id}>
                      <td className="p-3.5">
                        <div className="font-semibold">{s.contentTitle}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.theatreName} ({s.city}) · {s.format}
                        </div>
                      </td>
                      <td className="p-3.5 font-mono tabular-nums">
                        {s.showDate} · {s.startTime}
                      </td>
                      <td className="p-3.5 tabular-nums">
                        <span className={s.availableCount === 0 ? 'text-rose-500 font-bold' : ''}>
                          {s.availableCount}/{s.totalSeats} open
                        </span>
                      </td>
                      <td className="p-3.5">
                        {s.cancelled ? (
                          <span className="text-rose-500 font-semibold">Cancelled</span>
                        ) : s.paused ? (
                          <span className="text-amber-500 font-semibold">Paused</span>
                        ) : (
                          <span className="text-emerald-500 font-semibold">Live</span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenSeatInspector(s)}
                            className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-700 hover:border-amber-500"
                          >
                            Seat Map
                          </button>
                          {!s.cancelled && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/admin/screenings/${s.id}/pause`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ paused: !s.paused }),
                                  });
                                  await loadAll();
                                }}
                                className="px-2.5 py-1 rounded-md border border-amber-500/40 text-amber-500"
                              >
                                {s.paused ? 'Resume' : 'Pause'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/admin/screenings/${s.id}/cancel`, {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      action: 'cancel',
                                      reason: 'Auditorium maintenance',
                                    }),
                                  });
                                  showToast('Screening cancelled and affected ticket holders notified.');
                                  await loadAll();
                                }}
                                className="px-2.5 py-1 rounded-md border border-rose-500/40 text-rose-500"
                              >
                                Cancel Show
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: BOOKINGS & REFUNDS */}
        {tab === 'bookings' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">Bookings, Reschedules & Refunds</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Manage confirmed passes, approve or reject user reschedule requests, issue refunds, and export ledgers.
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Bookings CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rows = analytics?.dailyTrends || [];
                    const csv = [
                      'Date,Orders,Tickets,RevenueINR',
                      ...rows.map((r) => `${r.date},${r.bookings},${r.tickets},${r.revenue}`),
                    ].join('\n');
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `cineverse-daily-sales-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Daily Sales CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                value={bookingSearch}
                onChange={(e) => setBookingSearch(e.target.value)}
                placeholder="Search reference, customer, or title…"
                className="flex-1 min-w-[220px] rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs"
              />
              <select
                value={bookingStatusFilter}
                onChange={(e) => setBookingStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs"
              >
                <option value="all">All Bookings</option>
                <option value="reschedule_requested">Reschedule Requested</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Pending">Pending</option>
                <option value="Cancelled">Cancelled</option>
                <option value="Refund Initiated">Refund Initiated</option>
              </select>
            </div>

            {/* Filtered Bookings Revenue & KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Orders</div>
                <div className="font-display text-lg font-bold tabular-nums">{filteredBookings.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Confirmed Revenue</div>
                <div className="font-display text-lg font-bold tabular-nums text-emerald-500">
                  ₹{filteredBookings
                    .filter((b) => b.bookingStatus === 'Confirmed')
                    .reduce((acc, b) => acc + b.totalAmount, 0)
                    .toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Seats</div>
                <div className="font-display text-lg font-bold tabular-nums">
                  {filteredBookings.reduce((acc, b) => acc + b.seats.length, 0)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Reschedule Pending</div>
                <div className="font-display text-lg font-bold tabular-nums text-amber-500">
                  {filteredBookings.filter((b) => b.rescheduleStatus === 'requested').length}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500">
                  <tr>
                    <th className="p-3.5">Reference</th>
                    <th className="p-3.5">Customer</th>
                    <th className="p-3.5">Title & Showtime</th>
                    <th className="p-3.5">Seats & Total</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {filteredBookings.map((b) => (
                    <tr key={b.id}>
                      <td className="p-3.5 font-mono font-semibold text-amber-500">{b.reference}</td>
                      <td className="p-3.5">
                        <div className="font-medium">{b.userName}</div>
                        <div className="text-[11px] text-slate-500">{b.userEmail}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-medium">{b.contentTitle}</div>
                        <div className="text-[11px] text-slate-500">
                          {b.showDate} {b.showTime} · {b.theatreName}
                        </div>
                      </td>
                      <td className="p-3.5 font-mono tabular-nums">
                        <div>{b.seats.join(', ')}</div>
                        <div className="font-bold">₹{b.totalAmount}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-semibold">{b.bookingStatus}</div>
                        {b.rescheduleStatus === 'requested' && (
                          <div className="text-[11px] text-amber-500 font-semibold inline-flex items-center gap-1 mt-0.5">
                            <CalendarClock className="w-3 h-3" />
                            Reschedule Pending
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedBooking(b)}
                            className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-700"
                          >
                            Details
                          </button>
                          {b.rescheduleStatus === 'requested' && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/admin/bookings/${b.id}/reschedule/approve`, {
                                    method: 'POST',
                                  });
                                  showToast(`Approved reschedule for ${b.reference}.`);
                                  await loadAll();
                                }}
                                className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-semibold"
                              >
                                Approve Reschedule
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/admin/bookings/${b.id}/reschedule/reject`, {
                                    method: 'POST',
                                  });
                                  showToast(`Rejected reschedule for ${b.reference}.`);
                                  await loadAll();
                                }}
                                className="px-2.5 py-1 rounded-md border border-rose-500/40 text-rose-500"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {b.bookingStatus === 'Pending' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/admin/bookings/${b.id}/confirm`, {
                                  method: 'POST',
                                });
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-md bg-amber-500 text-zinc-950 font-semibold"
                            >
                              Confirm
                            </button>
                          )}
                          {b.bookingStatus !== 'Refund Initiated' && b.paymentStatus === 'paid' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/admin/bookings/${b.id}/refund`, {
                                  method: 'POST',
                                });
                                showToast(`Refund initiated for ${b.reference}.`);
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-md border border-rose-500/40 text-rose-500"
                            >
                              Refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Seat Booking Tracker: Which user booked which seat, movie & time */}
            <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-sm">Seat Booking Tracker</h3>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Track exactly which user booked a specific seat for a movie, showtime, and booking timestamp.
                  </p>
                </div>
                <input
                  type="text"
                  value={seatBookingSearch}
                  onChange={(e) => setSeatBookingSearch(e.target.value)}
                  placeholder="Filter by seat (e.g. A1), movie, user, or time…"
                  className="w-full sm:w-72 rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500 sticky top-0">
                    <tr>
                      <th className="p-3.5">Seat</th>
                      <th className="p-3.5">Movie</th>
                      <th className="p-3.5">Show Date & Time</th>
                      <th className="p-3.5">Booked By</th>
                      <th className="p-3.5">Booked At</th>
                      <th className="p-3.5">Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                    {filteredSeatBookings.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-500">
                          No matching seat bookings found.
                        </td>
                      </tr>
                    ) : (
                      filteredSeatBookings.map((sb) => (
                        <tr key={`${sb.bookingId}-${sb.seatId}`}>
                          <td className="p-3.5 font-mono font-bold text-amber-500">{sb.seatId}</td>
                          <td className="p-3.5">
                            <div className="font-semibold">{sb.contentTitle}</div>
                            <div className="text-[11px] text-slate-500">{sb.theatreName} ({sb.city})</div>
                          </td>
                          <td className="p-3.5 font-mono tabular-nums">
                            {sb.showDate} · {sb.showTime}
                          </td>
                          <td className="p-3.5">
                            <div className="font-medium">{sb.userName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{sb.userEmail}</div>
                          </td>
                          <td className="p-3.5 font-mono text-[11px] text-slate-500 tabular-nums">
                            {new Date(sb.bookedAt).toLocaleString()}
                          </td>
                          <td className="p-3.5 font-mono text-[11px]">{sb.bookingReference}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: USERS & RBAC */}
        {tab === 'users' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">Users & Role-Based Access Control</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Assign admin sub-roles, inspect accounts, or verify secondary credentials to view user email & password details.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search users by name, city…"
                  className="w-full sm:w-64 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const csv = [
                      'UID,Name,Role,SubRole,City,Status,CreatedAt',
                      ...filteredUsers.map(
                        (u) =>
                          `"${u.uid}","${u.displayName.replace(/"/g, '""')}","${u.role}","${u.adminSubRole || ''}","${u.city}","${u.blocked ? 'Blocked' : u.suspended ? 'Suspended' : 'Active'}","${u.createdAt}"`
                      ),
                    ].join('\n');
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `cineverse-users-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Users CSV
                </button>
              </div>
            </div>

            {/* Filtered Bookings Revenue & KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Orders</div>
                <div className="font-display text-lg font-bold tabular-nums">{filteredBookings.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Confirmed Revenue</div>
                <div className="font-display text-lg font-bold tabular-nums text-emerald-500">
                  ₹{filteredBookings
                    .filter((b) => b.bookingStatus === 'Confirmed')
                    .reduce((acc, b) => acc + b.totalAmount, 0)
                    .toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Filtered Seats</div>
                <div className="font-display text-lg font-bold tabular-nums">
                  {filteredBookings.reduce((acc, b) => acc + b.seats.length, 0)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3">
                <div className="text-[11px] text-slate-500">Reschedule Pending</div>
                <div className="font-display text-lg font-bold tabular-nums text-amber-500">
                  {filteredBookings.filter((b) => b.rescheduleStatus === 'requested').length}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500">
                  <tr>
                    <th className="p-3.5">Name</th>
                    <th className="p-3.5">Email</th>
                    <th className="p-3.5">Password</th>
                    <th className="p-3.5">City</th>
                    <th className="p-3.5">RBAC Role</th>
                    <th className="p-3.5">State</th>
                    <th className="p-3.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {filteredUsers.map((u) => {
                    const cred = revealedCredentials?.[u.uid];
                    return (
                    <tr key={u.uid}>
                      <td className="p-3.5">
                        <div className="font-semibold">{u.displayName}</div>
                      </td>
                      <td className="p-3.5 font-mono text-[11px]">
                        {cred ? (
                          <span className="text-slate-900 dark:text-zinc-100">{cred.email}</span>
                        ) : (
                          <span className="text-slate-400 select-none">••••••••@••••••</span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-[11px]">
                        {cred ? (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">{cred.password}</span>
                        ) : (
                          <span className="text-slate-400 select-none">••••••••</span>
                        )}
                      </td>
                      <td className="p-3.5">{u.city}</td>
                      <td className="p-3.5">
                        {subRole === 'Super Admin' ? (
                          <select
                            value={u.role === 'admin' ? u.adminSubRole || 'Super Admin' : 'user'}
                            onChange={async (e) => {
                              const val = e.target.value;
                              await apiRequest(`/api/admin/users/${u.uid}`, {
                                method: 'PATCH',
                                body: JSON.stringify(
                                  val === 'user'
                                    ? { role: 'user' }
                                    : { role: 'admin', adminSubRole: val }
                                ),
                              });
                              showToast(`Updated RBAC permissions for ${u.displayName}.`);
                              await loadAll();
                            }}
                            className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-1 text-xs"
                          >
                            <option value="user">Customer (User)</option>
                            <option value="Super Admin">Admin · Super Admin</option>
                            <option value="Content Manager">Admin · Content Manager</option>
                            <option value="Support Agent">Admin · Support Agent</option>
                            <option value="Analyst">Admin · Analyst</option>
                          </select>
                        ) : (
                          <span>{u.role === 'admin' ? u.adminSubRole || 'Admin' : 'User'}</span>
                        )}
                      </td>
                      <td className="p-3.5">
                        {u.blocked ? (
                          <span className="text-rose-500 font-semibold">Blocked</span>
                        ) : u.suspended ? (
                          <span className="text-amber-500 font-semibold">Suspended</span>
                        ) : (
                          <span className="text-emerald-500 font-semibold">Active</span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {subRole === 'Super Admin' && !isCredentialsLocked && (
                            cred ? (
                              <button
                                type="button"
                                onClick={() => setRevealedCredentials(null)}
                                className="px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400 inline-flex items-center gap-1"
                              >
                                <Lock className="w-3 h-3" />
                                Hide
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/admin/credentials-login?uid=${encodeURIComponent(
                                      u.uid
                                    )}&name=${encodeURIComponent(u.displayName)}`
                                  )
                                }
                                className="px-2.5 py-1 rounded-md bg-amber-500 text-zinc-950 font-semibold hover:bg-amber-400 inline-flex items-center gap-1"
                              >
                                <KeyRound className="w-3 h-3" />
                                View Login
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const det = await handleInspectUser(u.uid);
                              if (det) setInspectedUser(det);
                            }}
                            className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-700 hover:border-amber-500"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleSecurityAction(
                                u.uid,
                                u.suspended || u.blocked ? 'restore' : 'suspend',
                                u.suspended || u.blocked ? 'Admin restored access' : 'Temporary admin hold',
                                24
                              )
                            }
                            className="px-2.5 py-1 rounded-md border border-amber-500/40 text-amber-500"
                          >
                            {u.suspended || u.blocked ? 'Restore' : 'Suspend'}
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 7: REVIEWS & SPAM MODERATION */}
        {tab === 'reviews' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">Reviews & Spam Moderation</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Pin featured reviews, flag potential spam, reply as CineVerse Staff, or hide inappropriate content.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                {(['all', 'flagged', 'negative'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setReviewFilter(f)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${
                      reviewFilter === f
                        ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {ratingDist.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
                <h3 className="font-display font-bold text-sm mb-3">Audience Rating Distribution</h3>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ratingDist}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" opacity={0.25} />
                      <XAxis dataKey="stars" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {filteredReviews.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-sm">{r.userName}</span>
                        <span className="text-amber-500 font-semibold">{r.rating} ★</span>
                        {r.pinned && <span className="text-indigo-500 font-semibold">· Pinned</span>}
                        {r.flagged && <span className="text-rose-500 font-semibold">· Flagged</span>}
                        {(r.spamScore ?? 0) > 0.4 && (
                          <span className="text-rose-500 font-mono text-[11px]">
                            Spam Score: {Math.round((r.spamScore ?? 0) * 100)}%
                          </span>
                        )}
                        <span className="text-slate-400">· {r.status}</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-zinc-300">{r.comment}</p>
                      {r.adminReply && (
                        <div className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 px-3 py-1.5 rounded-lg">
                          <strong>Staff Reply:</strong> {r.adminReply}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/reviews/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ pinned: !r.pinned }),
                          });
                          await loadAll();
                        }}
                        className={`px-2.5 py-1 rounded-md border inline-flex items-center gap-1 ${
                          r.pinned ? 'border-indigo-500 text-indigo-500' : 'border-slate-300 dark:border-zinc-700'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                        {r.pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/reviews/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ flagged: !r.flagged }),
                          });
                          await loadAll();
                        }}
                        className={`px-2.5 py-1 rounded-md border inline-flex items-center gap-1 ${
                          r.flagged ? 'border-rose-500 text-rose-500' : 'border-slate-300 dark:border-zinc-700'
                        }`}
                      >
                        <Flag className="w-3 h-3" />
                        {r.flagged ? 'Unflag' : 'Flag'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/reviews/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({
                              status: r.status === 'approved' ? 'hidden' : 'approved',
                            }),
                          });
                          await loadAll();
                        }}
                        className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-700"
                      >
                        {r.status === 'approved' ? 'Hide' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/reviews/${r.id}`, { method: 'DELETE' });
                          await loadAll();
                        }}
                        className="p-1.5 rounded-md text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={replyTextById[r.id] || ''}
                      onChange={(e) =>
                        setReplyTextById((p) => ({ ...p, [r.id]: e.target.value }))
                      }
                      placeholder="Write official staff reply…"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const txt = (replyTextById[r.id] || '').trim();
                        if (!txt) return;
                        await apiRequest(`/api/admin/reviews/${r.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ adminReply: txt }),
                        });
                        setReplyTextById((p) => ({ ...p, [r.id]: '' }));
                        showToast('Staff reply published.');
                        await loadAll();
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 8: OFFERS, DYNAMIC PRICING & CAMPAIGNS */}
        {tab === 'offers' && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold">Offers, Dynamic Pricing & Campaigns</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Launch promo codes with usage limits & flash sales, configure surge pricing rules, and dispatch targeted/scheduled announcements.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Promo Codes & Flash Sales */}
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
                <h3 className="font-display font-bold text-sm">Promo Codes & Flash Sales</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!promoCode.trim()) return;
                    await apiRequest('/api/admin/offers', {
                      method: 'POST',
                      body: JSON.stringify({
                        code: promoCode.trim().toUpperCase(),
                        discountType: promoDiscountType,
                        value: promoVal,
                        minSubtotal: promoMinSubtotal,
                        maxDiscount: 0,
                        usageLimit: promoLimit,
                        isFlashSale: promoFlash,
                        description:
                          promoDiscountType === 'flat'
                            ? `₹${promoVal} flat off tickets${promoFlash ? ' (Flash Sale)' : ''}`
                            : `${promoVal}% off tickets${promoFlash ? ' (Flash Sale)' : ''}`,
                      }),
                    });
                    setPromoCode('');
                    showToast('Coupon created and active for every user.');
                    await loadAll();
                  }}
                  className="grid grid-cols-2 sm:grid-cols-3 gap-2"
                >
                  <input
                    type="text"
                    required
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder="CODE (e.g. SAVE100)"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs uppercase"
                  />
                  <select
                    value={promoDiscountType}
                    onChange={(e) =>
                      setPromoDiscountType(e.target.value === 'percent' ? 'percent' : 'flat')
                    }
                    aria-label="Coupon discount type"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  >
                    <option value="flat">Flat Amount (₹)</option>
                    <option value="percent">Percentage (%)</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={promoDiscountType === 'percent' ? 100 : 10000}
                    value={promoVal}
                    onChange={(e) => setPromoVal(Number(e.target.value))}
                    placeholder={promoDiscountType === 'flat' ? 'Discount ₹' : 'Discount %'}
                    aria-label="Discount amount"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    value={promoMinSubtotal}
                    onChange={(e) => setPromoMinSubtotal(Number(e.target.value))}
                    placeholder="Min order ₹ (0 = all)"
                    aria-label="Minimum subtotal"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={promoLimit}
                    onChange={(e) => setPromoLimit(Number(e.target.value))}
                    placeholder="Usage limit"
                    aria-label="Usage limit"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold"
                  >
                    Create Coupon
                  </button>
                  <label className="col-span-full inline-flex items-center gap-2 text-xs text-slate-500">
                    <input
                      type="checkbox"
                      checked={promoFlash}
                      onChange={(e) => setPromoFlash(e.target.checked)}
                    />
                    <span>Mark as Flash Sale offer</span>
                  </label>
                </form>

                <div className="space-y-2">
                  {offers.map((o) => {
                    const used = o.usedCount ?? 0;
                    const limit = o.usageLimit ?? 0;
                    const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                    return (
                    <div
                      key={o.code}
                      className="p-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-amber-500">{o.code}</span>{' '}
                          {o.isFlashSale && <span className="text-rose-500 font-semibold">· FLASH</span>}
                          <div className="text-[11px] text-slate-500">
                            {o.description} · Used {used}/{limit || '∞'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/offers/${o.code}/toggle`, { method: 'PATCH' });
                            await loadAll();
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold ${
                            o.active ? 'bg-emerald-500/15 text-emerald-500' : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {o.active ? 'Active' : 'Paused'}
                        </button>
                      </div>
                      {limit > 0 && (
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Pricing Rules */}
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
                <h3 className="font-display font-bold text-sm">Dynamic Pricing & Surge Rules</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!ruleName.trim()) return;
                    await apiRequest('/api/admin/pricing-rules', {
                      method: 'POST',
                      body: JSON.stringify({
                        name: ruleName.trim(),
                        multiplier: ruleMult,
                        condition: ruleCond.trim(),
                      }),
                    });
                    setRuleName('');
                    showToast('Dynamic pricing rule added.');
                    await loadAll();
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  <input
                    type="text"
                    required
                    value={ruleName}
                    onChange={(e) => setRuleName(e.target.value)}
                    placeholder="Rule name (e.g. IMAX Opening Night)"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={ruleCond}
                    onChange={(e) => setRuleCond(e.target.value)}
                    placeholder="Trigger condition"
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.05"
                      min="0.5"
                      max="2.5"
                      value={ruleMult}
                      onChange={(e) => setRuleMult(Number(e.target.value))}
                      className="w-20 rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
                    >
                      Add Rule
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  {pricingRules.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold">
                          {r.name} <span className="text-amber-500 font-mono">({r.multiplier}x)</span>
                        </div>
                        <div className="text-[11px] text-slate-500">{r.condition}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/pricing-rules/${r.id}/toggle`, {
                            method: 'PATCH',
                          });
                          await loadAll();
                        }}
                        className={`px-2.5 py-1 rounded-md font-semibold ${
                          r.active ? 'bg-emerald-500/15 text-emerald-500' : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {r.active ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Targeted & Scheduled Announcement Campaigns */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!annMessage.trim()) return;
                await apiRequest('/api/admin/announcements', {
                  method: 'POST',
                  body: JSON.stringify({
                    title: annTitle.trim(),
                    message: annMessage.trim(),
                    targetType: annTargetType,
                    targetValue: annTargetType === 'ALL' ? undefined : annTargetValue.trim(),
                    scheduledFor: annScheduledFor || undefined,
                  }),
                });
                setAnnMessage('');
                showToast('Campaign broadcast dispatched.');
                await loadAll();
              }}
              className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-amber-500" />
                  <span>Targeted & Scheduled Broadcast Campaigns</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Campaign Title"
                  className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                />
                <select
                  value={annTargetType}
                  onChange={(e) => setAnnTargetType(e.target.value as 'ALL' | 'CITY' | 'USER')}
                  className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                >
                  <option value="ALL">All Platform Users</option>
                  <option value="CITY">Target by City</option>
                  <option value="USER">Specific User ID</option>
                </select>
                {annTargetType !== 'ALL' && (
                  <input
                    type="text"
                    required
                    value={annTargetValue}
                    onChange={(e) => setAnnTargetValue(e.target.value)}
                    placeholder={annTargetType === 'CITY' ? 'City (e.g. Mumbai)' : 'User UID'}
                    className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                  />
                )}
                <input
                  type="datetime-local"
                  value={annScheduledFor}
                  onChange={(e) => setAnnScheduledFor(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  placeholder="Write live banner / email / notification campaign copy…"
                  className="flex-1 rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400"
                >
                  {annScheduledFor ? 'Schedule Campaign' : 'Broadcast Now'}
                </button>
              </div>

              {campaigns.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-2 text-xs">
                  {campaigns.slice(0, 6).map((cmp) => (
                    <div
                      key={cmp.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="font-semibold">{cmp.title}</span>{' '}
                        <span className="text-slate-500">
                          · {cmp.targetType}
                          {cmp.targetValue ? ` (${cmp.targetValue})` : ''} · {cmp.recipientCount} recipients
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-amber-500 uppercase">
                        {cmp.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>
        )}

        {/* TAB 9: REPORTS & AUDIT */}
        {tab === 'reports' && (
          <AdminReportsTab
            analytics={analytics}
            auditLogs={auditLogs}
            onExportCsv={handleExportCsv}
            onExportExcel={handleExportExcel}
          />
        )}
      </div>

      {/* Edit Content Modal */}
      {editingContent && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedContent}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Edit Catalog Title</h3>
              <button type="button" onClick={() => setEditingContent(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block text-slate-500 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editingContent.title}
                  onChange={(e) => setEditingContent({ ...editingContent, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Category</label>
                <select
                  value={editingContent.category}
                  onChange={(e) =>
                    setEditingContent({
                      ...editingContent,
                      category: e.target.value as ContentCategory,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 px-3 py-2"
                >
                  {ALL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Visible From (Schedule)</label>
                <input
                  type="date"
                  value={editingContent.visibleFrom || ''}
                  onChange={(e) =>
                    setEditingContent({ ...editingContent, visibleFrom: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 px-3 py-2"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-500 mb-1">Synopsis</label>
                <textarea
                  rows={3}
                  value={editingContent.synopsis}
                  onChange={(e) =>
                    setEditingContent({ ...editingContent, synopsis: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingContent(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Storefront Preview Modal */}
      {previewContent && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-72 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Storefront Card Preview</span>
              <button type="button" onClick={() => setPreviewContent(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <ContentCard item={previewContent} />
          </div>
        </div>
      )}

      {/* Bulk Upload Modal */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleBulkUpload}
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Bulk JSON Catalog Import</h3>
              <button type="button" onClick={() => setBulkModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={9}
              value={bulkJson}
              onChange={(e) => setBulkJson(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 p-3 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold"
              >
                Import JSON
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Live Seat Map Block/Unblock Inspector Modal */}
      {seatInspectScreening && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base">Live Auditorium Seat Control</h3>
                <p className="text-xs text-slate-500">{seatInspectScreening.title}</p>
                <p className="text-[11px] text-amber-500 mt-1">
                  Click any open/blocked seat to toggle maintenance block, or click a green booked seat to see who booked it and when.
                </p>
              </div>
              <button type="button" onClick={() => setSeatInspectScreening(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-10 gap-1.5">
              {seatInspectScreening.seatLayout.map((seat) => {
                const isBooked = seatInspectScreening.availability.bookedSeats.includes(seat.id);
                const isBlocked = seatInspectScreening.availability.unavailableSeats.includes(seat.id);
                const holder = seatInspectScreening.seatHolders[seat.id];
                return (
                  <button
                    key={seat.id}
                    type="button"
                    title={
                      isBooked && holder
                        ? `Booked by ${holder.userName} (${holder.userEmail}) at ${new Date(holder.bookedAt).toLocaleString()}`
                        : undefined
                    }
                    onClick={() => {
                      if (isBooked && holder) {
                        setSelectedSeatHolder({ seatId: seat.id, ...holder });
                      } else if (!isBooked) {
                        void handleToggleBlockSeat(seat.id, isBlocked);
                      }
                    }}
                    className={`py-1.5 rounded text-[11px] font-mono border ${
                      isBooked
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/30'
                        : isBlocked
                        ? 'bg-rose-500/20 border-rose-500 text-rose-500 font-bold'
                        : 'border-slate-300 dark:border-zinc-700 hover:border-amber-500'
                    }`}
                  >
                    {seat.id}
                  </button>
                );
              })}
            </div>
            {selectedSeatHolder && (
              <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs space-y-1">
                <div className="font-semibold text-emerald-500">
                  Seat {selectedSeatHolder.seatId} · Booked by {selectedSeatHolder.userName}
                </div>
                <div className="font-mono text-[11px] text-slate-600 dark:text-zinc-300">
                  Email: {selectedSeatHolder.userEmail} · Ref: {selectedSeatHolder.bookingReference}
                </div>
                <div className="text-[11px] text-slate-500">
                  Booked At: {new Date(selectedSeatHolder.bookedAt).toLocaleString()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Booking Details Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">{selectedBooking.reference}</h3>
              <button type="button" onClick={() => setSelectedBooking(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <div><strong>Title:</strong> {selectedBooking.contentTitle}</div>
              <div><strong>Customer:</strong> {selectedBooking.userName} ({selectedBooking.userEmail})</div>
              <div><strong>Venue:</strong> {selectedBooking.theatreName} ({selectedBooking.city})</div>
              <div><strong>Schedule:</strong> {selectedBooking.showDate} at {selectedBooking.showTime}</div>
              <div><strong>Seats:</strong> {selectedBooking.seats.join(', ')}</div>
              <div><strong>Payment:</strong> {selectedBooking.paymentMethod} · ₹{selectedBooking.totalAmount} ({selectedBooking.paymentStatus})</div>
              {selectedBooking.rescheduleRequest && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                  <div className="font-semibold text-amber-500">Reschedule Request</div>
                  <div>Target: {selectedBooking.rescheduleRequest.targetDate} {selectedBooking.rescheduleRequest.targetTime}</div>
                  <div>Reason: {selectedBooking.rescheduleRequest.reason}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* User Inspector Modal (when opened from Users tab) */}
      {inspectedUser && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold">{inspectedUser.user.displayName}</h3>
                <p className="text-slate-500 font-mono">{inspectedUser.user.email}</p>
              </div>
              <button type="button" onClick={() => setInspectedUser(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleForceReset(inspectedUser.user.uid)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 font-semibold"
              >
                Force Password Reset
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSecurityAction(
                    inspectedUser.user.uid,
                    'block',
                    'Blocked from User Directory'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
              >
                Block Permanently
              </button>
            </div>
            <div>
              <strong>Bookings ({inspectedUser.bookings.length}):</strong>
              <div className="mt-1 space-y-1 max-h-36 overflow-y-auto">
                {inspectedUser.bookings.map((b) => (
                  <div key={b.id} className="p-2 rounded bg-slate-50 dark:bg-zinc-900 flex justify-between">
                    <span>{b.reference} · {b.contentTitle}</span>
                    <span>₹{b.totalAmount}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
