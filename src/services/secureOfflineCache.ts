import { validateBootstrapResponse } from '../domain/schema';
import {
  type ClockPort,
  type CryptoPort,
  type StoragePort,
  createBrowserStorage,
  getDefaultCryptoPort,
  systemClock,
} from '../ports';
import type { BootstrapResponse } from '../types/domain';
import { nowKstIso } from '../utils/format';

export const OFFLINE_CACHE_KEY = 'house_move_enc_cache_v5';
const PIN_FAIL_COUNT_KEY = 'house_move_enc_pin_fails_v5';
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const MAX_PIN_ATTEMPTS = 3;

export interface EncryptedCacheEnvelope {
  v: 5;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  savedAtKst: string;
}

export type UnlockCacheResult =
  | { ok: true; data: BootstrapResponse; savedAtKst: string }
  | { ok: false; wiped: boolean; remainingAttempts: number; message: string };

function bytesToB64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    view[i] = binary.charCodeAt(i);
  }
  return view;
}

export function isValidLocalPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export interface OfflineCacheStore {
  hasEncryptedOfflineCache(): boolean;
  getOfflineCacheSavedAt(): string | null;
  isOfflineCacheKeyLoaded(): boolean;
  getFailedPinAttempts(): number;
  enableOfflineCacheWithPin(pin: string, payload: BootstrapResponse): Promise<EncryptedCacheEnvelope>;
  refreshOfflineCacheSnapshot(payload: BootstrapResponse): Promise<boolean>;
  unlockOfflineCacheWithPin(pin: string): Promise<UnlockCacheResult>;
  clearInMemoryCacheKey(): void;
  wipeAllOfflineCache(): void;
}

/**
 * 모듈 전역 가변 상태 없이 인스턴스 내부에 비추출 CryptoKey를 캡슐화하는
 * 오프라인 PIN 암호화 캐시 저장소 (PBKDF2-HMAC-SHA256 + AES-GCM-256).
 */
