import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { useAuth } from '../context/AuthContext';
import {
  ApiError,
  apiRequest,
  getLocalAdminLockUntil,
  setLocalAdminLockUntil,
} from '../lib/api';
import { UserProfile } from '../types/cineverse';

function formatCountdown(seconds: number) {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function AdminLoginPage() {
  const { user, setLocalAuthSession } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [lockedUntil, setLockedUntil] = useState<number | null>(() => getLocalAdminLockUntil());
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const until = getLocalAdminLockUntil();
    return until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  });

  useEffect(() => {
    if (user?.role === 'admin') {
      navigate('/admin', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    let cancelled = false;
    async function checkLock() {
      try {
        const res = await apiRequest<{
          locked: boolean;
          lockedUntil: number | null;
          remainingSeconds: number;
          failedCount: number;
        }>('/api/admin/auth/lock-status');
        if (!cancelled) {
          if (res.locked && res.lockedUntil) {
            setLocalAdminLockUntil(res.lockedUntil);
            setLockedUntil(res.lockedUntil);
            setRemainingSeconds(res.remainingSeconds);
          } else {
            setLocalAdminLockUntil(null);
            setLockedUntil(null);
            setRemainingSeconds(0);
            if (res.failedCount > 0) {
              setAttemptsRemaining(Math.max(0, 4 - res.failedCount));
            }
          }
        }
      } catch {
        // ignore network hiccup
      }
    }
    void checkLock();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!lockedUntil) {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setRemainingSeconds(rem);
      if (rem === 0) {
        setLocalAdminLockUntil(null);
        setLockedUntil(null);
        setAttemptsRemaining(4);
        setError(null);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const isLocked = Boolean(lockedUntil && remainingSeconds > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>(
        '/api/admin/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
        }
      );
      setLocalAdminLockUntil(null);
      setLockedUntil(null);
      setAttemptsRemaining(null);
      setLocalAuthSession(res.token, res.user);
      navigate('/admin', { replace: true });
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.message);
        const locked = Boolean(err.data.locked);
        const until =
          typeof err.data.lockedUntil === 'number' ? err.data.lockedUntil : null;
        if (locked && until) {
          setLocalAdminLockUntil(until);
          setLockedUntil(until);
          setRemainingSeconds(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
          setAttemptsRemaining(0);
        } else if (typeof err.data.attemptsRemaining === 'number') {
          setAttemptsRemaining(err.data.attemptsRemaining);
        }
      } else {
        setError(err instanceof Error ? err.message : 'Admin authentication failed');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 backdrop-blur-xl p-7 sm:p-9 cinema-hero-glow space-y-6">
        <div className="flex items-center justify-between">
          <BackButton fallbackTo="/" />
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
            Admin Portal Sign In
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
            Verify your administrator Name, Email, and Password to access the CineVerse Operations Control Center.
          </p>
        </div>

        {isLocked ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 space-y-3 text-center"
          >
            <div className="w-11 h-11 rounded-full bg-rose-500/20 text-rose-500 flex items-center justify-center mx-auto">
              <Clock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display font-bold text-base text-rose-600 dark:text-rose-400">
                Admin Access Temporarily Locked
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                Too many unsuccessful login attempts were detected. Admin access has been hidden on this device for 7 minutes.
              </p>
            </div>
            <div className="font-mono text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
              {formatCountdown(remainingSeconds)}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-name"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Admin Name
              </label>
              <input
                id="admin-name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter administrator name"
                className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Admin Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs space-y-1"
              >
                <p className="font-medium">{error}</p>
                {attemptsRemaining !== null && attemptsRemaining > 0 && (
                  <p className="text-[11px] opacity-90">
                    {attemptsRemaining} {attemptsRemaining === 1 ? 'attempt' : 'attempts'} remaining before 7-minute portal lock.
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{submitting ? 'Verifying Credentials…' : 'Sign In to Admin Control Center'}</span>
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 text-[11px] text-slate-500 dark:text-zinc-500 text-center">
          All admin sign-in attempts are audited with IP & device telemetry. 4 failed attempts trigger an automatic 7-minute lockout.
        </div>
      </div>
    </div>
  );
}
