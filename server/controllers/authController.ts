import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ADMIN_EMAIL, JWT_SECRET } from '../config/env.ts';
import { AuthRequest, ensureUserRecord } from '../middleware/auth.ts';
import { passwordResetTokens, storeState, users } from '../models/store.ts';
import {
  clearAdminFailureBucket,
  clearCredentialsFailureBucket,
  clearUserFailureBucket,
  getAdminLockStatus,
  getCredentialsLockStatus,
  recordLoginAttempt,
  registerAdminLoginFailure,
  registerCredentialsLoginFailure,
  registerUserLoginFailure,
} from '../services/securityService.ts';
import { UserRecord } from '../types/index.ts';

function extractActorFromRequest(req: Request): {
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
} {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return {};
  try {
    const decoded = jwt.verify(authHeader.slice(7).trim(), JWT_SECRET) as {
      uid?: string;
      email?: string;
    };
    if (decoded?.uid) {
      const u = users.get(decoded.uid);
      return {
        actorUserId: decoded.uid,
        actorEmail: u?.email || decoded.email,
        actorName: u?.displayName,
      };
    }
  } catch {
    // ignore invalid/expired bearer token
  }
  return {};
}

function sanitizeUser(u: UserRecord) {
  const { passwordHash: _ph, credentialPassword: _cp, ...safe } = u;
  return safe;
}

