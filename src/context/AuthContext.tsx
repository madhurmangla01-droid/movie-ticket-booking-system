import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { apiRequest, setApiAuthToken } from '../lib/api';
import {
  auth,
  githubAuthProvider,
  googleAuthProvider,
  syncFirebaseUserDocs,
  syncReminderToFirestore,
  syncWatchlistToFirestore,
} from '../lib/firebase';
import { ContentItem, UserProfile } from '../types/cineverse';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: UserProfile | null;
  authReady: boolean;
  isFirebaseSession: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithGithub: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (params: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  toggleWatchlist: (item: ContentItem) => Promise<boolean>;
  toggleReminder: (item: ContentItem) => Promise<boolean>;
  setLocalAuthSession: (token: string, user: UserProfile) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isFirebaseSession, setIsFirebaseSession] = useState(false);
  const { setTheme } = useTheme();

  const applyUser = useCallback(
    (u: UserProfile | null) => {
      setUser(u);
      try {
        const storedTheme = localStorage.getItem('cineverse_theme');
        if (!storedTheme && u?.theme) {
          setTheme(u.theme);
        }
      } catch {
        if (u?.theme) setTheme(u.theme);
      }
    },
    [setTheme]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          setApiAuthToken(idToken);
          setIsFirebaseSession(true);

          const res = await apiRequest<{ user: UserProfile }>('/api/auth/oauth-sync', {
            method: 'POST',
          });
          applyUser(res.user);

          if (fbUser.emailVerified) {
            void syncFirebaseUserDocs({
              uid: fbUser.uid,
              displayName: res.user.displayName || fbUser.displayName || 'CineVerse Member',
              email: fbUser.email || res.user.email,
              photoURL: fbUser.photoURL || res.user.photoURL,
              city: res.user.city,
              bio: res.user.bio,
              phone: res.user.phone,
              theme: res.user.theme,
              emailReminders: res.user.emailReminders,
              marketingEmails: res.user.marketingEmails,
            }).catch(() => {});
          }
        } catch {
          setApiAuthToken(null);
          applyUser(null);
        }
      } else {
        setIsFirebaseSession(false);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [applyUser]);

  const setLocalAuthSession = useCallback(
    (token: string, u: UserProfile) => {
      setApiAuthToken(token);
      setIsFirebaseSession(false);
      applyUser(u);
    },
    [applyUser]
  );

  const loginWithGoogle = async () => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await cred.user.getIdToken();
    setApiAuthToken(idToken);
    setIsFirebaseSession(true);
    const res = await apiRequest<{ user: UserProfile }>('/api/auth/oauth-sync', {
      method: 'POST',
    });
    applyUser(res.user);
    if (cred.user.emailVerified) {
      await syncFirebaseUserDocs({
        uid: cred.user.uid,
        displayName: res.user.displayName,
        email: res.user.email,
        photoURL: cred.user.photoURL || undefined,
        city: res.user.city,
        theme: res.user.theme,
      }).catch(() => {});
    }
  };

  const loginWithGithub = async () => {
    try {
      const cred = await signInWithPopup(auth, githubAuthProvider);
      const idToken = await cred.user.getIdToken();
      setApiAuthToken(idToken);
      setIsFirebaseSession(true);
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/oauth-sync', {
        method: 'POST',
      });
      applyUser(res.user);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed') || msg.includes('configuration-not-found')) {
        throw new Error(
          'GitHub sign-in requires enabling the GitHub provider in Firebase Console Authentication settings. Please use Google Sign-In or Email & Password.'
        );
      }
      throw err;
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setLocalAuthSession(res.token, res.user);
  };

  const registerWithEmail = async (params: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
  }) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    setLocalAuthSession(res.token, res.user);
  };

  const logout = async () => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    setApiAuthToken(null);
    setIsFirebaseSession(false);
    setUser(null);
  };

  const refreshProfile = async () => {
    const res = await apiRequest<{ user: UserProfile }>('/api/users/me');
    applyUser(res.user);
  };

  const updateProfile = async (patch: Partial<UserProfile>) => {
    const res = await apiRequest<{ user: UserProfile }>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    applyUser(res.user);
    if (isFirebaseSession && auth.currentUser?.emailVerified) {
      void syncFirebaseUserDocs({
        uid: auth.currentUser.uid,
        displayName: res.user.displayName,
        email: res.user.email,
        photoURL: res.user.photoURL,
        city: res.user.city,
        bio: res.user.bio,
        phone: res.user.phone,
        theme: res.user.theme,
        emailReminders: res.user.emailReminders,
        marketingEmails: res.user.marketingEmails,
      }).catch(() => {});
    }
  };

  const toggleWatchlist = async (item: ContentItem) => {
    const res = await apiRequest<{ watchlist: string[]; saved: boolean }>(
      `/api/users/watchlist/${item.id}`,
      { method: 'POST' }
    );
    setUser((prev) => (prev ? { ...prev, watchlist: res.watchlist } : prev));
    if (isFirebaseSession && auth.currentUser?.emailVerified) {
      void syncWatchlistToFirestore(auth.currentUser.uid, item, res.saved).catch(() => {});
    }
    return res.saved;
  };

  const toggleReminder = async (item: ContentItem) => {
    const res = await apiRequest<{ reminders: string[]; reminded: boolean }>(
      `/api/users/reminders/${item.id}`,
      { method: 'POST' }
    );
    setUser((prev) => (prev ? { ...prev, reminders: res.reminders } : prev));
    if (isFirebaseSession && auth.currentUser?.emailVerified) {
      void syncReminderToFirestore(auth.currentUser.uid, item, res.reminded).catch(() => {});
    }
    return res.reminded;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isFirebaseSession,
        loginWithGoogle,
        loginWithGithub,
        loginWithEmail,
        registerWithEmail,
        logout,
        refreshProfile,
        updateProfile,
        toggleWatchlist,
        toggleReminder,
        setLocalAuthSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