export function createOfflineCacheStore(deps?: {
  storage?: StoragePort;
  sessionStorage?: StoragePort;
  crypto?: CryptoPort;
  clock?: ClockPort;
  origin?: string;
  pbkdf2Iterations?: number;
}): OfflineCacheStore {
  const storage = deps?.storage ?? createBrowserStorage('local');
  const sessionStorage = deps?.sessionStorage ?? createBrowserStorage('session');
  const clock = deps?.clock ?? systemClock;
  const iterations = deps?.pbkdf2Iterations ?? PBKDF2_ITERATIONS;

  // Instance-scoped non-extractable key state (zero module-global mutable state)
  let activeKey: CryptoKey | null = null;
  let activeSaltB64: string | null = null;

  const resolveCrypto = (): CryptoPort => deps?.crypto ?? getDefaultCryptoPort();
  const resolveOrigin = (): string =>
    deps?.origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://localhost');

  const hasEncryptedOfflineCache = (): boolean => {
    try {
      const raw = storage.getItem(OFFLINE_CACHE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as Partial<EncryptedCacheEnvelope>;
      return (
        parsed.v === 5 &&
        typeof parsed.saltB64 === 'string' &&
        typeof parsed.ivB64 === 'string' &&
        typeof parsed.ciphertextB64 === 'string'
      );
    } catch {
      return false;
    }
  };

  const getOfflineCacheSavedAt = (): string | null => {
    try {
      const raw = storage.getItem(OFFLINE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<EncryptedCacheEnvelope>;
      return typeof parsed.savedAtKst === 'string' ? parsed.savedAtKst : null;
    } catch {
      return null;
    }
  };

  const isOfflineCacheKeyLoaded = (): boolean => activeKey !== null;

  const getFailedPinAttempts = (): number => {
    const raw = storage.getItem(PIN_FAIL_COUNT_KEY);
    const num = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  };

  const deriveAesKeyFromPin = async (
    pin: string,
    saltBytes: Uint8Array<ArrayBuffer>
  ): Promise<CryptoKey> => {
    const cryptoApi = resolveCrypto();
    const keyMaterialBytes = new TextEncoder().encode(`${pin}:${resolveOrigin()}`);
    const baseKey = await cryptoApi.subtle.importKey(
      'raw',
      keyMaterialBytes,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return cryptoApi.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: saltBytes,
        iterations,
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  };

  const encryptAndStore = async (
    key: CryptoKey,
    saltB64: string,
    payload: BootstrapResponse
  ): Promise<EncryptedCacheEnvelope> => {
    const cryptoApi = resolveCrypto();
    const ivBuffer = new ArrayBuffer(IV_BYTES);
    const ivBytes = new Uint8Array(ivBuffer);
    cryptoApi.getRandomValues(ivBytes);

    const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));
    const ciphertextBuf = await cryptoApi.subtle.encrypt(
      { name: 'AES-GCM', iv: ivBytes },
      key,
      plaintextBytes
    );

    const envelope: EncryptedCacheEnvelope = {
      v: 5,
      saltB64,
      ivB64: bytesToB64(ivBytes),
      ciphertextB64: bytesToB64(new Uint8Array(ciphertextBuf)),
      savedAtKst: nowKstIso(clock),
    };

    const written = storage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(envelope));
    if (!written) {
      throw new Error('로컬 저장소 용량 부족으로 암호화 캐시를 저장하지 못했습니다.');
    }
    storage.removeItem(PIN_FAIL_COUNT_KEY);
    return envelope;
  };

  const clearInMemoryCacheKey = (): void => {
    activeKey = null;
    activeSaltB64 = null;
  };

  const wipeAllOfflineCache = (): void => {
    clearInMemoryCacheKey();
    storage.removeItem(OFFLINE_CACHE_KEY);
    storage.removeItem(PIN_FAIL_COUNT_KEY);
    sessionStorage.clear();
  };

  const enableOfflineCacheWithPin = async (
    pin: string,
    payload: BootstrapResponse
  ): Promise<EncryptedCacheEnvelope> => {
    if (!isValidLocalPin(pin)) {
      throw new Error('로컬 PIN은 숫자 4~6자리여야 합니다.');
    }
    const cryptoApi = resolveCrypto();
    const saltBuffer = new ArrayBuffer(SALT_BYTES);
    const saltBytes = new Uint8Array(saltBuffer);
    cryptoApi.getRandomValues(saltBytes);
    const saltB64 = bytesToB64(saltBytes);

    const key = await deriveAesKeyFromPin(pin, saltBytes);
    const envelope = await encryptAndStore(key, saltB64, payload);
    activeKey = key;
    activeSaltB64 = saltB64;
    return envelope;
  };

  const refreshOfflineCacheSnapshot = async (payload: BootstrapResponse): Promise<boolean> => {
    if (!activeKey || !activeSaltB64 || !hasEncryptedOfflineCache()) return false;
    await encryptAndStore(activeKey, activeSaltB64, payload);
    return true;
  };

  const unlockOfflineCacheWithPin = async (pin: string): Promise<UnlockCacheResult> => {
    if (!hasEncryptedOfflineCache()) {
      return {
        ok: false,
        wiped: false,
        remainingAttempts: 0,
        message: '저장된 오프라인 암호화 캐시가 없습니다.',
      };
    }

    try {
      const raw = storage.getItem(OFFLINE_CACHE_KEY);
      if (!raw) throw new Error('missing');
      const envelope = JSON.parse(raw) as EncryptedCacheEnvelope;
      if (envelope.v !== 5 || !envelope.saltB64 || !envelope.ivB64 || !envelope.ciphertextB64) {
        throw new Error('corrupt');
      }

      const saltBytes = b64ToBytes(envelope.saltB64);
      const ivBytes = b64ToBytes(envelope.ivB64);
      const cipherBytes = b64ToBytes(envelope.ciphertextB64);
      const key = await deriveAesKeyFromPin(pin, saltBytes);

      const plaintextBuf = await resolveCrypto().subtle.decrypt(
        { name: 'AES-GCM', iv: ivBytes },
        key,
        cipherBytes
      );
      const decoded = new TextDecoder('utf-8').decode(plaintextBuf);
      const parsed: unknown = JSON.parse(decoded);
      const validated = validateBootstrapResponse(parsed);
      if (!validated.ok) {
        throw new Error(validated.error);
      }

      activeKey = key;
      activeSaltB64 = envelope.saltB64;
      storage.removeItem(PIN_FAIL_COUNT_KEY);

      return { ok: true, data: validated.value, savedAtKst: envelope.savedAtKst };
    } catch {
      const nextFails = getFailedPinAttempts() + 1;
      if (nextFails >= MAX_PIN_ATTEMPTS) {
        wipeAllOfflineCache();
        return {
          ok: false,
          wiped: true,
          remainingAttempts: 0,
          message: 'PIN 3회 연속 실패로 보안 보호를 위해 오프라인 캐시가 영구 파기되었습니다.',
        };
      }
      storage.setItem(PIN_FAIL_COUNT_KEY, String(nextFails));
      const remaining = MAX_PIN_ATTEMPTS - nextFails;
      return {
        ok: false,
        wiped: false,
        remainingAttempts: remaining,
        message: `PIN이 일치하지 않습니다. 남은 시도 ${remaining}회`,
      };
    }
  };

  return {
    hasEncryptedOfflineCache,
    getOfflineCacheSavedAt,
    isOfflineCacheKeyLoaded,
    getFailedPinAttempts,
    enableOfflineCacheWithPin,
    refreshOfflineCacheSnapshot,
    unlockOfflineCacheWithPin,
    clearInMemoryCacheKey,
    wipeAllOfflineCache,
  };
}

export const defaultOfflineCacheStore = createOfflineCacheStore();

export const hasEncryptedOfflineCache = () => defaultOfflineCacheStore.hasEncryptedOfflineCache();
export const getOfflineCacheSavedAt = () => defaultOfflineCacheStore.getOfflineCacheSavedAt();
export const isOfflineCacheKeyLoaded = () => defaultOfflineCacheStore.isOfflineCacheKeyLoaded();
export const getFailedPinAttempts = () => defaultOfflineCacheStore.getFailedPinAttempts();
export const enableOfflineCacheWithPin = (pin: string, payload: BootstrapResponse) =>
  defaultOfflineCacheStore.enableOfflineCacheWithPin(pin, payload);
export const refreshOfflineCacheSnapshot = (payload: BootstrapResponse) =>
  defaultOfflineCacheStore.refreshOfflineCacheSnapshot(payload);
export const unlockOfflineCacheWithPin = (pin: string) =>
  defaultOfflineCacheStore.unlockOfflineCacheWithPin(pin);
export const clearInMemoryCacheKey = () => defaultOfflineCacheStore.clearInMemoryCacheKey();
export const wipeAllOfflineCache = () => defaultOfflineCacheStore.wipeAllOfflineCache();
