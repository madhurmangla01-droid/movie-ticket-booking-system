import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, LogOut, ShieldCheck, Trash2, UserCog } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { ContentCard } from '../components/ContentCard';
import { useAuth } from '../context/AuthContext';
import { ThemeMode, useTheme } from '../context/ThemeContext';
import { apiRequest } from '../lib/api';
import { ContentItem } from '../types/cineverse';

export function ProfilePage() {
  const { user, logout, updateProfile, setLocalAuthSession } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSetupMode = searchParams.get('setup') === '1';

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [photoURL, setPhotoURL] = useState(user?.photoURL || '');
  const [emailReminders, setEmailReminders] = useState(user?.emailReminders ?? true);
  const [marketingEmails, setMarketingEmails] = useState(user?.marketingEmails ?? false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [watchlistItems, setWatchlistItems] = useState<ContentItem[]>([]);

  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminClaimInfo, setAdminClaimInfo] = useState<{
    envConfigured: boolean;
    alreadyClaimed: boolean;
  } | null>(null);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName);
    setPhone(user.phone || '');
    setBio(user.bio || '');
    setPhotoURL(user.photoURL || '');
    setEmailReminders(user.emailReminders);
    setMarketingEmails(user.marketingEmails);

    apiRequest<{ items: ContentItem[] }>('/api/content')
      .then((res) => {
        setWatchlistItems(res.items.filter((c) => user.watchlist.includes(c.id)));
      })
      .catch(() => {});

    apiRequest<{ envConfigured: boolean; alreadyClaimed: boolean }>('/api/auth/admin-claim-status')
      .then(setAdminClaimInfo)
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="flex justify-center">
          <BackButton fallbackTo="/" />
        </div>
        <h1 className="font-display text-2xl font-bold">Member Profile</h1>
        <p className="text-sm text-stone-500 dark:text-zinc-400">
          Sign in to customize your profile, theme, email reminder preferences, and watchlist.
        </p>
        <Link
          to="/auth"
          className="inline-block px-6 py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm"
        >
          Sign In
        </Link>
      </div>
    );
  }

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPhotoURL(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await updateProfile({
        displayName,
        phone,
        bio,
        photoURL,
        theme,
        emailReminders,
        marketingEmails,
      });
      setStatusMsg('Profile and preferences saved.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/users/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setStatusMsg(res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not change password');
    }
  };

  const handleAdminClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ user: typeof user; token?: string }>('/api/auth/admin-claim', {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode }),
      });
      if (res.token && res.user) {
        setLocalAuthSession(res.token, res.user);
      }
      setStatusMsg('Administrator privileges granted.');
      setAdminPasscode('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Admin verification failed');
    }
  };

  const handleDeactivate = async () => {
    await apiRequest('/api/users/me', { method: 'DELETE' });
    await logout();
    navigate('/');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <BackButton fallbackTo="/" />
          {photoURL ? (
            <img
              src={photoURL}
              alt={user.displayName}
              className="w-16 h-16 rounded-2xl object-cover border border-stone-300 dark:border-zinc-700"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-amber-500 text-zinc-950 font-display font-bold text-2xl flex items-center justify-center">
              {user.displayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="font-display text-2xl font-bold">{user.displayName}</h1>
            <p className="text-xs text-stone-500 dark:text-zinc-400">
              {user.email} · Role: <span className="capitalize font-medium text-amber-500">{user.role}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {user.role === 'admin' && (
            <Link
              to="/admin"
              className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold"
            >
              Open Admin Console
            </Link>
          )}
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
            className="px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {/* Guided Profile Setup Checklist */}
      {(() => {
        const steps = [
          { label: 'Display Name', done: Boolean(displayName.trim()) },
          { label: 'Phone Number', done: Boolean(phone.trim()) },
          { label: 'Bio', done: Boolean(bio.trim()) },
          { label: 'Profile Photo', done: Boolean(photoURL) },
        ];
        const doneCount = steps.filter((s) => s.done).length;
        return (
          <section
            className={`rounded-2xl border p-5 space-y-3 ${
              isSetupMode
                ? 'border-amber-500/60 bg-amber-500/10'
                : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCog className="w-4 h-4 text-amber-500" />
                <h2 className="font-display text-base font-bold">Profile Setup</h2>
              </div>
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {doneCount} of {steps.length} completed
              </span>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {steps.map((st) => (
                <div
                  key={st.label}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${
                    st.done
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-stone-300 dark:border-zinc-700 text-stone-500 dark:text-zinc-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{st.label}</span>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-bold">Profile & Preferences</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Theme Preference</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeMode)}
                className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3.5 py-2 text-sm"
              >
                <option value="light">Editorial Ivory</option>
                <option value="dark">Cinema Obsidian</option>
                <option value="system">System Default</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Profile Photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="text-xs text-stone-500 pt-1.5"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Bio</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Favorite South Indian directors, IMAX enthusiast…"
              className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 p-3 text-sm"
            />
          </div>

          <div className="space-y-2 pt-2">
            <label className="flex items-center gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={emailReminders}
                onChange={(e) => setEmailReminders(e.target.checked)}
                className="rounded text-amber-500"
              />
              <span>Send automated 2-hour & 1-hour showtime email reminders</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={marketingEmails}
                onChange={(e) => setMarketingEmails(e.target.checked)}
                className="rounded text-amber-500"
              />
              <span>Receive new release & promo code alerts</span>
            </label>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400"
          >
            Save Changes
          </button>
        </form>

        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleChangePassword}
            className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 space-y-3"
          >
            <h2 className="font-display text-lg font-bold">Account Security</h2>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password (if set)"
              className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3.5 py-2 text-sm"
            />
            <input
              type="password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (8+ chars)"
              className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
            >
              Update Password
            </button>
          </form>

          {user.role !== 'admin' && adminClaimInfo && (
            <form
              onSubmit={handleAdminClaim}
              className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-500" />
                <h2 className="font-display text-base font-bold">
                  {adminClaimInfo.envConfigured || adminClaimInfo.alreadyClaimed
                    ? 'Verify Admin Passcode'
                    : 'First-Run Admin Setup'}
                </h2>
              </div>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                {adminClaimInfo.envConfigured || adminClaimInfo.alreadyClaimed
                  ? 'Enter the administrator passcode to unlock Admin Console privileges.'
                  : 'Claim administrator access by choosing an initial 6+ character passcode.'}
              </p>
              <input
                type="password"
                minLength={6}
                required
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                placeholder="Enter passcode"
                className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl border border-amber-500 text-amber-600 dark:text-amber-400 text-xs font-semibold hover:bg-amber-500/10"
              >
                {adminClaimInfo.envConfigured || adminClaimInfo.alreadyClaimed
                  ? 'Unlock Admin Access'
                  : 'Claim Admin Access'}
              </button>
            </form>
          )}

          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-rose-500">Deactivate Account</h2>
            <p className="text-xs text-stone-500 dark:text-zinc-400">
              Permanently remove your local profile and sign out from this session.
            </p>
            <button
              type="button"
              onClick={handleDeactivate}
              className="px-4 py-2 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Deactivate Account</span>
            </button>
          </div>
        </div>
      </div>

      {/* Saved Watchlist */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold">Your Watchlist ({watchlistItems.length})</h2>
        {watchlistItems.length === 0 ? (
          <p className="text-sm text-stone-500 dark:text-zinc-400">Bookmark movies or cartoons to save them here.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-6">
            {watchlistItems.map((item) => (
              <ContentCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
