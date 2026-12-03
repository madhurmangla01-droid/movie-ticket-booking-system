import { Router } from 'express';
import * as adminCtrl from '../controllers/adminController.ts';
import * as authCtrl from '../controllers/authController.ts';
import * as bookingCtrl from '../controllers/bookingController.ts';
import * as contentCtrl from '../controllers/contentController.ts';
import * as geminiCtrl from '../controllers/geminiController.ts';
import * as reviewCtrl from '../controllers/reviewController.ts';
import * as screeningCtrl from '../controllers/screeningController.ts';
import { optionalAuth, requireAdmin, requireAdminRole, requireAuth } from '../middleware/auth.ts';
import {
  adminApiRateLimiter,
  adminNoIndexHeader,
  authBruteForceRateLimiter,
  bookingRateLimiter,
} from '../middleware/security.ts';
import { storeState } from '../models/store.ts';

export const apiRouter = Router();

// Health check & public site status
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'CineVerse API' });
});
apiRouter.get('/site-status', (_req, res) => {
  res.json({
    maintenanceMode: storeState.maintenanceMode,
    maintenanceMessage: storeState.maintenanceMessage,
  });
});

// Apply anti-scalping rate limit to hold & checkout, and strict rate limit + noindex to admin routes
apiRouter.use('/admin', adminNoIndexHeader, adminApiRateLimiter);
apiRouter.use('/screenings/:id/hold', bookingRateLimiter);
apiRouter.use('/bookings/checkout', bookingRateLimiter);

// Authentication & Profile (protected by brute-force rate limiter)
apiRouter.post('/auth/register', authBruteForceRateLimiter, authCtrl.register);
apiRouter.post('/auth/login', authBruteForceRateLimiter, authCtrl.login);
apiRouter.post('/auth/oauth-sync', requireAuth, authCtrl.oauthSync);
apiRouter.post('/auth/forgot-password', authBruteForceRateLimiter, authCtrl.forgotPassword);
apiRouter.post('/auth/reset-password', authBruteForceRateLimiter, authCtrl.resetPassword);
apiRouter.get('/auth/admin-claim-status', optionalAuth, authCtrl.getAdminClaimStatus);
apiRouter.post('/auth/admin-claim', authBruteForceRateLimiter, requireAuth, authCtrl.claimOrVerifyAdmin);

// Dedicated Admin Authentication & 4-Attempt / 7-Minute Security Lock
apiRouter.get('/admin/auth/lock-status', authCtrl.getAdminAuthLockStatus);
apiRouter.post('/admin/auth/login', authBruteForceRateLimiter, authCtrl.adminLogin);

// Credentials Vault Authentication (>3 attempts -> 7-minute hide)
apiRouter.get('/admin/credentials/lock-status', requireAuth, requireAdmin, authCtrl.getCredentialsAuthLockStatus);
apiRouter.post('/admin/credentials/login', authBruteForceRateLimiter, requireAuth, requireAdmin, authCtrl.credentialsVaultLogin);

apiRouter.get('/users/me', requireAuth, authCtrl.getMe);
apiRouter.patch('/users/me', requireAuth, authCtrl.updateProfile);
apiRouter.post('/users/change-password', requireAuth, authCtrl.changePassword);
apiRouter.delete('/users/me', requireAuth, authCtrl.deleteAccount);

// Content Discovery
apiRouter.get('/content', optionalAuth, contentCtrl.listContent);
apiRouter.get('/content/suggestions', optionalAuth, contentCtrl.getSearchSuggestions);
apiRouter.get('/content/personalized', optionalAuth, contentCtrl.getPersonalizedDiscovery);
apiRouter.get('/content/:id', optionalAuth, contentCtrl.getContentDetails);
apiRouter.post('/users/watchlist/:contentId', requireAuth, contentCtrl.toggleWatchlist);
apiRouter.delete('/users/watchlist/:contentId', requireAuth, contentCtrl.toggleWatchlist);
apiRouter.post('/users/reminders/:contentId', requireAuth, contentCtrl.toggleReminder);
apiRouter.delete('/users/reminders/:contentId', requireAuth, contentCtrl.toggleReminder);

