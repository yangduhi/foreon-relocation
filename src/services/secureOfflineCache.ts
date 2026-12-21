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

// Keep non-extractable CryptoKey and salt strictly in JS memory (cleared on wipe/logout)
let activeKey: CryptoKey | null = null;
let activeSaltB64: string | null = null;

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

export function hasEncryptedOfflineCache(): boolean {
  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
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
}

export function getOfflineCacheSavedAt(): string | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EncryptedCacheEnvelope>;
    return typeof parsed.savedAtKst === 'string' ? parsed.savedAtKst : null;
  } catch {
    return null;
  }
}

export function isOfflineCacheKeyLoaded(): boolean {
  return activeKey !== null;
}

export function getFailedPinAttempts(): number {
  try {
    const raw = window.localStorage.getItem(PIN_FAIL_COUNT_KEY);
    const num = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

async function deriveAesKeyFromPin(
  pin: string,
  saltBytes: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterialBytes = enc.encode(`${pin}:${window.location.origin}`);
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    keyMaterialBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false, // Non-extractable key
    ['encrypt', 'decrypt']
  );
}

async function encryptAndStore(
  key: CryptoKey,
  saltB64: string,
  payload: BootstrapResponse
): Promise<EncryptedCacheEnvelope> {
  const ivBuffer = new ArrayBuffer(IV_BYTES);
  const ivBytes = new Uint8Array(ivBuffer);
  window.crypto.getRandomValues(ivBytes);

  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertextBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    plaintextBytes
  );

  const envelope: EncryptedCacheEnvelope = {
    v: 5,
    saltB64,
    ivB64: bytesToB64(ivBytes),
    ciphertextB64: bytesToB64(new Uint8Array(ciphertextBuf)),
    savedAtKst: nowKstIso(),
  };

  window.localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(envelope));
  window.localStorage.removeItem(PIN_FAIL_COUNT_KEY);
  return envelope;
}

/**
 * 사용자가 설정 시트에서 Opt-in 오프라인 암호화 캐시를 활성화할 때 호출
 */
export async function enableOfflineCacheWithPin(
  pin: string,
  payload: BootstrapResponse
): Promise<EncryptedCacheEnvelope> {
  if (!isValidLocalPin(pin)) {
    throw new Error('로컬 PIN은 숫자 4~6자리여야 합니다.');
  }
  const saltBuffer = new ArrayBuffer(SALT_BYTES);
  const saltBytes = new Uint8Array(saltBuffer);
  window.crypto.getRandomValues(saltBytes);
  const saltB64 = bytesToB64(saltBytes);

  const key = await deriveAesKeyFromPin(pin, saltBytes);
  const envelope = await encryptAndStore(key, saltB64, payload);
  activeKey = key;
  activeSaltB64 = saltB64;
  return envelope;
}

/**
 * 활성 암호화 키가 메모리에 있을 때 최신 공유 스냅샷을 새 12바이트 IV로 재암호화 저장
 */
export async function refreshOfflineCacheSnapshot(
  payload: BootstrapResponse
): Promise<boolean> {
  if (!activeKey || !activeSaltB64 || !hasEncryptedOfflineCache()) return false;
  await encryptAndStore(activeKey, activeSaltB64, payload);
  return true;
}

export type UnlockCacheResult =
  | { ok: true; data: BootstrapResponse; savedAtKst: string }
  | { ok: false; wiped: boolean; remainingAttempts: number; message: string };

/**
 * 무통신 콜드 스타트 시 로컬 PIN으로 암호화 캐시를 복호화 (3회 연속 실패 시 즉시 파기)
 */
export async function unlockOfflineCacheWithPin(pin: string): Promise<UnlockCacheResult> {
  if (!hasEncryptedOfflineCache()) {
    return {
      ok: false,
      wiped: false,
      remainingAttempts: 0,
      message: '저장된 오프라인 암호화 캐시가 없습니다.',
    };
  }

  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) throw new Error('missing');
    const envelope = JSON.parse(raw) as EncryptedCacheEnvelope;
    if (envelope.v !== 5 || !envelope.saltB64 || !envelope.ivB64 || !envelope.ciphertextB64) {
      throw new Error('corrupt');
    }

    const saltBytes = b64ToBytes(envelope.saltB64);
    const ivBytes = b64ToBytes(envelope.ivB64);
    const cipherBytes = b64ToBytes(envelope.ciphertextB64);
    const key = await deriveAesKeyFromPin(pin, saltBytes);

    const plaintextBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      key,
      cipherBytes
    );
    const decoded = new TextDecoder('utf-8').decode(plaintextBuf);
    const data = JSON.parse(decoded) as BootstrapResponse;

    activeKey = key;
    activeSaltB64 = envelope.saltB64;
    window.localStorage.removeItem(PIN_FAIL_COUNT_KEY);

    return { ok: true, data, savedAtKst: envelope.savedAtKst };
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
    try {
      window.localStorage.setItem(PIN_FAIL_COUNT_KEY, String(nextFails));
    } catch {
      // ignore storage quota errors
    }
    const remaining = MAX_PIN_ATTEMPTS - nextFails;
    return {
      ok: false,
      wiped: false,
      remainingAttempts: remaining,
      message: `PIN이 일치하지 않습니다. 남은 시도 ${remaining}회`,
    };
  }
}

export function clearInMemoryCacheKey(): void {
  activeKey = null;
  activeSaltB64 = null;
}

export function wipeAllOfflineCache(): void {
  clearInMemoryCacheKey();
  try {
    window.localStorage.removeItem(OFFLINE_CACHE_KEY);
    window.localStorage.removeItem(PIN_FAIL_COUNT_KEY);
    window.sessionStorage.clear();
  } catch {
    // ignore storage errors
  }
}
