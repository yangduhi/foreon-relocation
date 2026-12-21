import {
  type ClockPort,
  type StoragePort,
  createBrowserStorage,
  systemClock,
} from '../ports';

const SESSION_TOKEN_KEY = 'foreon_remembered_session_v1';
const AUTO_LOGIN_DISABLED_KEY = 'foreon_auto_login_disabled_v1';
const EXP_SAFETY_MARGIN_MS = 30_000;

interface StoredSession {
  idToken: string;
  expMs: number;
  savedAt: number;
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

export interface AuthSessionStore {
  isAutoLoginEnabled(): boolean;
  saveRememberedSession(idToken: string): void;
  loadValidRememberedSession(): string | null;
  clearRememberedSession(disableAutoLogin?: boolean): void;
}

/**
 * 1회 수동 Google 로그인 후 세션을 localStorage에 저장하여 자동 로그인을 유지하고,
 * 설정 화면의 명시적 로그아웃 또는 403 비인가 응답 시에만 자동 로그인을 해제·파기하는 세션 저장소.
 */
export function createAuthSessionStore(deps?: {
  storage?: StoragePort;
  clock?: ClockPort;
}): AuthSessionStore {
  const storage = deps?.storage ?? createBrowserStorage('local');
  const clock = deps?.clock ?? systemClock;

  const isAutoLoginEnabled = (): boolean => storage.getItem(AUTO_LOGIN_DISABLED_KEY) !== '1';

  const saveRememberedSession = (idToken: string): void => {
    if (!idToken) return;
    const now = clock.nowMs();
    const expMs = decodeJwtExpMs(idToken) ?? now + 55 * 60 * 1000;
    const record: StoredSession = { idToken, expMs, savedAt: now };
    storage.removeItem(AUTO_LOGIN_DISABLED_KEY);
    storage.setItem(SESSION_TOKEN_KEY, JSON.stringify(record));
  };

  const loadValidRememberedSession = (): string | null => {
    if (!isAutoLoginEnabled()) return null;
    const raw = storage.getItem(SESSION_TOKEN_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredSession>;
      if (typeof parsed.idToken !== 'string' || !parsed.idToken) {
        storage.removeItem(SESSION_TOKEN_KEY);
        return null;
      }
      const expMs =
        typeof parsed.expMs === 'number' && Number.isFinite(parsed.expMs)
          ? parsed.expMs
          : decodeJwtExpMs(parsed.idToken);
      if (expMs !== null && clock.nowMs() >= expMs - EXP_SAFETY_MARGIN_MS) {
        storage.removeItem(SESSION_TOKEN_KEY);
        return null;
      }
      return parsed.idToken;
    } catch {
      storage.removeItem(SESSION_TOKEN_KEY);
      return null;
    }
  };

  const clearRememberedSession = (disableAutoLogin = false): void => {
    storage.removeItem(SESSION_TOKEN_KEY);
    if (disableAutoLogin) {
      storage.setItem(AUTO_LOGIN_DISABLED_KEY, '1');
    }
  };

  return {
    isAutoLoginEnabled,
    saveRememberedSession,
    loadValidRememberedSession,
    clearRememberedSession,
  };
}

export const defaultAuthSessionStore = createAuthSessionStore();

export const isAutoLoginEnabled = () => defaultAuthSessionStore.isAutoLoginEnabled();
export const saveRememberedSession = (idToken: string) =>
  defaultAuthSessionStore.saveRememberedSession(idToken);
export const loadValidRememberedSession = () =>
  defaultAuthSessionStore.loadValidRememberedSession();
export const clearRememberedSession = (disableAutoLogin = false) =>
  defaultAuthSessionStore.clearRememberedSession(disableAutoLogin);