// Theatres, Screenings & Waitlist
apiRouter.get('/theatres', screeningCtrl.listTheatres);
apiRouter.get('/screenings', screeningCtrl.listScreenings);
apiRouter.get('/screenings/:id', screeningCtrl.getScreeningDetails);
apiRouter.post('/screenings/:id/hold', requireAuth, screeningCtrl.holdSeats);
apiRouter.post('/screenings/:id/release', requireAuth, screeningCtrl.releaseSeats);
apiRouter.post('/screenings/:id/best-seats', screeningCtrl.bestAvailableSeats);
apiRouter.get('/screenings/:id/waitlist', optionalAuth, screeningCtrl.getWaitlistStatus);
apiRouter.post('/screenings/:id/waitlist', requireAuth, screeningCtrl.joinWaitlist);

// Bookings, Payments & Offers
apiRouter.get('/offers', bookingCtrl.listOffers);
apiRouter.post('/bookings/quote', bookingCtrl.previewQuote);
apiRouter.post('/bookings/checkout', requireAuth, bookingCtrl.checkoutAndConfirm);
apiRouter.get('/bookings', requireAuth, bookingCtrl.listMyBookings);
apiRouter.get('/bookings/:id', requireAuth, bookingCtrl.getBookingById);
apiRouter.post('/bookings/:id/cancel', requireAuth, bookingCtrl.cancelMyBooking);
apiRouter.post('/bookings/:id/reschedule', requireAuth, bookingCtrl.requestRescheduleBooking);

// Notifications
apiRouter.get('/notifications', optionalAuth, bookingCtrl.listNotifications);
apiRouter.post('/notifications/:id/read', requireAuth, bookingCtrl.markNotificationRead);
apiRouter.delete('/notifications/:id', requireAuth, bookingCtrl.deleteNotification);

// Public Reviews & Feedback
apiRouter.get('/reviews/:contentId', reviewCtrl.listReviews);
apiRouter.post('/reviews/:contentId', requireAuth, reviewCtrl.createReview);
apiRouter.post('/feedback', optionalAuth, reviewCtrl.submitPlatformFeedback);
apiRouter.patch('/reviews/:reviewId', requireAuth, reviewCtrl.updateReview);
apiRouter.delete('/reviews/:reviewId', requireAuth, reviewCtrl.deleteReview);
apiRouter.post('/reviews/:reviewId/helpful', requireAuth, reviewCtrl.toggleHelpful);

// Concierge & Studio Features
apiRouter.post('/gemini/chat', geminiCtrl.chatConcierge);
apiRouter.post('/gemini/poster', geminiCtrl.generateCustomPoster);
apiRouter.post('/gemini/animate', geminiCtrl.animatePhotoToVideo);

// Protected Admin Routes (RBAC across Super Admin, Content Manager, Support Agent, Analyst)
apiRouter.get('/admin/analytics', requireAuth, requireAdmin, adminCtrl.getAnalytics);
apiRouter.get('/admin/search', requireAuth, requireAdmin, adminCtrl.adminGlobalSearch);

// Security & Threat Monitoring (Super Admin)
apiRouter.get('/admin/security', requireAuth, requireAdminRole('Super Admin'), adminCtrl.adminGetSecurityDashboard);
apiRouter.post('/admin/security/alerts/:id/resolve', requireAuth, requireAdminRole('Super Admin'), adminCtrl.adminResolveSecurityAlert);
apiRouter.get('/admin/users/:uid/inspect', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminInspectUser);
apiRouter.post('/admin/users/:uid/security-action', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminSuspendOrBlockUser);
apiRouter.post('/admin/users/:uid/force-reset', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminForcePasswordReset);
apiRouter.post('/admin/users/:uid/message', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminSendUserMessage);

// Content & Scheduling (Super Admin, Content Manager)
apiRouter.get('/admin/content', requireAuth, requireAdminRole('Super Admin', 'Content Manager', 'Analyst'), adminCtrl.adminListContent);
apiRouter.post('/admin/content', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminCreateContent);
apiRouter.post('/admin/content/bulk', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminBulkUploadContent);
apiRouter.patch('/admin/content/:id', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminUpdateContent);
apiRouter.delete('/admin/content/:id', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminDeleteContent);

apiRouter.get('/admin/seat-templates', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminListSeatTemplates);
apiRouter.post('/admin/seat-templates', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminCreateSeatTemplate);
apiRouter.post('/admin/theatres', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminCreateTheatre);
apiRouter.get('/admin/screenings', requireAuth, requireAdminRole('Super Admin', 'Content Manager', 'Support Agent'), adminCtrl.adminListScreenings);
apiRouter.post('/admin/screenings/recurring', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminCreateRecurringScreenings);
apiRouter.patch('/admin/screenings/:id/pause', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminToggleScreeningPause);
apiRouter.post('/admin/screenings/:id/cancel', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminCancelOrRescheduleScreening);
apiRouter.post('/admin/screenings/:id/block-seats', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminBlockScreeningSeats);

