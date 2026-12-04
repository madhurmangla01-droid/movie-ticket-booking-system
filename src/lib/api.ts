// In-memory auth token storage (never stored in localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setApiAuthToken(token: string | null) {
  memoryAuthToken = token;
}

export function getApiAuthToken(): string | null {
  return memoryAuthToken;
}

const DEVICE_ID_STORAGE_KEY = 'cineverse_device_id';

export function getDeviceId(): string {
  try {
    let existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `dev_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return 'browser-session';
  }
}

export const ADMIN_LOCK_STORAGE_KEY = 'cineverse_admin_lock_until';
export const ADMIN_LOCK_EVENT = 'cineverse:admin-lock-changed';

export const CREDENTIALS_LOCK_STORAGE_KEY = 'cineverse_credentials_lock_until';
export const CREDENTIALS_LOCK_EVENT = 'cineverse:credentials-lock-changed';
export const API_LOADING_EVENT = 'cineverse:api-loading-changed';

let activeRequestCount = 0;

export function getActiveRequestsCount(): number {
  return activeRequestCount;
}

function notifyRequestChange(delta: 1 | -1) {
  activeRequestCount = Math.max(0, activeRequestCount + delta);
  try {
    window.dispatchEvent(
      new CustomEvent(API_LOADING_EVENT, { detail: { count: activeRequestCount } })
    );
  } catch {
    // ignore in non-browser contexts
  }
}
const CREDENTIALS_TOKEN_SESSION_KEY = 'cineverse_credentials_vault_token';

export function setCredentialsVaultToken(token: string | null) {
  try {
    if (token) {
      sessionStorage.setItem(CREDENTIALS_TOKEN_SESSION_KEY, token);
    } else {
      sessionStorage.removeItem(CREDENTIALS_TOKEN_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

export function getCredentialsVaultToken(): string | null {
  try {
    return sessionStorage.getItem(CREDENTIALS_TOKEN_SESSION_KEY);
  } catch {
    return null;
  }
}

export function setLocalCredentialsLockUntil(lockedUntil: number | null) {
  try {
    if (lockedUntil && lockedUntil > Date.now()) {
      localStorage.setItem(CREDENTIALS_LOCK_STORAGE_KEY, String(lockedUntil));
    } else {
      localStorage.removeItem(CREDENTIALS_LOCK_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CREDENTIALS_LOCK_EVENT, { detail: { lockedUntil } }));
  }
}

export function getLocalCredentialsLockUntil(): number | null {
  try {
    const raw = localStorage.getItem(CREDENTIALS_LOCK_STORAGE_KEY);
    if (!raw) return null;
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= Date.now()) {
      localStorage.removeItem(CREDENTIALS_LOCK_STORAGE_KEY);
      return null;
    }
    return num;
  } catch {
    return null;
  }
}

export function setLocalAdminLockUntil(lockedUntil: number | null) {
  try {
    if (lockedUntil && lockedUntil > Date.now()) {
      localStorage.setItem(ADMIN_LOCK_STORAGE_KEY, String(lockedUntil));
    } else {
      localStorage.removeItem(ADMIN_LOCK_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_LOCK_EVENT, { detail: { lockedUntil } }));
  }
}

export function getLocalAdminLockUntil(): number | null {
  try {
    const raw = localStorage.getItem(ADMIN_LOCK_STORAGE_KEY);
    if (!raw) return null;
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= Date.now()) {
      localStorage.removeItem(ADMIN_LOCK_STORAGE_KEY);
      return null;
    }
    return num;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  notifyRequestChange(1);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Device-Id': getDeviceId(),
      ...(options.headers as Record<string, string> | undefined),
    };

    if (memoryAuthToken) {
      headers['Authorization'] = `Bearer ${memoryAuthToken}`;
    }

    const res = await fetch(path, {
      ...options,
      headers,
    });

    const contentType = res.headers.get('content-type') || '';
    if (
      contentType.includes('text/csv') ||
      contentType.includes('application/vnd.ms-excel')
    ) {
      if (!res.ok) throw new ApiError('Failed to export file', res.status, {});
      return (await res.text()) as unknown as T;
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new ApiError(
        typeof data.error === 'string'
          ? data.error
          : `Request failed with status ${res.status}`,
        res.status,
        data
      );
    }
    return data as T;
  } finally {
    notifyRequestChange(-1);
  }
}