function signToken(u: UserRecord): string {
  return jwt.sign(
    {
      uid: u.uid,
      email: u.email,
      role: u.role,
      adminSubRole: u.adminSubRole || (u.role === 'admin' ? 'Super Admin' : undefined),
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function findUserByEmail(email: string): UserRecord | undefined {
  const normalized = email.trim().toLowerCase();
  for (const u of users.values()) {
    if (u.email.toLowerCase() === normalized) return u;
  }
  return undefined;
}

export async function register(req: Request, res: Response) {
  const { name, email, password, confirmPassword, city } = req.body || {};
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Please provide your full name (minimum 2 characters).' });
  }
  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (findUserByEmail(normalizedEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();

  const user: UserRecord = {
    uid,
    email: normalizedEmail,
    displayName: name.trim().slice(0, 80),
    passwordHash,
    credentialPassword: password,
    role: 'user',
    city: typeof city === 'string' && city.trim() ? city.trim() : 'Bengaluru',
    phone: '',
    bio: '',
    theme: 'dark',
    emailReminders: true,
    marketingEmails: false,
    suspended: false,
    blocked: false,
    emailVerified: true,
    watchlist: [],
    reminders: [],
    recentlyViewed: [],
    recentSearches: [],
    createdAt: now,
    updatedAt: now,
  };

  users.set(uid, user);
  recordLoginAttempt({
    req,
    portal: 'user',
    attemptedName: user.displayName,
    attemptedEmail: user.email,
    userId: user.uid,
    status: 'success',
    reason: 'New account registration',
  });
  const token = signToken(user);
  res.status(201).json({ token, user: sanitizeUser(user) });
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body || {};
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const normalizedEmail = email.trim().toLowerCase();
  const matched = findUserByEmail(normalizedEmail);

  if (!matched || !matched.passwordHash) {
    registerUserLoginFailure({
      req,
      attemptedEmail: normalizedEmail,
      reason: 'Unknown email or OAuth-only account',
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (matched.blocked) {
    recordLoginAttempt({
      req,
      portal: 'user',
      attemptedName: matched.displayName,
      attemptedEmail: normalizedEmail,
      userId: matched.uid,
      status: 'blocked',
      reason: matched.blockReason || 'Account permanently blocked',
      suspicious: true,
    });
    return res.status(403).json({
      error: matched.blockReason
        ? `Account permanently blocked: ${matched.blockReason}`
        : 'This account has been permanently blocked by CineVerse Security.',
    });
  }

  if (matched.suspended) {
    if (matched.suspendedUntil && new Date(matched.suspendedUntil).getTime() <= Date.now()) {
      matched.suspended = false;
      matched.suspendedUntil = undefined;
    } else {
      recordLoginAttempt({
        req,
        portal: 'user',
        attemptedName: matched.displayName,
        attemptedEmail: normalizedEmail,
        userId: matched.uid,
        status: 'blocked',
        reason: matched.blockReason || 'Account suspended',
        suspicious: true,
      });
      return res.status(403).json({
        error: matched.blockReason
          ? `Account temporarily suspended: ${matched.blockReason}`
          : 'Account suspended. Contact CineVerse support.',
      });
    }
  }

  const valid = await bcrypt.compare(password, matched.passwordHash);
  if (!valid) {
    registerUserLoginFailure({
      req,
      attemptedEmail: normalizedEmail,
      userId: matched.uid,
      reason: 'Incorrect password',
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  clearUserFailureBucket(req, normalizedEmail);
  recordLoginAttempt({
    req,
    portal: 'user',
    attemptedName: matched.displayName,
    attemptedEmail: matched.email,
    userId: matched.uid,
    status: 'success',
  });

  const token = signToken(matched);
  res.json({ token, user: sanitizeUser(matched) });
}

export function getAdminAuthLockStatus(req: Request, res: Response) {
  const status = getAdminLockStatus(req);
  res.json(status);
}

const CREDENTIALS_VAULT_NAME = 'Madhur';
const CREDENTIALS_VAULT_EMAIL = 'madhurmangla08@gmail.com';
const CREDENTIALS_VAULT_PASSWORD = process.env.CREDENTIALS_VAULT_PASSWORD || 'Madhur@1234';

export function getCredentialsAuthLockStatus(req: Request, res: Response) {
  const status = getCredentialsLockStatus(req);
  res.json(status);
}

export function credentialsVaultLogin(req: AuthRequest, res: Response) {
  const lockStatus = getCredentialsLockStatus(req);
  const { name, email, password, targetUid } = req.body || {};
  const attemptedName = typeof name === 'string' ? name.trim() : '';
  const attemptedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const actor = {
    actorUserId: req.user?.uid,
    actorEmail: req.user?.email,
    actorName: req.user?.displayName,
  };

  if (lockStatus.locked) {
    recordLoginAttempt({
      req,
      portal: 'credentials',
      attemptedName,
      attemptedEmail,
      ...actor,
      status: 'locked',
      reason: 'Attempted credentials vault login during active 7-minute lockout',
      suspicious: true,
    });
    return res.status(423).json({
      error: 'Too many failed attempts. The option to view user email and password is hidden for 7 minutes.',
      locked: true,
      lockedUntil: lockStatus.lockedUntil,
      remainingSeconds: lockStatus.remainingSeconds,
      attemptsRemaining: 0,
    });
  }

  if (!attemptedName || !attemptedEmail || !password || typeof password !== 'string') {
    return res.status(400).json({
      error: 'Name, Email, and Password are required to unlock user login details.',
    });
  }

  const valid =
    attemptedName.toLowerCase() === CREDENTIALS_VAULT_NAME.toLowerCase() &&
    attemptedEmail === CREDENTIALS_VAULT_EMAIL.toLowerCase() &&
    password === CREDENTIALS_VAULT_PASSWORD;

  if (!valid) {
    const fail = registerCredentialsLoginFailure({
      req,
      attemptedName,
      attemptedEmail,
      ...actor,
      reason: 'Invalid credentials vault Name, Email, or Password',
    });
    return res.status(fail.locked ? 423 : 401).json({
      error: fail.locked
        ? 'More than 3 failed attempts detected. The option to view user email and password has been hidden for 7 minutes.'
        : `Invalid credentials. ${fail.attemptsRemaining} ${
            fail.attemptsRemaining === 1 ? 'attempt' : 'attempts'
          } remaining before 7-minute lock.`,
      ...fail,
    });
  }

  clearCredentialsFailureBucket(req);
  recordLoginAttempt({
    req,
    portal: 'credentials',
    attemptedName: CREDENTIALS_VAULT_NAME,
    attemptedEmail: CREDENTIALS_VAULT_EMAIL,
    ...actor,
    status: 'success',
    reason: 'Unlocked user login credentials view',
  });

  const credentialsToken = jwt.sign(
    {
      purpose: 'view_user_credentials',
      targetUid: typeof targetUid === 'string' && targetUid.trim() ? targetUid.trim() : undefined,
      jti: crypto.randomBytes(8).toString('hex'),
      uid: req.user?.uid || 'adm_madhur',
    },
    JWT_SECRET,
    { expiresIn: '5m' }
  );

  return res.json({ credentialsToken });
}

export async function adminLogin(req: Request, res: Response) {
  const lockStatus = getAdminLockStatus(req);
  const actor = extractActorFromRequest(req);
  const { name, email, password } = req.body || {};
  const attemptedName = typeof name === 'string' ? name.trim() : '';
  const attemptedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (lockStatus.locked) {
    recordLoginAttempt({
      req,
      portal: 'admin',
      attemptedName,
      attemptedEmail,
      ...actor,
      status: 'locked',
      reason: 'Attempted admin login during active 7-minute security lockout',
      suspicious: true,
    });
    return res.status(423).json({
      error: 'Too many consecutive failed admin attempts. Access is locked for 7 minutes.',
      locked: true,
      lockedUntil: lockStatus.lockedUntil,
      remainingSeconds: lockStatus.remainingSeconds,
      attemptsRemaining: 0,
    });
  }

  if (!attemptedName || !attemptedEmail || !password || typeof password !== 'string') {
    return res.status(400).json({
      error: 'Name, Email, and Password are all required to access the Admin Portal.',
    });
  }

  const matched = findUserByEmail(attemptedEmail);
  if (!matched || matched.role !== 'admin' || !matched.passwordHash) {
    const fail = registerAdminLoginFailure({
      req,
      attemptedName,
      attemptedEmail,
      userId: matched?.uid,
      ...actor,
      reason: !matched
        ? 'Admin account not found'
        : matched.role !== 'admin'
        ? 'Non-admin user attempted admin login'
        : 'Missing local password',
    });
    return res.status(fail.locked ? 423 : 401).json({
      error: fail.locked
        ? '4 consecutive failed attempts detected. Admin access has been hidden on this device for 7 minutes.'
        : 'Invalid administrator Name, Email, or Password.',
      ...fail,
    });
  }

  if (matched.blocked || matched.suspended) {
    recordLoginAttempt({
      req,
      portal: 'admin',
      attemptedName,
      attemptedEmail,
      userId: matched.uid,
      ...actor,
      status: 'blocked',
      reason: 'Blocked or suspended admin attempted access',
      suspicious: true,
    });
    return res.status(403).json({
      error: 'This administrator account is currently suspended or blocked.',
    });
  }

  const nameMatches = matched.displayName.trim().toLowerCase() === attemptedName.toLowerCase();
  const passwordMatches = await bcrypt.compare(password, matched.passwordHash);

  if (!nameMatches || !passwordMatches) {
    const fail = registerAdminLoginFailure({
      req,
      attemptedName,
      attemptedEmail,
      userId: matched.uid,
      ...actor,
      reason: !nameMatches ? 'Admin Name mismatch' : 'Invalid admin password',
    });
    return res.status(fail.locked ? 423 : 401).json({
      error: fail.locked
        ? '4 consecutive failed attempts detected. Admin access has been hidden on this device for 7 minutes.'
        : `Invalid administrator credentials. ${fail.attemptsRemaining} ${
            fail.attemptsRemaining === 1 ? 'attempt' : 'attempts'
          } remaining before 7-minute lockout.`,
      ...fail,
    });
  }

  clearAdminFailureBucket(req);
  recordLoginAttempt({
    req,
    portal: 'admin',
    attemptedName: matched.displayName,
    attemptedEmail: matched.email,
    userId: matched.uid,
    status: 'success',
  });

  const token = signToken(matched);
  return res.json({ token, user: sanitizeUser(matched) });
}

export async function oauthSync(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const record = ensureUserRecord(
    req.user.uid,
    req.user.email,
    req.user.displayName,
    req.user.emailVerified,
    req.user.photoURL
  );
  if (record.blocked) {
    return res.status(403).json({
      error: record.blockReason || 'This account has been permanently blocked.',
    });
  }
  if (record.suspended) {
    return res.status(403).json({ error: 'This account has been suspended.' });
  }
  recordLoginAttempt({
    req,
    portal: 'user',
    attemptedName: record.displayName,
    attemptedEmail: record.email,
    userId: record.uid,
    status: 'success',
    reason: 'OAuth sign-in',
  });
  res.json({ user: sanitizeUser(record) });
}

export function forgotPassword(req: Request, res: Response) {
  const { email } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'Please enter your registered email address.' });
  }
  const normalized = email.trim().toLowerCase();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  passwordResetTokens.set(normalized, {
    email: normalized,
    code,
    expiresAt: Date.now() + 15 * 60 * 1000,
  });
  res.json({
    message: 'Verification code dispatched. Enter the 6-digit code to reset your password.',
    previewCode: code,
  });
}

export async function resetPassword(req: Request, res: Response) {
  const { email, code, newPassword } = req.body || {};
  if (!email || !code || !newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'Valid email, 6-digit code, and 8+ character password are required.' });
  }
  const normalized = String(email).trim().toLowerCase();
  const token = passwordResetTokens.get(normalized);
  if (!token || token.code !== String(code).trim() || token.expiresAt < Date.now()) {
    return res.status(400).json({ error: 'Invalid or expired reset code.' });
  }
  for (const u of users.values()) {
    if (u.email.toLowerCase() === normalized) {
      u.passwordHash = await bcrypt.hash(newPassword, 10);
      u.credentialPassword = newPassword;
      u.forcePasswordReset = false;
      u.updatedAt = new Date().toISOString();
      passwordResetTokens.delete(normalized);
      return res.json({ message: 'Password updated successfully. You can now sign in.' });
    }
  }
  return res.status(404).json({ error: 'No local password account found for this email.' });
}

export function getMe(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const record = ensureUserRecord(
    req.user.uid,
    req.user.email,
    req.user.displayName,
    req.user.emailVerified,
    req.user.photoURL
  );
  res.json({ user: sanitizeUser(record) });
}

export function updateProfile(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const record = users.get(req.user.uid);
  if (!record) return res.status(404).json({ error: 'User profile not found' });

  const {
    displayName,
    phone,
    city,
    bio,
    photoURL,
    theme,
    emailReminders,
    marketingEmails,
  } = req.body || {};

  if (typeof displayName === 'string' && displayName.trim().length >= 2) {
    record.displayName = displayName.trim().slice(0, 80);
  }
  if (typeof phone === 'string') record.phone = phone.trim().slice(0, 30);
  if (typeof city === 'string' && city.trim()) record.city = city.trim().slice(0, 60);
  if (typeof bio === 'string') record.bio = bio.trim().slice(0, 300);
  if (typeof photoURL === 'string') {
    if (photoURL === '' || photoURL.startsWith('https://') || photoURL.startsWith('data:image/')) {
      record.photoURL = photoURL.slice(0, 200000);
    }
  }
  if (theme === 'dark' || theme === 'light' || theme === 'system') {
    record.theme = theme;
  }
  if (typeof emailReminders === 'boolean') record.emailReminders = emailReminders;
  if (typeof marketingEmails === 'boolean') record.marketingEmails = marketingEmails;
  record.updatedAt = new Date().toISOString();

  res.json({ user: sanitizeUser(record) });
}

export async function changePassword(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const record = users.get(req.user.uid);
  if (!record) return res.status(404).json({ error: 'User not found' });

  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  if (record.passwordHash) {
    const ok = await bcrypt.compare(String(currentPassword || ''), record.passwordHash);
    if (!ok) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
  }
  record.passwordHash = await bcrypt.hash(newPassword, 10);
  record.credentialPassword = newPassword;
  record.forcePasswordReset = false;
  record.updatedAt = new Date().toISOString();
  res.json({ message: 'Password updated successfully.' });
}

export function deleteAccount(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  users.delete(req.user.uid);
  res.json({ message: 'Account deactivated and removed from active sessions.' });
}

export function getAdminClaimStatus(req: AuthRequest, res: Response) {
  const envConfigured = Boolean(
    process.env.ADMIN_BOOTSTRAP_PASSCODE &&
      process.env.ADMIN_BOOTSTRAP_PASSCODE.trim().length > 0
  );
  const alreadyClaimed = Boolean(storeState.adminBootstrapHash);
  const isAlreadyAdmin =
    req.user?.role === 'admin' ||
    (req.user?.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
      req.user?.emailVerified);
  res.json({
    envConfigured,
    alreadyClaimed,
    isAlreadyAdmin,
  });
}

export async function claimOrVerifyAdmin(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Sign in first before requesting admin access.' });
  const record = users.get(req.user.uid);
  if (!record) return res.status(404).json({ error: 'User profile not found.' });

  if (record.role === 'admin') {
    const token = signToken(record);
    return res.json({ user: sanitizeUser(record), token });
  }

  const { passcode } = req.body || {};
  if (!passcode || typeof passcode !== 'string' || passcode.length < 6) {
    return res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
  }

  const envPass = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
  if (envPass) {
    if (passcode !== envPass) {
      return res.status(403).json({ error: 'Invalid admin passcode.' });
    }
    record.role = 'admin';
    record.adminSubRole = 'Super Admin';
    record.updatedAt = new Date().toISOString();
    return res.json({ user: sanitizeUser(record), token: signToken(record) });
  }

  if (!storeState.adminBootstrapHash) {
    storeState.adminBootstrapHash = await bcrypt.hash(passcode, 10);
    record.role = 'admin';
    record.adminSubRole = 'Super Admin';
    record.updatedAt = new Date().toISOString();
    return res.json({ user: sanitizeUser(record), token: signToken(record) });
  }

  const ok = await bcrypt.compare(passcode, storeState.adminBootstrapHash);
  if (!ok) {
    return res.status(403).json({ error: 'Invalid admin passcode.' });
  }
  record.role = 'admin';
  record.adminSubRole = 'Super Admin';
  record.updatedAt = new Date().toISOString();
  return res.json({ user: sanitizeUser(record), token: signToken(record) });
}