// Bookings & Exports (Super Admin, Support Agent, Analyst for exports)
apiRouter.get('/admin/bookings', requireAuth, requireAdminRole('Super Admin', 'Support Agent', 'Analyst'), adminCtrl.adminListBookings);
apiRouter.get('/admin/seat-bookings', requireAuth, requireAdminRole('Super Admin', 'Content Manager', 'Support Agent', 'Analyst'), adminCtrl.adminGetSeatBookings);
apiRouter.post('/admin/bookings/:id/confirm', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminManualConfirmBooking);
apiRouter.post('/admin/bookings/:id/refund', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminRefundBooking);
apiRouter.post('/admin/bookings/:id/reschedule/approve', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminApproveReschedule);
apiRouter.post('/admin/bookings/:id/reschedule/reject', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminRejectReschedule);
apiRouter.get('/admin/bookings/export/csv', requireAuth, requireAdminRole('Super Admin', 'Support Agent', 'Analyst'), adminCtrl.adminExportBookingsCsv);
apiRouter.get('/admin/reports/export/excel', requireAuth, requireAdminRole('Super Admin', 'Analyst'), adminCtrl.adminExportReportsExcel);

// Users & RBAC (Super Admin, Support Agent)
apiRouter.get('/admin/users', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminListUsers);
apiRouter.get('/admin/users/credentials', requireAuth, requireAdminRole('Super Admin'), adminCtrl.adminListUserCredentials);
apiRouter.get('/admin/users/:uid/credentials', requireAuth, requireAdminRole('Super Admin'), adminCtrl.adminGetSingleUserCredentials);
apiRouter.patch('/admin/users/:uid', requireAuth, requireAdminRole('Super Admin'), adminCtrl.adminUpdateUserRoleOrStatus);

// Reviews & Moderation (Super Admin, Support Agent)
apiRouter.get('/admin/reviews', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminListReviews);
apiRouter.patch('/admin/reviews/:id', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminModerateReview);
apiRouter.delete('/admin/reviews/:id', requireAuth, requireAdminRole('Super Admin', 'Support Agent'), adminCtrl.adminDeleteReview);

// Promos, Dynamic Pricing & Campaigns (Super Admin, Content Manager, Support Agent)
apiRouter.get('/admin/offers', requireAuth, requireAdminRole('Super Admin', 'Content Manager', 'Support Agent'), adminCtrl.adminListOffers);
apiRouter.post('/admin/offers', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminCreatePromo);
apiRouter.patch('/admin/offers/:code/toggle', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminTogglePromo);
apiRouter.get('/admin/pricing-rules', requireAuth, requireAdminRole('Super Admin', 'Content Manager', 'Analyst'), adminCtrl.adminListPricingRules);
apiRouter.post('/admin/pricing-rules', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminCreatePricingRule);
apiRouter.patch('/admin/pricing-rules/:id/toggle', requireAuth, requireAdminRole('Super Admin', 'Content Manager'), adminCtrl.adminTogglePricingRule);
apiRouter.get('/admin/campaigns', requireAuth, requireAdminRole('Super Admin', 'Support Agent', 'Content Manager'), adminCtrl.adminListCampaigns);
apiRouter.post('/admin/announcements', requireAuth, requireAdminRole('Super Admin', 'Support Agent', 'Content Manager'), adminCtrl.adminBroadcastAnnouncement);

// Audit Logs & Maintenance Mode (Super Admin, Analyst)
apiRouter.get('/admin/audit-logs', requireAuth, requireAdminRole('Super Admin', 'Analyst'), adminCtrl.adminListAuditLogs);
apiRouter.get('/admin/maintenance', requireAuth, requireAdminRole('Super Admin', 'Analyst', 'Content Manager', 'Support Agent'), adminCtrl.adminGetMaintenanceStatus);
apiRouter.post('/admin/maintenance', requireAuth, requireAdminRole('Super Admin'), adminCtrl.adminSetMaintenanceStatus);

// Catch-all 404 for unknown /api/* endpoints so they return JSON instead of SPA HTML
apiRouter.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});
