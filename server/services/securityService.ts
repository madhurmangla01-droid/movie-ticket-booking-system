import crypto from 'node:crypto';
import { Request } from 'express';
import { auditLogs, loginAttempts, securityAlerts, users } from '../models/store.ts';
import { getIO } from '../socket/index.ts';
import { LoginAttemptRecord, SecurityAlert } from '../types/index.ts';
import { pushNotification } from './emailService.ts';

export const ADMIN_MAX_FAILED_ATTEMPTS = 4;
export const ADMIN_LOCK_DURATION_MS = 7 * 60 * 1000; // 7 minutes
export const CREDENTIALS_MAX_FAILED_ATTEMPTS = 3; // > 3 attempts triggers 7-minute hide
export const CREDENTIALS_LOCK_DURATION_MS = 7 * 60 * 1000; // 7 minutes

interface LockBucket {
  failedCount: number;
  lockedUntil: number | null;
}

const adminLockBuckets = new Map<string, LockBucket>();
const credentialsLockBuckets = new Map<string, LockBucket>();
const userFailureCounts = new Map<string, number>();

export function extractClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function parseDeviceSummary(ua: string): string {
  const s = ua || 'Unknown Device';
  let browser = 'Browser';
  if (s.includes('Edg/')) browser = 'Edge';
  else if (s.includes('Chrome/') && !s.includes('Chromium')) browser = 'Chrome';
  else if (s.includes('Firefox/')) browser = 'Firefox';
  else if (s.includes('Safari/') && !s.includes('Chrome')) browser = 'Safari';
  else if (s.toLowerCase().includes('node') || s.toLowerCase().includes('undici')) browser = 'API Client';

  let os = 'Desktop';
  if (s.includes('iPhone') || s.includes('iPad')) os = 'iOS';
  else if (s.includes('Android')) os = 'Android';
  else if (s.includes('Mac OS X')) os = 'macOS';
  else if (s.includes('Windows')) os = 'Windows';
  else if (s.includes('Linux')) os = 'Linux';

  return `${browser} · ${os}`;
}

export function getDeviceBucketKey(req: Request): string {
  const ip = extractClientIp(req);
  const clientTag = String(req.headers['x-device-id'] || '').trim().slice(0, 64);
  const ua = String(req.headers['user-agent'] || '').slice(0, 80);
  return clientTag ? `${ip}|${clientTag}` : `${ip}|${ua}`;
}

export function getAdminLockStatus(req: Request): {
  locked: boolean;
  lockedUntil: number | null;
  remainingSeconds: number;
  failedCount: number;
} {
  const key = getDeviceBucketKey(req);
  const bucket = adminLockBuckets.get(key);
  if (!bucket) {
    return { locked: false, lockedUntil: null, remainingSeconds: 0, failedCount: 0 };
  }

  const now = Date.now();
  if (bucket.lockedUntil && bucket.lockedUntil <= now) {
    // Lock expired -> reset counter automatically
    adminLockBuckets.delete(key);
    return { locked: false, lockedUntil: null, remainingSeconds: 0, failedCount: 0 };
  }

  if (bucket.lockedUntil && bucket.lockedUntil > now) {
    return {
      locked: true,
      lockedUntil: bucket.lockedUntil,
      remainingSeconds: Math.ceil((bucket.lockedUntil - now) / 1000),
      failedCount: bucket.failedCount,
    };
  }

  return {
    locked: false,
    lockedUntil: null,
    remainingSeconds: 0,
    failedCount: bucket.failedCount,
  };
}

export function clearAdminFailureBucket(req: Request) {
  const key = getDeviceBucketKey(req);
  adminLockBuckets.delete(key);
}

export function emitSecurityAlert(params: {
  severity: SecurityAlert['severity'];
  title: string;
  message: string;
  ipAddress: string;
  targetEmail?: string;
  targetUserId?: string;
}) {
  const alert: SecurityAlert = {
    id: `sec_${crypto.randomBytes(5).toString('hex')}`,
    severity: params.severity,
    title: params.title,
    message: params.message,
    ipAddress: params.ipAddress,
    targetEmail: params.targetEmail,
    targetUserId: params.targetUserId,
    resolved: false,
    createdAt: new Date().toISOString(),
  };
  securityAlerts.unshift(alert);
  if (securityAlerts.length > 200) securityAlerts.pop();

  // Notify all Super Admins via in-app notification & Socket.IO
  for (const u of users.values()) {
    if (u.role === 'admin' && (!u.adminSubRole || u.adminSubRole === 'Super Admin')) {
      pushNotification(u.uid, `Security Alert: ${params.title}`, params.message, 'security');
    }
  }

  const io = getIO();
  if (io) {
    io.to('admin:control').emit('security:alert', alert);
  }
  return alert;
}

