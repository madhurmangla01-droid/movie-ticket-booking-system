import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { storeState } from '../models/store.ts';
import { extractClientIp } from '../services/securityService.ts';

/**
 * Layer 1-9: Comprehensive HTTP security headers protecting against MIME sniffing,
 * clickjacking, XSS/script injection, cross-origin leaks, and hardware API abuse.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https:",
      "connect-src 'self' ws: wss: https:",
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://accounts.google.com",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), interest-cohort=()'
  );
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Download-Options', 'noopen');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

/**
 * Layer 10: Blocks path traversal (../, ..\) and null-byte (%00) injection attempts.
 */
export function pathTraversalAndNullByteGuard(req: Request, res: Response, next: NextFunction) {
  const rawUrl = req.originalUrl || req.url || '';
  if (
    rawUrl.includes('\0') ||
    rawUrl.toLowerCase().includes('%00') ||
    rawUrl.includes('..') ||
    rawUrl.toLowerCase().includes('%2e%2e')
  ) {
    return res.status(400).json({ error: 'Malformed or unsafe request path.' });
  }
  next();
}

/**
 * Layer 11: Prevents browsers and intermediary proxies from caching sensitive API responses.
 */
export function apiCacheControl(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}

interface RateBucket {
  timestamps: number[];
}

function createSlidingWindowLimiter(maxRequests: number, windowMs: number, message: string) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = extractClientIp(req);
    const now = Date.now();
    const cutoff = now - windowMs;
    const bucket = buckets.get(ip) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      const oldest = bucket.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message,
        retryAfterSeconds: retryAfterSec,
      });
    }

    bucket.timestamps.push(now);
    buckets.set(ip, bucket);
    next();
  };
}

/**
 * Layer 12: Global API sliding-window rate limiter (300 requests / minute per IP).
 */
export const globalApiRateLimiter = createSlidingWindowLimiter(
  300,
  60 * 1000,
  'Too many API requests. Please slow down and try again shortly.'
);

/**
 * Layer 13: Strict authentication brute-force rate limiter (30 requests / 5 minutes per IP).
 */
export const authBruteForceRateLimiter = createSlidingWindowLimiter(
  30,
  5 * 60 * 1000,
  'Too many authentication requests from this IP. Please wait a few minutes.'
);

/**
 * Layer 14: HTTP Parameter Pollution (HPP) protection — collapses duplicate query params.
 */
export function httpParameterPollutionGuard(req: Request, _res: Response, next: NextFunction) {
  if (req.query && typeof req.query === 'object') {
    for (const key of Object.keys(req.query)) {
      const val = req.query[key];
      if (Array.isArray(val)) {
        req.query[key] = val[val.length - 1];
      }
    }
  }
  next();
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 12) return value;
  if (typeof value === 'string') {
    return value
      .replace(/\0/g, '')
      .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
      .replace(/javascript\s*:/gi, '')
      .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '');
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      clean[k] = sanitizeValue(v, depth + 1);
    }
    return clean;
  }
  return value;
}

/**
 * Layer 15 & 16: Strips prototype-pollution keys (__proto__, constructor, prototype),
 * null bytes, <script> tags, javascript: URIs, and inline event handlers from inputs.
 */
export function inputAndPrototypeSanitizer(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const key of Object.keys(req.query)) {
      if (DANGEROUS_KEYS.has(key)) {
        delete req.query[key];
      } else {
        req.query[key] = sanitizeValue(req.query[key]) as typeof req.query[string];
      }
    }
  }
  if (req.params && typeof req.params === 'object') {
    for (const key of Object.keys(req.params)) {
      if (DANGEROUS_KEYS.has(key)) {
        delete req.params[key];
      } else {
        req.params[key] = String(sanitizeValue(req.params[key]));
      }
    }
  }
  next();
}

/**
 * Layer 21: Request ID Correlation (X-Request-Id) for tamper-evident audit tracing.
 */
export function requestCorrelationId(req: Request, res: Response, next: NextFunction) {
  const existing = req.headers['x-request-id'];
  const id =
    typeof existing === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)
      ? existing
      : crypto.randomUUID();
  res.setHeader('X-Request-Id', id);
  next();
}

/**
 * Layer 22: CSRF Origin / Referer Shield for state-changing API requests.
 */
export function csrfOriginGuard(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  const origin = req.headers.origin;
  if (!origin) {
    // Non-browser API clients (curl, server-to-server) or same-origin requests without Origin header
    return next();
  }
  const host = req.headers.host;
  try {
    const parsed = new URL(origin);
    if (
      host &&
      (parsed.host === host ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1')
    ) {
      return next();
    }
  } catch {
    return res.status(403).json({ error: 'Invalid request origin.' });
  }
  return res.status(403).json({ error: 'Cross-site state-changing request blocked.' });
}

/**
 * Layer 23: Strict HTTP Method Whitelist — blocks TRACE, TRACK, CONNECT, and non-standard verbs.
 */
const ALLOWED_HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']);
export function httpMethodGuard(req: Request, res: Response, next: NextFunction) {
  if (!ALLOWED_HTTP_METHODS.has(req.method.toUpperCase())) {
    return res.status(405).json({ error: `HTTP method ${req.method} is not allowed.` });
  }
  next();
}

/**
 * Layer 24: Content-Type Enforcement on JSON mutations to block HTML-form CSRF.
 */
export function contentTypeGuard(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > 0) {
      const ct = (req.headers['content-type'] || '').toLowerCase();
      if (!ct.includes('application/json') && !ct.includes('multipart/form-data')) {
        return res.status(415).json({ error: 'Unsupported Media Type: application/json required.' });
      }
    }
  }
  next();
}

