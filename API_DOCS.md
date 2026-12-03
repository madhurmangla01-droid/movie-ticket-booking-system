# CineVerse REST & Socket.IO API Reference

## Authentication & Admin Portal Lockout
- `POST /api/auth/register` — Register with name, email, password, confirmPassword
- `POST /api/auth/login` — Email/password login returning JWT (records IP & device telemetry; enforces suspension/block status)
- `POST /api/auth/oauth-sync` — Sync Firebase ID token user profile
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password`
- `GET /api/admin/auth/lock-status` — Check 7-minute device lockout status & remaining seconds
- `POST /api/admin/auth/login` — Dedicated Admin sign-in verifying Name, Email, Password (4 failures trigger 7-minute HTTP 423 lockout)
- `GET /api/users/me`, `PATCH /api/users/me`, `POST /api/users/change-password`, `DELETE /api/users/me`

## Content Discovery
- `GET /api/content` — Filter by `q`, `category`, `type`, `genre`, `format`, `city`, `language`, `seatType`, `date`, `maxPrice`, `minRating`, `sort`
- `GET /api/content/suggestions` — Instant search autocomplete & trending/recent queries
- `GET /api/content/personalized` — Personalized recommendations & continue browsing
- `GET /api/content/:id` — Full title metadata, cast, seasons/episodes, similar titles
- `POST|DELETE /api/users/watchlist/:contentId` & `/api/users/reminders/:contentId`

## Screenings, Live Seat Selection & Waitlist
- `GET /api/theatres` & `GET /api/screenings`
- `GET /api/screenings/:id` — Live seat map & availability snapshot
- `POST /api/screenings/:id/hold` — Lock up to 8 seats for 5 minutes (enforces paused/cancelled checks)
- `POST /api/screenings/:id/release` — Release user seat hold
- `POST /api/screenings/:id/best-seats` — Adjacent optimal seat finder
- `GET|POST /api/screenings/:id/waitlist` — Query waitlist count or join sold-out priority waitlist

## Bookings, Payments & Reviews
- `POST /api/bookings/quote` — Server-computed subtotal, convenience fee, GST, promo discount
- `POST /api/bookings/checkout` — Verify seats, simulate payment (auto-releases seats on failure), issue QR pass
- `GET /api/bookings`, `GET /api/bookings/:id`, `POST /api/bookings/:id/cancel`, `POST /api/bookings/:id/reschedule`
- `GET|POST /api/reviews/:contentId`, `POST /api/feedback`, `PATCH|DELETE /api/reviews/:reviewId`, `POST /api/reviews/:reviewId/helpful`

## Admin Control Center (RBAC: Super Admin, Content Manager, Support Agent, Analyst)
- `GET /api/admin/analytics?days=7|14|30` & `GET /api/admin/search?q=...`
- `GET /api/admin/security` & `POST /api/admin/security/alerts/:id/resolve`
- `GET /api/admin/users/:uid/inspect`, `POST /api/admin/users/:uid/security-action`, `POST /api/admin/users/:uid/force-reset`, `POST /api/admin/users/:uid/message`
- `GET|POST /api/admin/content`, `POST /api/admin/content/bulk`, `PATCH|DELETE /api/admin/content/:id`
- `GET|POST /api/admin/seat-templates`, `POST /api/admin/theatres`, `GET /api/admin/screenings`, `POST /api/admin/screenings/recurring`, `PATCH /api/admin/screenings/:id/pause`, `POST /api/admin/screenings/:id/cancel`, `POST /api/admin/screenings/:id/block-seats`
- `GET /api/admin/bookings`, `POST /api/admin/bookings/:id/confirm`, `POST /api/admin/bookings/:id/refund`, `POST /api/admin/bookings/:id/reschedule/approve|reject`, `GET /api/admin/bookings/export/csv`, `GET /api/admin/reports/export/excel`
- `GET /api/admin/users`, `PATCH /api/admin/users/:uid`
- `GET /api/admin/reviews`, `PATCH|DELETE /api/admin/reviews/:id`
- `GET|POST /api/admin/offers`, `PATCH /api/admin/offers/:code/toggle`, `GET|POST /api/admin/pricing-rules`, `PATCH /api/admin/pricing-rules/:id/toggle`, `GET /api/admin/campaigns`, `POST /api/admin/announcements`
- `GET /api/admin/audit-logs`

## Socket.IO Events
- `screening:join` / `screening:leave` -> receives `seat:updated`, `seats:low_alert`
- `chat:join` / `chat:leave` / `chat:message` / `chat:typing` -> receives `chat:history`, `chat:presence`
- `user:identify` -> receives `notification:new`, `announcement:broadcast`
- `admin:join` / `admin:leave` -> receives `platform:online_count`, `admin:booking_feed`, `admin:seat_monitor`, `security:alert`, `security:login_attempt`
