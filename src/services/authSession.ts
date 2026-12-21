const SESSION_TOKEN_KEY = 'foreon_remembered_session_v1';
const AUTO_LOGIN_DISABLED_KEY = 'foreon_auto_login_disabled_v1';
const EXP_SAFETY_MARGIN_MS = 30_000;

interface StoredSession {
  idToken: string;
  expMs: number;
  savedAt: number;
}

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function decodeJwtExpMs(idToken: string): number | null {
  try {
    const parts = idToken.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as { exp?: unknown };
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null;
  } catch {
    return null;
  }
}

export function isAutoLoginEnabled(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    return storage.getItem(AUTO_LOGIN_DISABLED_KEY) !== '1';
  } catch {
    return false;
  }
}

export function saveRememberedSession(idToken: string): void {
  const storage = getStorage();
  if (!storage || !idToken) return;
  const expMs = decodeJwtExpMs(idToken) ?? Date.now() + 55 * 60 * 1000;
  const record: StoredSession = {
    idToken,
    expMs,
    savedAt: Date.now(),
  };
  try {
    storage.removeItem(AUTO_LOGIN_DISABLED_KEY);
    storage.setItem(SESSION_TOKEN_KEY, JSON.stringify(record));
  } catch {
    // ignore quota / private mode failures
  }
}

export function loadValidRememberedSession(): string | null {
  if (!isAutoLoginEnabled()) return null;
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.idToken !== 'string' || !parsed.idToken) return null;
    const expMs =
      typeof parsed.expMs === 'number' && Number.isFinite(parsed.expMs)
        ? parsed.expMs
        : decodeJwtExpMs(parsed.idToken);
    if (expMs !== null && Date.now() >= expMs - EXP_SAFETY_MARGIN_MS) {
      storage.removeItem(SESSION_TOKEN_KEY);
      return null;
    }
    return parsed.idToken;
  } catch {
    try {
      storage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

export function clearRememberedSession(disableAutoLogin = false): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(SESSION_TOKEN_KEY);
    if (disableAutoLogin) {
      storage.setItem(AUTO_LOGIN_DISABLED_KEY, '1');
    }
  } catch {
    // ignore
  }
}