export function recordLoginAttempt(params: {
  req: Request;
  portal: 'user' | 'admin' | 'credentials';
  attemptedName: string;
  attemptedEmail: string;
  userId?: string;
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
  status: LoginAttemptRecord['status'];
  reason?: string;
  suspicious?: boolean;
}): LoginAttemptRecord {
  const ipAddress = extractClientIp(params.req);
  const userAgent = String(params.req.headers['user-agent'] || 'Unknown');
  const record: LoginAttemptRecord = {
    id: `att_${crypto.randomBytes(5).toString('hex')}`,
    portal: params.portal,
    attemptedName: params.attemptedName || '—',
    attemptedEmail: params.attemptedEmail || '—',
    userId: params.userId,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    actorName: params.actorName,
    ipAddress,
    userAgent: userAgent.slice(0, 180),
    deviceInfo: parseDeviceSummary(userAgent),
    status: params.status,
    reason: params.reason,
    suspicious: Boolean(params.suspicious),
    createdAt: new Date().toISOString(),
  };

  loginAttempts.unshift(record);
  if (loginAttempts.length > 400) loginAttempts.pop();

  const io = getIO();
  if (io) {
    io.to('admin:control').emit('security:login_attempt', record);
  }

  return record;
}

export function registerAdminLoginFailure(params: {
  req: Request;
  attemptedName: string;
  attemptedEmail: string;
  userId?: string;
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
  reason: string;
}) {
  const key = getDeviceBucketKey(params.req);
  const ipAddress = extractClientIp(params.req);
  const existing = adminLockBuckets.get(key) || { failedCount: 0, lockedUntil: null };
  existing.failedCount += 1;

  const isLockedNow = existing.failedCount >= ADMIN_MAX_FAILED_ATTEMPTS;
  if (isLockedNow) {
    existing.lockedUntil = Date.now() + ADMIN_LOCK_DURATION_MS;
  }
  adminLockBuckets.set(key, existing);

  const attempt = recordLoginAttempt({
    req: params.req,
    portal: 'admin',
    attemptedName: params.attemptedName,
    attemptedEmail: params.attemptedEmail,
    userId: params.userId,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    actorName: params.actorName,
    status: isLockedNow ? 'locked' : 'failed',
    reason: params.reason,
    suspicious: existing.failedCount >= 3 || isLockedNow,
  });

  const actorDesc = params.actorEmail
    ? ` (signed-in account: ${params.actorName || 'User'} <${params.actorEmail}>)`
    : '';

  if (isLockedNow) {
    emitSecurityAlert({
      severity: 'critical',
      title: 'Admin Portal 7-Minute Lockout Triggered',
      message: `4 consecutive failed admin login attempts detected from IP ${ipAddress} (${attempt.deviceInfo})${actorDesc} targeting "${params.attemptedEmail}". Admin portal hidden for 7 minutes.`,
      ipAddress,
      targetEmail: params.actorEmail || params.attemptedEmail,
      targetUserId: params.actorUserId || params.userId,
    });
    auditLogs.unshift({
      id: `aud_${crypto.randomBytes(5).toString('hex')}`,
      actorId: params.actorUserId || 'system',
      actorEmail: params.actorEmail || 'security@cineverse.local',
      action: 'ADMIN_LOGIN_LOCKOUT',
      targetType: 'security',
      targetId: ipAddress,
      details: `4 failed admin attempts for ${params.attemptedEmail}${actorDesc} (${attempt.deviceInfo})`,
      createdAt: new Date().toISOString(),
    });
  } else if (existing.failedCount >= 2) {
    emitSecurityAlert({
      severity: 'medium',
      title: 'Repeated Failed Admin Logins',
      message: `${existing.failedCount} failed admin attempts from IP ${ipAddress} (${attempt.deviceInfo})${actorDesc} for "${params.attemptedEmail}".`,
      ipAddress,
      targetEmail: params.actorEmail || params.attemptedEmail,
      targetUserId: params.actorUserId || params.userId,
    });
  }

  return {
    failedCount: existing.failedCount,
    attemptsRemaining: Math.max(0, ADMIN_MAX_FAILED_ATTEMPTS - existing.failedCount),
    locked: isLockedNow,
    lockedUntil: existing.lockedUntil,
    remainingSeconds: isLockedNow ? Math.ceil(ADMIN_LOCK_DURATION_MS / 1000) : 0,
  };
}