/**
 * Layer 25: SQLi / NoSQLi / Command-Injection Pattern Guard on query strings & params.
 */
const INJECTION_PATTERNS = [
  /\$where\b/i,
  /\$ne\b/i,
  /\$gt\b/i,
  /\$regex\b/i,
  /\bunion\s+select\b/i,
  /\bdrop\s+table\b/i,
  /;\s*rm\s+-rf\b/i,
];
export function injectionPatternGuard(req: Request, res: Response, next: NextFunction) {
  const inspect = (val: unknown): boolean => {
    if (typeof val === 'string') {
      return INJECTION_PATTERNS.some((rx) => rx.test(val));
    }
    if (Array.isArray(val)) return val.some(inspect);
    if (val && typeof val === 'object') {
      return Object.entries(val as Record<string, unknown>).some(
        ([k, v]) => k.startsWith('$') || inspect(v)
      );
    }
    return false;
  };
  if (inspect(req.query) || inspect(req.params)) {
    return res.status(400).json({ error: 'Suspicious query or parameter payload rejected.' });
  }
  next();
}

/**
 * Layer 26: Oversized URL & Header Length Guard (prevents ReDoS and header-overflow probes).
 */
export function urlAndHeaderLimitGuard(req: Request, res: Response, next: NextFunction) {
  const rawUrl = req.originalUrl || req.url || '';
  const ua = req.headers['user-agent'] || '';
  if (rawUrl.length > 2048 || ua.length > 512) {
    return res.status(414).json({ error: 'Request URI or header exceeds safe size limit.' });
  }
  next();
}

/**
 * Layer 27: Admin API Strict Rate Limiter (120 requests / minute per IP).
 */
export const adminApiRateLimiter = createSlidingWindowLimiter(
  120,
  60 * 1000,
  'Admin API rate limit reached. Please wait briefly.'
);

/**
 * Layer 28: Anti-Scalping Booking & Seat Hold Rate Limiter (45 requests / minute per IP).
 */
export const bookingRateLimiter = createSlidingWindowLimiter(
  45,
  60 * 1000,
  'Too many seat-hold or booking requests. Please slow down.'
);

/**
 * Layer 29: Honeypot Trap Routes — blocks automated vulnerability scanners probing secret files.
 */
const HONEYPOT_PATHS = new Set([
  '/.env',
  '/.git/config',
  '/wp-login.php',
  '/wp-admin',
  '/phpmyadmin',
  '/server-status',
  '/actuator/env',
]);
export function honeypotGuard(req: Request, res: Response, next: NextFunction) {
  const cleanPath = (req.path || '').toLowerCase();
  if (HONEYPOT_PATHS.has(cleanPath)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  next();
}

/**
 * Layer 30: Suspicious Scanner / Exploit Tool User-Agent Blocker.
 */
const SCANNER_UA_REGEX = /(sqlmap|nikto|nessus|acunetix|masscan|zgrab|dirbuster|gobuster)/i;
export function scannerUserAgentGuard(req: Request, res: Response, next: NextFunction) {
  const ua = req.headers['user-agent'] || '';
  if (typeof ua === 'string' && SCANNER_UA_REGEX.test(ua)) {
    return res.status(403).json({ error: 'Automated scanner traffic blocked.' });
  }
  next();
}

/**
 * Layer 31: Deep JSON Nesting & Key-Count Bomb Guard (max depth 10, max 150 keys per object).
 */
function checkJsonComplexity(val: unknown, depth = 0): boolean {
  if (depth > 10) return false;
  if (Array.isArray(val)) {
    if (val.length > 500) return false;
    return val.every((item) => checkJsonComplexity(item, depth + 1));
  }
  if (val && typeof val === 'object') {
    const keys = Object.keys(val as Record<string, unknown>);
    if (keys.length > 150) return false;
    return keys.every((k) => checkJsonComplexity((val as Record<string, unknown>)[k], depth + 1));
  }
  return true;
}
export function jsonBombGuard(req: Request, res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object' && !checkJsonComplexity(req.body)) {
    return res.status(400).json({ error: 'Request payload structure exceeds complexity limits.' });
  }
  next();
}

/**
 * Layer 32: Admin Response No-Index Hardening (prevents search engine indexing of admin routes).
 */
export function adminNoIndexHeader(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  next();
}

/**
 * Layer 33: Global Maintenance Mode Gate (allows health, admin auth, and admin APIs).
 */
export function maintenanceModeGuard(req: Request, res: Response, next: NextFunction) {
  if (!storeState.maintenanceMode) return next();
  const p = req.path || '';
  if (
    p === '/health' ||
    p === '/site-status' ||
    p.startsWith('/admin') ||
    p.startsWith('/auth')
  ) {
    return next();
  }
  if (req.method !== 'GET') {
    return res.status(503).json({
      error: storeState.maintenanceMessage || 'Platform is currently in maintenance mode.',
      maintenanceMode: true,
    });
  }
  next();
}

/**
 * Layer 34: Timing-safe constant-time string comparison helper.
 */
export function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Layer 35: Sanitized Global Error Handler (never leaks stack traces or filesystem paths).
 */
export function secureErrorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const status =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message =
    status < 500 && err instanceof Error
      ? err.message
      : 'An unexpected security or server error occurred.';
  if (!res.headersSent) {
    res.status(status).json({ error: message });
  }
}
