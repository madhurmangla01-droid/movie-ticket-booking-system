import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GithubAuthProvider,
  GoogleAuthProvider,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Booking, ContentItem } from '../types/cineverse';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
export const githubAuthProvider = new GithubAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function syncFirebaseUserDocs(params: {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  city?: string;
  bio?: string;
  phone?: string;
  theme?: 'dark' | 'light' | 'system';
  emailReminders?: boolean;
  marketingEmails?: boolean;
}) {
  if (!auth.currentUser || auth.currentUser.uid !== params.uid || !auth.currentUser.emailVerified) {
    return;
  }
  const userPath = `users/${params.uid}`;
  const privatePath = `users/${params.uid}/private/info`;

  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: params.uid,
        displayName: (params.displayName || 'CineVerse Member').slice(0, 80),
        photoURL: (params.photoURL || '').slice(0, 500),
        city: (params.city || 'Mumbai').slice(0, 60),
        bio: (params.bio || '').slice(0, 300),
        role: 'user',
        theme: params.theme || 'dark',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: (params.displayName || snap.data().displayName || 'CineVerse Member').slice(0, 80),
        photoURL: (params.photoURL ?? snap.data().photoURL ?? '').slice(0, 500),
        city: (params.city ?? snap.data().city ?? 'Mumbai').slice(0, 60),
        bio: (params.bio ?? snap.data().bio ?? '').slice(0, 300),
        theme: params.theme || snap.data().theme || 'dark',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  try {
    const privRef = doc(db, 'users', params.uid, 'private', 'info');
    const privSnap = await getDoc(privRef);
    if (!privSnap.exists()) {
      await setDoc(privRef, {
        uid: params.uid,
        email: (params.email || '').slice(0, 160),
        phone: (params.phone || '').slice(0, 30),
        emailReminders: params.emailReminders ?? true,
        marketingEmails: params.marketingEmails ?? false,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privRef, {
        email: (params.email ?? privSnap.data().email ?? '').slice(0, 160),
        phone: (params.phone ?? privSnap.data().phone ?? '').slice(0, 30),
        emailReminders: params.emailReminders ?? privSnap.data().emailReminders ?? true,
        marketingEmails: params.marketingEmails ?? privSnap.data().marketingEmails ?? false,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function syncWatchlistToFirestore(uid: string, item: ContentItem, save: boolean) {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  const path = `users/${uid}/watchlist/${item.id}`;
  try {
    const ref = doc(db, 'users', uid, 'watchlist', item.id);
    if (save) {
      await setDoc(ref, {
        uid,
        contentId: item.id,
        title: item.title.slice(0, 140),
        type: item.type,
        addedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(error, save ? OperationType.CREATE : OperationType.DELETE, path);
  }
}

export async function syncReminderToFirestore(uid: string, item: ContentItem, setReminder: boolean) {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  const path = `users/${uid}/reminders/${item.id}`;
  try {
    const ref = doc(db, 'users', uid, 'reminders', item.id);
    if (setReminder) {
      await setDoc(ref, {
        uid,
        contentId: item.id,
        title: item.title.slice(0, 140),
        releaseDate: item.releaseDate.slice(0, 40),
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(error, setReminder ? OperationType.CREATE : OperationType.DELETE, path);
  }
}

export async function syncBookingToFirestore(uid: string, booking: Booking) {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  const path = `users/${uid}/bookings/${booking.id}`;
  try {
    const ref = doc(db, 'users', uid, 'bookings', booking.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        bookingId: booking.id,
        userId: uid,
        screeningId: booking.screeningId,
        contentId: booking.contentId,
        contentTitle: booking.contentTitle.slice(0, 140),
        venueName: booking.theatreName.slice(0, 120),
        city: booking.city.slice(0, 60),
        screenName: booking.screenName.slice(0, 60),
        showDate: booking.showDate.slice(0, 40),
        showTime: booking.showTime.slice(0, 30),
        seatLabels: booking.seats.join(', ').slice(0, 120),
        totalAmount: booking.totalAmount,
        paymentMethod: booking.paymentMethod.slice(0, 40),
        bookingStatus: booking.bookingStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        bookingStatus: booking.bookingStatus,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserWatchlistIds(uid: string): Promise<string[]> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return [];
  const path = `users/${uid}/watchlist`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'watchlist'));
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