export function registerUserLoginFailure(params: {
  req: Request;
  attemptedEmail: string;
  userId?: string;
  reason: string;
}) {
  const ipAddress = extractClientIp(params.req);
  const key = `${ipAddress}|${params.attemptedEmail.toLowerCase()}`;
  const count = (userFailureCounts.get(key) || 0) + 1;
  userFailureCounts.set(key, count);

  const suspicious = count >= 3;
  const attempt = recordLoginAttempt({
    req: params.req,
    portal: 'user',
    attemptedName: params.attemptedEmail.split('@')[0] || 'Unknown',
    attemptedEmail: params.attemptedEmail,
    userId: params.userId,
    status: 'failed',
    reason: params.reason,
    suspicious,
  });

  if (count === 3 || count === 5) {
    emitSecurityAlert({
      severity: count >= 5 ? 'high' : 'medium',
      title: 'Suspicious Account Login Failures',
      message: `${count} consecutive failed logins detected for ${params.attemptedEmail} from IP ${ipAddress} (${attempt.deviceInfo}).`,
      ipAddress,
      targetEmail: params.attemptedEmail,
      targetUserId: params.userId,
    });
  }
}

export function clearUserFailureBucket(req: Request, email: string) {
  const ipAddress = extractClientIp(req);
  userFailureCounts.delete(`${ipAddress}|${email.toLowerCase()}`);
}

export function getCredentialsLockStatus(req: Request): {
  locked: boolean;
  lockedUntil: number | null;
  remainingSeconds: number;
  failedCount: number;
} {
  const key = getDeviceBucketKey(req);
  const bucket = credentialsLockBuckets.get(key);
  if (!bucket) {
    return { locked: false, lockedUntil: null, remainingSeconds: 0, failedCount: 0 };
  }

  const now = Date.now();
  if (bucket.lockedUntil && bucket.lockedUntil <= now) {
    credentialsLockBuckets.delete(key);
    return { locked: false, lockedUntil: null, remainingSeconds: 0, failedCount: 0 };
  }

  if (bucket.lockedUntil && bucket.lockedUntil > now) {
    return {
      locked: true,
      lockedUntil: bucket.lockedUntil,
      remainingSeconds: Math.ceil((bucket.lockedUntil - now) / 1000),
      failedCount: bucket.failedCount,
    };
  }

  return {
    locked: false,
    lockedUntil: null,
    remainingSeconds: 0,
    failedCount: bucket.failedCount,
  };
}

export function clearCredentialsFailureBucket(req: Request) {
  const key = getDeviceBucketKey(req);
  credentialsLockBuckets.delete(key);
}

export function registerCredentialsLoginFailure(params: {
  req: Request;
  attemptedName: string;
  attemptedEmail: string;
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
  reason: string;
}) {
  const key = getDeviceBucketKey(params.req);
  const ipAddress = extractClientIp(params.req);
  const existing = credentialsLockBuckets.get(key) || { failedCount: 0, lockedUntil: null };
  existing.failedCount += 1;

  // Lock when someone attempts to access this section more than three times (> 3 => 4th attempt)
  const isLockedNow = existing.failedCount > CREDENTIALS_MAX_FAILED_ATTEMPTS;
  if (isLockedNow) {
    existing.lockedUntil = Date.now() + CREDENTIALS_LOCK_DURATION_MS;
  }
  credentialsLockBuckets.set(key, existing);

  const attempt = recordLoginAttempt({
    req: params.req,
    portal: 'credentials',
    attemptedName: params.attemptedName,
    attemptedEmail: params.attemptedEmail,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    actorName: params.actorName,
    status: isLockedNow ? 'locked' : 'failed',
    reason: params.reason,
    suspicious: existing.failedCount >= 3 || isLockedNow,
  });

  if (isLockedNow) {
    emitSecurityAlert({
      severity: 'critical',
      title: 'Credentials Vault 7-Minute Lockout Triggered',
      message: `More than 3 failed attempts to view user login details detected from IP ${ipAddress} (${attempt.deviceInfo}). Option hidden for 7 minutes.`,
      ipAddress,
      targetEmail: params.actorEmail || params.attemptedEmail,
      targetUserId: params.actorUserId,
    });
  }

  return {
    failedCount: existing.failedCount,
    attemptsRemaining: Math.max(0, CREDENTIALS_MAX_FAILED_ATTEMPTS + 1 - existing.failedCount),
    locked: isLockedNow,
    lockedUntil: existing.lockedUntil,
    remainingSeconds: isLockedNow ? Math.ceil(CREDENTIALS_LOCK_DURATION_MS / 1000) : 0,
  };
}
