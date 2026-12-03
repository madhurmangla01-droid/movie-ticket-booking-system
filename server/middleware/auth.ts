import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ADMIN_EMAIL, adminAuth, JWT_SECRET, PRIMARY_ADMIN_EMAIL } from '../config/env.ts';
import { users } from '../models/store.ts';
import { AdminSubRole, UserRecord } from '../types/index.ts';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  adminSubRole?: AdminSubRole;
  emailVerified: boolean;
  photoURL?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

function isAccountRestricted(record: UserRecord): string | null {
  if (record.blocked) {
    return record.blockReason
      ? `Account permanently blocked: ${record.blockReason}`
      : 'This account has been permanently blocked by CineVerse Security.';
  }
  if (record.suspended) {
    if (record.suspendedUntil && new Date(record.suspendedUntil).getTime() <= Date.now()) {
      record.suspended = false;
      record.suspendedUntil = undefined;
      return null;
    }
    return record.blockReason
      ? `Account temporarily suspended: ${record.blockReason}`
      : 'This account has been temporarily suspended by an administrator.';
  }
  return null;
}

export function ensureUserRecord(
  uid: string,
  email: string,
  displayName: string,
  emailVerified: boolean,
  photoURL?: string
): UserRecord {
  const existing = users.get(uid);
  const isDefaultAdmin =
    (email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
      email.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()) &&
    emailVerified;

  if (existing) {
    if (isDefaultAdmin && existing.role !== 'admin') {
      existing.role = 'admin';
      existing.adminSubRole = existing.adminSubRole || 'Super Admin';
    }
    if (photoURL && !existing.photoURL) {
      existing.photoURL = photoURL;
    }
    if (displayName && existing.displayName === 'Guest Viewer') {
      existing.displayName = displayName;
    }
    return existing;
  }

  const now = new Date().toISOString();
  const created: UserRecord = {
    uid,
    email,
    displayName: displayName || email.split('@')[0] || 'CineVerse Member',
    role: isDefaultAdmin ? 'admin' : 'user',
    adminSubRole: isDefaultAdmin ? 'Super Admin' : undefined,
    city: 'Bengaluru',
    phone: '',
    bio: '',
    photoURL,
    theme: 'dark',
    emailReminders: true,
    marketingEmails: false,
    suspended: false,
    blocked: false,
    emailVerified,
    watchlist: [],
    reminders: [],
    recentlyViewed: [],
    recentSearches: [],
    createdAt: now,
    updatedAt: now,
  };
  users.set(uid, created);
  return created;
}

async function decodeBearerToken(token: string): Promise<AuthUser | null> {
  // 1. Try local JWT first if signed by our server
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      uid: string;
      email: string;
      role?: 'user' | 'admin';
      adminSubRole?: AdminSubRole;
    };
    if (decoded && decoded.uid) {
      const record = users.get(decoded.uid);
      if (record) {
        const restriction = isAccountRestricted(record);
        if (restriction) {
          const err = new Error(restriction);
          err.name = 'ACCOUNT_RESTRICTED';
          throw err;
        }
        return {
          uid: record.uid,
          email: record.email,
          displayName: record.displayName,
          role: record.role,
          adminSubRole: record.adminSubRole || (record.role === 'admin' ? 'Super Admin' : undefined),
          emailVerified: record.emailVerified,
          photoURL: record.photoURL,
        };
      }
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'ACCOUNT_RESTRICTED') {
      throw err;
    }
  }

  // 2. Verify Firebase ID token
  try {
    const fbDecoded = await adminAuth.verifyIdToken(token);
    const email = fbDecoded.email || '';
    const emailVerified = Boolean(fbDecoded.email_verified);
    const displayName =
      (fbDecoded.name as string | undefined) ||
      email.split('@')[0] ||
      'CineVerse Member';
    const record = ensureUserRecord(
      fbDecoded.uid,
      email,
      displayName,
      emailVerified,
      fbDecoded.picture
    );
    const restriction = isAccountRestricted(record);
    if (restriction) {
      const err = new Error(restriction);
      err.name = 'ACCOUNT_RESTRICTED';
      throw err;
    }
    return {
      uid: record.uid,
      email: record.email,
      displayName: record.displayName,
      role: record.role,
      adminSubRole: record.adminSubRole || (record.role === 'admin' ? 'Super Admin' : undefined),
      emailVerified: record.emailVerified,
      photoURL: record.photoURL,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'ACCOUNT_RESTRICTED') {
      throw err;
    }
    return null;
  }
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const user = await decodeBearerToken(token);
        if (user) req.user = user;
      } catch {
        // Ignore invalid optional token
      }
    }
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Missing token.' });
  }
  try {
    const user = await decodeBearerToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Session expired or invalid token. Please sign in again.' });
    }
    req.user = user;
    next();
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'ACCOUNT_RESTRICTED') {
      return res.status(403).json({ error: err.message });
    }
    return res.status(401).json({ error: 'Authentication failed.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Administrator privileges required.' });
  }
  next();
};

export function requireAdminRole(...allowedSubRoles: AdminSubRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Administrator privileges required.' });
    }
    const effectiveSubRole: AdminSubRole = req.user.adminSubRole || 'Super Admin';
    if (effectiveSubRole === 'Super Admin' || allowedSubRoles.includes(effectiveSubRole)) {
      return next();
    }
    return res.status(403).json({
      error: `Forbidden: "${effectiveSubRole}" role does not have permission for this action.`,
    });
  };
}
